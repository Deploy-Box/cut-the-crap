"""Load the API environment from Azure Key Vault and start Uvicorn."""

import os
from pathlib import Path

from azure.core.exceptions import AzureError, ResourceNotFoundError
from azure.identity import CertificateCredential
from azure.keyvault.secrets import SecretClient
import uvicorn


SECRET_NAMES = (
    "postgres-connection-string",
    "workos-api-key",
    "workos-client-id",
    "deploy-box-client-id",
    "deploy-box-client-secret",
    "chatgpt-api-base",
    "openai-api-key",
    "stripe-secret-key",
    "stripe-webhook-secret",
    "stripe-price-pro-monthly",
    "stripe-price-pro-yearly",
)

# Notification verification needs only the bundled public root certificate.
# These optional secrets are needed for authenticated App Store Server API calls.
APPLE_SECRET_NAMES = ("apple-issuer-id", "apple-key-id", "apple-private-key", "apple-shared-secret")


def main() -> None:
    identity_dir = Path(os.environ["AZURE_CERTIFICATE_DIR"])
    certificate = (identity_dir / "cert.pem").read_bytes()
    private_key = (identity_dir / "key.pem").read_bytes()

    with CertificateCredential(
        tenant_id=os.environ["AZURE_TENANT_ID"],
        client_id=os.environ["AZURE_CLIENT_ID"],
        certificate_data=certificate + private_key,
    ) as credential:
        vault_name = os.environ["KEY_VAULT_NAME"]
        with SecretClient(
            vault_url=f"https://{vault_name}.vault.azure.net", credential=credential
        ) as client:
            for name in SECRET_NAMES:
                setting = name.upper().replace("-", "_")
                if setting == "CHATGPT_API_BASE" and setting in os.environ:
                    continue
                try:
                    value = client.get_secret(f"ctc-{name}").value
                except AzureError as exc:
                    raise RuntimeError(
                        f"Unable to load {name} from {vault_name} ({type(exc).__name__})"
                    ) from None
                if not value:
                    raise RuntimeError(f"Missing value for {name} in {vault_name}")
                os.environ[setting] = value
            for name in APPLE_SECRET_NAMES:
                try:
                    value = client.get_secret(f"ctc-{name}").value
                except ResourceNotFoundError:
                    continue
                if value:
                    os.environ[name.upper().replace("-", "_")] = value

    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=int(os.environ["PORT"]),
        app_dir=os.getcwd(),
        proxy_headers=True,
        forwarded_allow_ips="127.0.0.1",
    )


if __name__ == "__main__":
    main()
