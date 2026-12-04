import time
from unittest.mock import AsyncMock, MagicMock, patch

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import ASGITransport, AsyncClient, MockTransport, Response

from app.mcp_server import MCPSettings, WorkOSTokenVerifier, create_app


@pytest.fixture
def settings():
    return MCPSettings(
        mcp_resource_url="https://mcp.example.test/mcp",
        mcp_issuer_url="https://auth.example.test",
        mcp_allowed_recipe_hosts="recipes.example.test",
    )


@pytest.fixture
def signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def signed_token(key, **overrides):
    claims = {
        "iss": "https://auth.example.test",
        "aud": "https://mcp.example.test/mcp",
        "sub": "user_123",
        "exp": int(time.time()) + 300,
        "scope": "openid",
        "client_id": "client_123",
        "sid": "consent_123",
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "test"})


@pytest.mark.asyncio
async def test_verifier_checks_signature_issuer_audience_expiry_and_user(settings, signing_key):
    verifier = WorkOSTokenVerifier(settings)
    verifier.jwks = MagicMock()
    verifier.jwks.get_signing_key_from_jwt.return_value.key = signing_key.public_key()
    assert (await verifier.verify_token(signed_token(signing_key))).subject == "user_123"
    for claims in (
        {"aud": "https://other.example.test/mcp"},
        {"iss": "https://other.example.test"},
        {"exp": int(time.time()) - 1},
        {"sub_profile": "ai_agent"},
        {"scope": ""},
        {"sid": None},
    ):
        assert await verifier.verify_token(signed_token(signing_key, **claims)) is None


@pytest.mark.asyncio
async def test_mcp_requires_auth_and_exposes_protected_resource_metadata(settings):
    app = create_app(settings)
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="https://mcp.example.test") as client:
            response = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
            assert response.status_code == 401
            assert "oauth-protected-resource" in response.headers["www-authenticate"]
            metadata = await client.get("/.well-known/oauth-protected-resource/mcp")
            assert metadata.json()["resource"] == settings.mcp_resource_url
            assert metadata.json()["authorization_servers"] == [settings.mcp_issuer_url]


@pytest.mark.asyncio
async def test_url_extraction_rejects_unapproved_hosts(settings):
    from app.mcp_server import fetch_authorized_recipe

    with pytest.raises(ValueError, match="authorized"):
        await fetch_authorized_recipe("https://other.example.test/recipe", settings)
    with pytest.raises(ValueError, match="authorized"):
        await fetch_authorized_recipe("https://recipes.example.test.evil.test/recipe", settings)


@pytest.mark.asyncio
async def test_url_extraction_rejects_redirects_without_fetching_destination(settings):
    from app.mcp_server import fetch_authorized_recipe

    requests = []

    def respond(request):
        requests.append(str(request.url))
        if request.url.path == "/robots.txt":
            return Response(404)
        return Response(302, headers={"location": "https://other.example.test/recipe"})

    with patch("app.mcp_server.PublicURLTransport", return_value=MockTransport(respond)):
        with pytest.raises(ValueError, match="Redirects"):
            await fetch_authorized_recipe("https://recipes.example.test/recipe", settings)
    assert requests == ["https://recipes.example.test/robots.txt", "https://recipes.example.test/recipe"]


@pytest.mark.asyncio
async def test_url_extraction_respects_robots(settings):
    from app.mcp_server import fetch_authorized_recipe

    requests = []

    def respond(request):
        requests.append(str(request.url))
        return Response(200, text="User-agent: CutTheCrap\nDisallow: /private")

    with patch("app.mcp_server.PublicURLTransport", return_value=MockTransport(respond)):
        with pytest.raises(ValueError, match="robots.txt"):
            await fetch_authorized_recipe("https://recipes.example.test/private", settings)
    assert requests == ["https://recipes.example.test/robots.txt"]


@pytest.mark.asyncio
async def test_url_extraction_returns_processed_recipe(settings):
    from app.mcp_server import fetch_authorized_recipe

    def respond(request):
        if request.url.path == "/robots.txt":
            return Response(200, text="User-agent: *\nAllow: /")
        return Response(200, text="<html><body>Soup: 2 cups water</body></html>")

    with patch("app.mcp_server.PublicURLTransport", return_value=MockTransport(respond)), patch(
        "app.mcp_server._parse_recipe", AsyncMock(return_value={"title": "Soup"})
    ) as parse:
        result = await fetch_authorized_recipe("https://recipes.example.test/recipe", settings)
    assert result == {"title": "Soup"}
    assert "2 cups water" in parse.await_args.args[0]


