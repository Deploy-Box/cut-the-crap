# Raspberry Pi API deployment

The APIs use independent certificate-authenticated Entra service principals with Key Vault Secrets User access to their own vaults. The launcher loads API settings into the process from Key Vault at startup. It does not write a secret environment file.

| Environment | Source branch | HTTPS URL | Systemd service | Loopback port |
| --- | --- | --- | --- | --- |
| Development | dev | https://dev.ctc.api.deploy-box.com | cutthecrap-dev | 25004 |
| Production | main | https://ctc.api.deploy-box.com | cutthecrap-prod | 25005 |

Traefik runs on the existing Pi's port 443 and issues TLS certificates. Both services are enabled under the Pi user systemd manager.

## Updating an API

The Pi service working directory is `~/cutthecrap/dev/deploybox/backend` or `~/cutthecrap/main/deploybox/backend`. The matching virtual environment and certificate directory are under `~/cutthecrap/{branch}/venv` and `~/cutthecrap/{branch}/identity`. Deploy the backend from the corresponding Git branch and copy this directory alongside the service launcher, install its Python dependencies, and restart the corresponding unit.

The systemd unit provides the following non-secret settings:

- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CERTIFICATE_DIR` and `KEY_VAULT_NAME`
- `PORT`, `ENVIRONMENT`, `FRONTEND_URL`, `CORS_ORIGIN` and `WORKOS_REDIRECT_URI`
- `POSTGRES_POOL_MIN_SIZE=1`, `POSTGRES_POOL_MAX_SIZE=5` and `PLATFORM_MANAGED_CORS=false`
- `PI_ENABLE_STRIPE=false` for dev and `true` for production
- Dev also sets `MCP_ENABLED=true`, `MCP_RESOURCE_URL=https://dev.ctc.api.deploy-box.com/mcp`, `MCP_ISSUER_URL=https://utter-share-17-staging.authkit.app`, and the existing public OpenAI Apps challenge response.
- Dev uses the upstream Deploy Box API URL `https://deploy-box-apis-func-dev.azurewebsites.net` because its vault does not have a separate `ctc-chatgpt-api-base` entry.

Generate and rotate the certificate on the Pi with its private key readable by only the service user; register its public certificate in the matching Entra application. The current service identity certificates expire December 22, 2027.

## Infrastructure

The Terraform root now manages the Raspberry Pi A records and Key Vault read roles, while retaining the Static Web Apps, website DNS and Key Vaults. The Azure Function App resources are removed from configuration. The DNS records and role assignments have been imported into both environments' existing Terraform states. Both Azure Function deployments and their dedicated resources have been retired. The legacy API CNAME is released from state without deleting DNS because older production state may associate it with a live website hostname.

Before applying a retirement plan, check the website's built API URL, the Pi health and authentication assertions, and any mobile clients using the old Azure Function hostname. Inspect the plan to confirm the existing Key Vault and Static Web App resources are retained.

The production Stripe webhook endpoint and each WorkOS default callback now use the corresponding Pi API domain. Existing Azure hostname callbacks remain registered for clients that still use them.

Validate the APIs:
```sh
curl --fail https://dev.ctc.api.deploy-box.com/api/health
curl --fail https://ctc.api.deploy-box.com/api/health
curl --output /dev/null --write-out "%{http_code}\n" https://ctc.api.deploy-box.com/api/v1/recipes
```
The last request should return HTTP 401.
