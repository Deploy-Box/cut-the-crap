# Cut The Crap web

Standalone Next.js website. The Expo app in `frontend/` and its current deployment remain unchanged until the website is ready to replace it.

## Local development

1. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_BASE` to the FastAPI origin. Configure the Stripe price IDs if testing checkout.
2. Run `npm ci` and `npm run dev` from this directory. The site listens on `http://localhost:3000`.
3. Configure the backend's `CORS_ORIGIN` to allow that origin, and start the backend with a reachable database. WorkOS, extraction, and billing require their backend credentials and services.

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build` to validate the website.

## Deployment preparation

The included Dockerfile builds the website independently and listens on port 3000. `NEXT_PUBLIC_*` values are compiled into the browser bundle, so pass them as Docker build arguments; never put secrets in them. An empty `NEXT_PUBLIC_API_BASE` uses same-origin `/api` routes, suitable for a reverse proxy that routes `/api` to FastAPI.

For Azure Static Web Apps, set `STATIC_EXPORT=true` when running `npm run build`. The static files are written to `out/`, including directory-style routes and `staticwebapp.config.json`. Without `STATIC_EXPORT=true`, the build retains the standalone output used by the Dockerfile. The static site must use an absolute `NEXT_PUBLIC_API_BASE`; there is no `/api` proxy.

The `.github/workflows/cd.yml` workflow checks the backend and website, verifies the Pi API is healthy, builds and uploads the static website, then runs Terraform. It is triggered on relevant pushes to `main` or `dev` and can also be run manually.

- Configure each GitHub environment with `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID` for Azure OIDC. The deployment identity needs access to the corresponding Terraform state container, Azure resource group, DNS zone, and Static Web App deployment token.
- The website reads its environment's public Stripe price IDs from `kv-cutthecrap-prod` or `kv-cutthecrap-dev`. The production backend retrieves its Stripe signing and API keys directly from its own Key Vault.
- The Raspberry Pi APIs are deployed separately using the steps in [deployment/pi](../deployment/pi/README.md). Terraform retains the existing Key Vault and Static Web App resources and manages the API A records and service identity permissions.

The website build uses `https://ctc.api.deploy-box.com` for production and `https://dev.ctc.api.deploy-box.com` for development. Verify API health, CORS, WorkOS callbacks, and Stripe configuration before releasing changes.
The existing Expo web app uses `auth_access_token` and `auth_refresh_token` in browser local storage; this website uses the same keys to retain existing sessions when served on the same origin. On a different origin, users will need to sign in again.
