# Cut The Crap MCP server

The development plugin declares an authenticated streamable HTTP MCP server.
It exposes tools to extract recipes from text or an authorized URL, generate
recipes, and list, retrieve, or save the signed-in user's recipes. Saving
requires an explicit user request and a `confirmed: true` input. Recipes are
associated with the WorkOS user in the existing application database; users
without an app account must sign in to the app first.

## Configuration

The MCP server is mounted in the API and Azure Function when `MCP_ENABLED`
is `true`. It uses the backend's PostgreSQL and OpenAI configuration. Install
`backend/requirements.txt` with Python 3.11 or newer, then set the backend
environment variables and:

- `MCP_ENABLED`: set to `true` to mount the MCP server.
- `MCP_RESOURCE_URL`: the exact public HTTPS endpoint ending in `/mcp`.
- `MCP_ISSUER_URL`: the exact WorkOS AuthKit issuer (matching its OAuth
  discovery document, including any trailing slash).
- `MCP_ALLOWED_RECIPE_HOSTS`: comma-separated exact hostnames whose owners
  authorize this service to fetch recipe pages. Empty disables URL extraction.
- `MCP_ALLOWED_ORIGINS`: optional comma-separated exact browser origins.
  Requests without an Origin header are allowed.

Run the combined API and MCP server from the backend directory:

```powershell
py -3.12 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In WorkOS Connect, enable CIMD or dynamic client registration, or register
an OAuth client for ChatGPT, and register the exact MCP resource URL as a
resource indicator. Configure the plugin in OpenAI's portal using OAuth
discovery, with `openid` as a requested scope.
The server validates the WorkOS Connect signature, issuer, audience, expiry,
user consent ID, and `openid` scope on every MCP request. It rejects agent
tokens and resolves the authenticated subject to the existing app account.
The `openid` scope is a server-wide authorization: this integration does not
provide separately selectable recipe read and write scopes.

`dev/mcp.json` points to the development Function App and declares OAuth
with CIMD and the `openid` scope using OpenAI's extension. The published
portable MCP schema currently rejects this documented OpenAI extension, so
ChatGPT package acceptance must be verified. Terraform enables MCP
in the development configuration; other environments remain disabled unless
explicitly configured. Terraform changes and application code must be deployed
before the endpoint becomes available.
Register the resulting endpoint and client with OpenAI as described in the
[plugin packaging guide](https://developers.openai.com/plugins/build/plugins);
the package does not deploy or register a server.

For OpenAI domain verification, set `openai_apps_challenge_token` in the
environment's Terraform variables. The API serves that public value at
`/.well-known/openai-apps-challenge`; an empty value disables the endpoint.

## Operational and policy requirements

- Place the server behind HTTPS and a trusted reverse proxy. Configure the
  proxy to preserve the public Host header and enforce per-user/IP rate
  limits; MCP tool calls invoke backend services directly and do not pass
  through the existing API route rate limits.
- Allowlist only hosts for which the operator has permission and has checked
  applicable terms. URL extraction requires HTTPS, rejects redirects, checks
  robots.txt, and blocks non-public network destinations. These safeguards
  do not establish third-party authorization by themselves.
- Configure and verify WorkOS Connect, PostgreSQL, OpenAI, the public domain,
  privacy policy, support information, and any required review account before
  deployment or directory submission. No live OAuth or production deployment
  is performed by this package. Staging has CIMD enabled and the dev MCP URL
  registered as its default resource indicator. Verify client registration
  and the OAuth flow after deployment.
- The server uses the existing recipe and entitlement services. It does not
  expose billing, account management, recipe deletion, or subscription flows.
