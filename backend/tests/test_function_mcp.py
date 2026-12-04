import os
import subprocess
import sys

import pytest


def test_azure_function_serves_authenticated_mcp_without_breaking_api():
    env = os.environ.copy()
    env.update(
        ENVIRONMENT="test",
        MCP_ENABLED="true",
        FUNCTIONS_PREVIEW_MODE="false",
        MCP_RESOURCE_URL="https://mcp.example.test/mcp",
        MCP_ISSUER_URL="https://auth.example.test",
        OPENAI_APPS_CHALLENGE_TOKEN="test-verification-token",
    )
    script = r'''
import asyncio
import json
import time
from unittest.mock import AsyncMock, MagicMock, patch
import azure.functions as func
import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
import function_app

async def main():
    invoke = function_app.app.get_functions()[0].get_user_function()
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = jwt.encode({
        "iss": "https://auth.example.test", "aud": "https://mcp.example.test/mcp",
        "sub": "user_123", "sid": "consent_123", "client_id": "client_123",
        "scope": "openid", "exp": int(time.time()) + 300,
    }, key, algorithm="RS256", headers={"kid": "test"})

    async def request(method, path, body=b"", headers=None):
        return await invoke(func.HttpRequest(
            method=method, url="https://mcp.example.test" + path,
            headers={"host": "mcp.example.test", **(headers or {})}, body=body,
        ), None)

    with patch("app.main.get_pool", new_callable=AsyncMock), \
         patch("app.main.close_pool", new_callable=AsyncMock), \
         patch("jwt.PyJWKClient.get_signing_key_from_jwt", return_value=MagicMock(key=key.public_key())):
        try:
            response = await request("GET", "/.well-known/openai-apps-challenge")
            assert response.status_code == 200
            assert response.get_body() == b"test-verification-token"
            assert response.headers["content-type"].startswith("text/plain")
            response = await request("GET", "/.well-known/oauth-protected-resource/mcp")
            assert response.status_code == 200, response.get_body()
            assert json.loads(response.get_body())["resource"] == "https://mcp.example.test/mcp"
            body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}).encode()
            headers = {"content-type": "application/json", "accept": "application/json, text/event-stream"}
            assert (await request("POST", "/mcp", body, headers)).status_code == 401
            response = await request("POST", "/mcp", body, {**headers, "authorization": "Bearer " + token})
            assert response.status_code == 200, response.get_body()
            assert "save_recipe" in {tool["name"] for tool in json.loads(response.get_body())["result"]["tools"]}
            assert (await request("GET", "/api/v1/status")).status_code == 200
            assert (await request("GET", "/api/v1/recipes")).status_code == 401
        finally:
            if function_app.app.startup_task_done:
                await function_app.app.middleware.notify_shutdown()
                function_app.app.startup_task_done = False

asyncio.run(main())
'''
    result = subprocess.run(
        [sys.executable, "-c", script], env=env, capture_output=True,
        text=True, encoding="utf-8", errors="replace", timeout=30,
    )
    assert result.returncode == 0, result.stderr


@pytest.mark.parametrize(
    ("enabled", "preview", "expected_status"),
    [("false", "false", 404), ("true", "true", 503)],
)
def test_azure_function_respects_mcp_and_preview_flags(enabled, preview, expected_status):
    env = os.environ.copy()
    env.update(
        ENVIRONMENT="test",
        MCP_ENABLED=enabled,
        FUNCTIONS_PREVIEW_MODE=preview,
        MCP_RESOURCE_URL="https://mcp.example.test/mcp",
        MCP_ISSUER_URL="https://auth.example.test",
        OPENAI_APPS_CHALLENGE_TOKEN="",
        EXPECTED_STATUS=str(expected_status),
    )
    script = r'''
import asyncio
import os
from unittest.mock import AsyncMock, patch
import azure.functions as func
import function_app

async def main():
    invoke = function_app.app.get_functions()[0].get_user_function()

    async def request(method, path):
        return await invoke(func.HttpRequest(
            method=method, url="https://mcp.example.test" + path,
            headers={"host": "mcp.example.test"}, body=b"",
        ), None)

    with patch("app.main.get_pool", new_callable=AsyncMock), \
         patch("app.main.close_pool", new_callable=AsyncMock):
        try:
            expected = int(os.environ["EXPECTED_STATUS"])
            assert (await request("GET", "/.well-known/openai-apps-challenge")).status_code == expected
            assert (await request("GET", "/.well-known/oauth-protected-resource/mcp")).status_code == expected
            assert (await request("POST", "/mcp")).status_code == expected
            assert (await request("GET", "/api/v1/status")).status_code == 200
        finally:
            if function_app.app.startup_task_done:
                await function_app.app.middleware.notify_shutdown()
                function_app.app.startup_task_done = False

asyncio.run(main())
'''
    result = subprocess.run(
        [sys.executable, "-c", script], env=env, capture_output=True,
        text=True, encoding="utf-8", errors="replace", timeout=30,
    )
    assert result.returncode == 0, result.stderr