@pytest.mark.asyncio
async def test_recipe_processing_returns_error_for_failed_model_call():
    from app.mcp_server import _parse_recipe
    from mcp.server.fastmcp.exceptions import ToolError

    with patch("app.mcp_server.recipe_service.call_openai_chat", AsyncMock(return_value={
        "success": False, "error": "Internal provider detail",
    })):
        with pytest.raises(ToolError, match="Recipe processing failed"):
            await _parse_recipe("soup", "test")


@pytest.mark.asyncio
async def test_recipe_processing_uses_backend_save_field_names():
    from app.mcp_server import _parse_recipe

    with patch("app.mcp_server.recipe_service.call_openai_chat", AsyncMock(return_value={
        "success": True,
        "data": {"is_recipe": True, "title": "Soup", "prep_time": "10 min", "total_time": "20 min"},
    })):
        recipe = await _parse_recipe("soup", "test")
    assert recipe == {"isRecipe": True, "title": "Soup", "prepTime": "10 min", "totalTime": "20 min"}


@pytest.mark.asyncio
async def test_save_uses_verified_user_and_respects_confirmation(settings):
    from app.mcp_server import save_recipe_for_user
    from app.routes.chatgpt import SaveGeneratedRecipePayload

    payload = SaveGeneratedRecipePayload(confirmed=True, title="Soup")
    user = MagicMock(id="internal-user-id")
    with patch("app.mcp_server.get_user_for_subject", AsyncMock(return_value=user)), patch(
        "app.mcp_server.save_generated_recipe", AsyncMock(return_value={"success": True, "recipe": {"title": "Soup"}})
    ) as save:
        result = await save_recipe_for_user("user_123", payload)
    assert result["recipe"]["title"] == "Soup"
    assert save.await_args.kwargs["user"] is user
    with pytest.raises(ValueError):
        SaveGeneratedRecipePayload(confirmed=False, title="Soup")


@pytest.mark.asyncio
async def test_mcp_lists_and_calls_tools_with_signed_token(settings, signing_key):
    headers = {
        "Authorization": f"Bearer {signed_token(signing_key)}",
        "Accept": "application/json, text/event-stream",
    }
    key = MagicMock(key=signing_key.public_key())
    with patch("jwt.PyJWKClient.get_signing_key_from_jwt", return_value=key), patch(
        "app.mcp_server._parse_recipe", AsyncMock(return_value={"title": "Soup"})
    ):
        app = create_app(settings)
        async with app.router.lifespan_context(app):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="https://mcp.example.test", headers=headers
            ) as client:
                listing = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
                assert listing.status_code == 200
                tools = {tool["name"]: tool for tool in listing.json()["result"]["tools"]}
                assert set(tools) == {
                    "extract_recipe_text", "extract_recipe_url", "generate_recipe",
                    "list_saved_recipes", "get_saved_recipe", "save_recipe",
                }
                assert tools["save_recipe"]["annotations"]["readOnlyHint"] is False
                assert "explicitly" in tools["save_recipe"]["description"]
                assert "confirmed" in tools["save_recipe"]["description"]
                assert "signed-in" in tools["list_saved_recipes"]["description"]
                result = await client.post(
                    "/mcp",
                    json={"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {
                        "name": "generate_recipe", "arguments": {"request": "Make soup"},
                    }},
                )
                assert result.json()["result"]["structuredContent"] == {"title": "Soup"}
                rejected = await client.post(
                    "/mcp", headers={"Origin": "https://attacker.example"},
                    json={"jsonrpc": "2.0", "id": 3, "method": "tools/list"},
                )
                assert rejected.status_code == 403


@pytest.mark.asyncio
async def test_mcp_save_uses_authenticated_subject_and_requires_confirmation(settings, signing_key):
    key = MagicMock(key=signing_key.public_key())
    with patch("jwt.PyJWKClient.get_signing_key_from_jwt", return_value=key), patch(
        "app.mcp_server.save_recipe_for_user",
        AsyncMock(return_value={"success": True, "recipe": {"id": "recipe-1", "title": "Soup"}}),
    ) as save:
        app = create_app(settings)
        async with app.router.lifespan_context(app):
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="https://mcp.example.test",
                headers={"Authorization": f"Bearer {signed_token(signing_key)}", "Accept": "application/json, text/event-stream"},
            ) as client:
                async def call(recipe):
                    return (await client.post("/mcp", json={
                        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
                        "params": {"name": "save_recipe", "arguments": {"recipe": recipe}},
                    })).json()["result"]

                assert (await call({"title": "Soup", "confirmed": False}))["isError"]
                save.assert_not_awaited()
                result = await call({"title": "Soup", "confirmed": True})
                assert result["structuredContent"]["success"] is True
                assert save.await_args.args[0] == "user_123"


@pytest.mark.asyncio
async def test_mcp_recipe_access_is_scoped_to_the_signed_in_account(settings, signing_key):
    from app.middleware.auth import CurrentUser

    recipe_id = "11111111-1111-4111-8111-111111111111"
    users = {
        "user_123": CurrentUser(id="account-1", workos_user_id="user_123", email="", name=""),
        "user_456": CurrentUser(id="account-2", workos_user_id="user_456", email="", name=""),
    }
    recipes = {"account-1": [], "account-2": []}

    async def create_recipe(**kwargs):
        recipe = {"id": recipe_id, "title": kwargs["title"], "ingredients": kwargs["ingredients"],
                  "steps": kwargs["steps"], "sourceUrl": kwargs["source_url"]}
        recipes[kwargs["user_id"]].append(recipe)
        return recipe

    async def get_recipe(user_id, requested_id):
        return next((r.copy() for r in recipes[user_id] if r["id"] == requested_id), None)

    key = MagicMock(key=signing_key.public_key())
    with patch("jwt.PyJWKClient.get_signing_key_from_jwt", return_value=key), \
         patch("app.mcp_server.get_user_for_subject", AsyncMock(side_effect=lambda sub: users[sub])), \
         patch("app.mcp_server.recipe_service.get_saved_recipes", AsyncMock(side_effect=lambda uid: recipes[uid])), \
         patch("app.mcp_server.recipe_service.get_saved_recipe_by_id", AsyncMock(side_effect=get_recipe)), \
         patch("app.routes.chatgpt.svc.find_saved_recipe_duplicate", AsyncMock(return_value=None)), \
         patch("app.routes.chatgpt.svc.count_saved_recipes", AsyncMock(return_value=0)), \
         patch("app.routes.chatgpt.is_entitled", AsyncMock(return_value=False)), \
         patch("app.routes.chatgpt.svc.create_saved_recipe", AsyncMock(side_effect=create_recipe)):
        app = create_app(settings)
        async with app.router.lifespan_context(app):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="https://mcp.example.test") as client:
                async def call(subject, name, arguments):
                    response = await client.post(
                        "/mcp",
                        headers={"Authorization": f"Bearer {signed_token(signing_key, sub=subject)}",
                                 "Accept": "application/json, text/event-stream"},
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                              "params": {"name": name, "arguments": arguments}},
                    )
                    return response.json()["result"]

                payload = {"title": "Soup", "confirmed": True, "ingredients": ["water"],
                           "steps": [{"instruction": "Boil", "ingredients": ["water"]}]}
                assert (await call("user_123", "save_recipe", {"recipe": payload}))["structuredContent"]["success"]
                assert (await call("user_123", "list_saved_recipes", {}))["structuredContent"]["recipes"][0]["id"] == recipe_id
                assert (await call("user_123", "get_saved_recipe", {"recipe_id": recipe_id}))["structuredContent"]["recipe"]["ingredients"] == ["water"]
                assert (await call("user_456", "list_saved_recipes", {}))["structuredContent"]["recipes"] == []
                assert (await call("user_456", "get_saved_recipe", {"recipe_id": recipe_id}))["isError"]


@pytest.mark.asyncio
@pytest.mark.parametrize("code", ["DUPLICATE_RECIPE", "RECIPE_LIMIT_REACHED"])
async def test_mcp_save_surfaces_account_errors(code):
    from fastapi.responses import JSONResponse
    from mcp.server.fastmcp.exceptions import ToolError
    from app.mcp_server import save_recipe_for_user
    from app.routes.chatgpt import SaveGeneratedRecipePayload

    response = JSONResponse(status_code=403, content={"error": {"code": code}})
    with patch("app.mcp_server.get_user_for_subject", AsyncMock(return_value=MagicMock())), \
         patch("app.mcp_server.save_generated_recipe", AsyncMock(return_value=response)):
        with pytest.raises(ToolError, match="already saved|limit"):
            await save_recipe_for_user("user_123", SaveGeneratedRecipePayload(confirmed=True, title="Soup"))
