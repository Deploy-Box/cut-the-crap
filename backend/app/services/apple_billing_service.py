"""Verify and process App Store subscriptions and V2 server notifications."""

import asyncio
import base64
import json
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from appstoreserverlibrary.api_client import AppStoreServerAPIClient, APIException
from appstoreserverlibrary.models.Environment import Environment
from appstoreserverlibrary.signed_data_verifier import (
    SignedDataVerifier, VerificationException, VerificationStatus,
)

from app.config.database import get_pool
from app.config.settings import get_settings
from app.utils.logger import logger

PRODUCTS = {"ios.pro_monthly", "ios.pro_yearly"}
STATE_EVENTS = {
    "SUBSCRIBED", "DID_RENEW", "OFFER_REDEEMED", "DID_CHANGE_RENEWAL_STATUS",
    "DID_FAIL_TO_RENEW", "EXPIRED", "GRACE_PERIOD_EXPIRED", "REFUND", "REVOKE",
    "REFUND_REVERSED", "RENEWAL_EXTENDED", "ONE_TIME_CHARGE",
}


def apple_environment() -> Environment:
    return (Environment.PRODUCTION if get_settings().environment == "production"
            else Environment.SANDBOX)


@lru_cache
def _verifier(environment: Environment, bundle_id: str, app_id: int) -> SignedDataVerifier:
    root = Path(__file__).resolve().parents[1] / "certificates" / "AppleRootCA-G3.cer"
    return SignedDataVerifier([root.read_bytes()], True, environment, bundle_id, app_id)


async def verify_and_decode_jws(signed_payload: str, kind: str):
    settings = get_settings()
    verifier = _verifier(apple_environment(), settings.apple_bundle_id, settings.apple_app_id)
    verify = {
        "notification": verifier.verify_and_decode_notification,
        "transaction": verifier.verify_and_decode_transaction,
        "renewal": verifier.verify_and_decode_renewal_info,
    }[kind]
    try:
        return await asyncio.to_thread(verify, signed_payload)
    except VerificationException as exc:
        if exc.status == VerificationStatus.RETRYABLE_VERIFICATION_FAILURE:
            raise RuntimeError("Apple certificate verification temporarily unavailable") from None
        logger.warning("Apple signature rejected: kind=%s reason=%s", kind, exc.status.name)
        raise ValueError("Invalid Apple signed payload") from None


def _date(milliseconds: int | None) -> datetime | None:
    return (datetime.fromtimestamp(milliseconds / 1000, timezone.utc)
            if milliseconds is not None else None)


def _require_transaction(txn):
    if not all((txn.transactionId, txn.originalTransactionId, txn.productId,
                txn.purchaseDate, txn.signedDate)):
        raise ValueError("Missing verified Apple subscription transaction fields")
    if txn.productId in PRODUCTS and not txn.expiresDate:
        raise ValueError("Missing Apple subscription expiration date")


def _status(kind, subtype, txn, renewal, signed_at, subscription_status=None):
    """Return subscription state, access cutoff, and refund/revocation instant."""
    paid_through = _date(txn.expiresDate)
    revoked = _date(txn.revocationDate)
    if kind in {"REFUND", "REVOKE"} or subscription_status == 5 or revoked:
        return "revoked", paid_through, revoked or signed_at
    if kind in {"EXPIRED", "GRACE_PERIOD_EXPIRED"} or subscription_status == 2:
        return "expired", paid_through, None
    if kind == "DID_FAIL_TO_RENEW" or subscription_status in {3, 4}:
        grace_end = _date(renewal.gracePeriodExpiresDate) if renewal else None
        if (subtype == "GRACE_PERIOD" or subscription_status == 4) and grace_end and paid_through and grace_end > paid_through:
            return "grace_period", grace_end, None
        return "billing_retry", paid_through, None
    return "active", paid_through, None


async def _lock_chain(connection, environment, original_id):
    await connection.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        f"apple:{environment}:{original_id}",
    )


async def _owners(connection, environment, txn):
    return await connection.fetch(
        """SELECT DISTINCT user_id FROM billing_transactions
           WHERE source = 'app_store' AND environment = $1
             AND (external_original_id = $2 OR external_transaction_id = $2
                  OR external_transaction_id = $3)""",
        environment, txn.originalTransactionId, txn.transactionId,
    )


async def _apply_transaction(connection, user_id, environment, txn, signed_at, status, cutoff, revoked):
    await connection.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", f"apple-user:{user_id}"
    )
    # Only store the verified fields needed for subscription projection.
    raw = json.dumps({
        "apple_signed_at": int(signed_at.timestamp() * 1000),
        "apple_state": status,
        "apple_access_expires_at": cutoff.isoformat() if cutoff else None,
    })
    changed = await connection.fetchval(
        """INSERT INTO billing_transactions
               (user_id, source, external_transaction_id, external_original_id,
                external_product_id, raw_payload, environment, purchased_at, expires_at, revoked_at)
           VALUES ($1::uuid, 'app_store', $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
           ON CONFLICT (source, external_transaction_id) DO UPDATE SET
               external_original_id = EXCLUDED.external_original_id,
               external_product_id = EXCLUDED.external_product_id,
               purchased_at = EXCLUDED.purchased_at, expires_at = EXCLUDED.expires_at,
               revoked_at = EXCLUDED.revoked_at, raw_payload = EXCLUDED.raw_payload
           WHERE billing_transactions.user_id = EXCLUDED.user_id
             AND billing_transactions.environment = EXCLUDED.environment
             AND COALESCE((billing_transactions.raw_payload->>'apple_signed_at')::bigint, 0)
                 < (EXCLUDED.raw_payload->>'apple_signed_at')::bigint
           RETURNING id""",
        str(user_id), txn.transactionId, txn.originalTransactionId, txn.productId,
        raw, environment, _date(txn.purchaseDate), _date(txn.expiresDate), revoked,
    )
    if not changed:
        return "stale_or_conflicting_transaction"

    # Latest verified period per subscription chain. Historical refunds or
    # expiration cannot revoke a newer paid period or another valid chain.
    rows = await connection.fetch(
        """SELECT DISTINCT ON (COALESCE(external_original_id, external_transaction_id))
               COALESCE(external_original_id, external_transaction_id) AS original_id,
               raw_payload->>'apple_state' AS state,
               (raw_payload->>'apple_access_expires_at')::timestamptz AS cutoff
           FROM billing_transactions bt
           JOIN billing_products bp ON bp.platform = 'ios'
                AND bp.external_product_id = bt.external_product_id
                AND bp.entitlement_key = 'pro' AND bp.is_active
           WHERE bt.user_id = $1::uuid AND bt.source = 'app_store' AND bt.environment = $2
             AND bt.raw_payload ? 'apple_signed_at'
           ORDER BY COALESCE(external_original_id, external_transaction_id),
                    purchased_at DESC, expires_at DESC, external_transaction_id DESC""",
        str(user_id), environment,
    )
    if not rows:
        return "unmapped_product"
    now = datetime.now(timezone.utc)
    eligible = [row for row in rows if row['state'] in ('active', 'grace_period')
                and (row['cutoff'] is None or row['cutoff'] > now)]
    best = max(eligible or rows, key=lambda row: row['cutoff'] or datetime.max.replace(tzinfo=timezone.utc))
    # Preserve the client contract: active includes an unexpired billing grace period.
    effective_status = 'active' if eligible else (
        best['state'] if best['state'] in ('revoked', 'billing_retry') else 'expired'
    )
    await connection.execute(
        """INSERT INTO user_entitlements
               (user_id, entitlement_key, source, status, external_ref, expires_at, metadata)
           VALUES ($1::uuid, 'pro', 'app_store', $2, $3, $4, $5::jsonb)
           ON CONFLICT (user_id, entitlement_key, source) DO UPDATE SET
               status = EXCLUDED.status, external_ref = EXCLUDED.external_ref,
               expires_at = EXCLUDED.expires_at, metadata = EXCLUDED.metadata""",
        str(user_id), effective_status, best['original_id'], best['cutoff'],
        json.dumps({"apple_state": best['state'], "environment": environment}),
    )
    return effective_status


async def handle_notification(signed_payload: str) -> dict:
    notification = await verify_and_decode_jws(signed_payload, "notification")
    kind = notification.rawNotificationType
    subtype = notification.rawSubtype
    environment = apple_environment().value.lower()
    if not notification.notificationUUID or not notification.signedDate or notification.version != "2.0":
        raise ValueError("Invalid Apple notification metadata")
    data = notification.data
    txn = renewal = None
    if data and data.signedTransactionInfo:
        txn = await verify_and_decode_jws(data.signedTransactionInfo, "transaction")
    if data and data.signedRenewalInfo:
        renewal = await verify_and_decode_jws(data.signedRenewalInfo, "renewal")
    if txn and renewal and txn.originalTransactionId != renewal.originalTransactionId:
        raise ValueError("Apple notification transaction and renewal do not match")
    if kind in STATE_EVENTS:
        if not txn:
            raise ValueError("Apple subscription notification is missing signed transaction")
        _require_transaction(txn)

    pool = await get_pool()
    async with pool.acquire() as connection, connection.transaction():
        event_id = f"{environment}:{notification.notificationUUID}"
        inserted = await connection.fetchval(
            """INSERT INTO billing_webhook_events (provider, event_id, event_type)
               VALUES ('apple', $1, $2)
               ON CONFLICT (provider, event_id) DO UPDATE SET event_type = EXCLUDED.event_type
               WHERE billing_webhook_events.event_type LIKE 'unknown_transaction:%'
               RETURNING id""",
            event_id, kind or "UNKNOWN",
        )
        result = "duplicate" if not inserted else "ignored"
        if inserted and kind in STATE_EVENTS and await _pro_product(connection, txn.productId):
            await _lock_chain(connection, environment, txn.originalTransactionId)
            owners = await _owners(connection, environment, txn)
            if not owners and txn.appAccountToken:
                # Token was signed by Apple from the UUID supplied at purchase.
                linked_user = await connection.fetchval(
                    "SELECT id FROM users WHERE id = $1::uuid", str(txn.appAccountToken)
                )
                if linked_user:
                    owners = [{"user_id": linked_user}]
            if len(owners) == 1 and (not txn.appAccountToken or
                    str(txn.appAccountToken).lower() == str(owners[0]['user_id']).lower()):
                signed_at = _date(notification.signedDate)
                status, cutoff, revoked = _status(kind, subtype, txn, renewal, signed_at, data.rawStatus)
                result = await _apply_transaction(
                    connection, owners[0]['user_id'], environment, txn, signed_at, status, cutoff, revoked
                )
            else:
                result = "unknown_transaction" if not owners else "ambiguous_owner"
                await connection.execute(
                    "UPDATE billing_webhook_events SET event_type = $2 WHERE provider = 'apple' AND event_id = $1",
                    event_id, result + ':' + kind,
                )
        elif inserted and kind == "TEST":
            result = "test_accepted"
    logger.info("Apple notification type=%s subtype=%s environment=%s result=%s event=%s",
                kind, subtype, environment, result, notification.notificationUUID)
    return {"processed": True, "type": kind, "result": result}


async def _pro_product(connection, product_id: str) -> bool:
    return bool(await connection.fetchval(
        """SELECT 1 FROM billing_products WHERE platform = 'ios' AND external_product_id = $1
           AND entitlement_key = 'pro' AND is_active""", product_id
    ))


async def _retrieve_signed_transaction(transaction_id: str) -> str:
    settings = get_settings()
    if not all((settings.apple_issuer_id, settings.apple_key_id, settings.apple_private_key)):
        raise RuntimeError("App Store Server API credentials are unavailable")
    key = settings.apple_private_key.encode()
    if not key.startswith(b"-----BEGIN"):
        key = base64.b64decode(key, validate=True)
    client = AppStoreServerAPIClient(
        key, settings.apple_key_id, settings.apple_issuer_id,
        settings.apple_bundle_id, apple_environment(),
    )
    try:
        response = await asyncio.to_thread(client.get_transaction_info, transaction_id)
    except APIException as exc:
        if exc.http_status_code == 404:
            raise ValueError("Apple transaction not found") from None
        raise RuntimeError("App Store Server API request failed") from None
    return response.signedTransactionInfo


async def sync_ios_purchase(user_id: str, purchase_data: dict) -> dict:
    transaction_id = purchase_data.get("transactionId") or purchase_data.get("id")
    if not transaction_id:
        raise ValueError("Missing Apple transaction ID")
    signed = purchase_data.get("signedTransactionInfo") or purchase_data.get("purchaseToken")
    if not signed:
        signed = await _retrieve_signed_transaction(transaction_id)
    txn = await verify_and_decode_jws(signed, "transaction")
    _require_transaction(txn)
    if (txn.transactionId != transaction_id or txn.productId != purchase_data.get("productId")):
        raise ValueError("Apple purchase does not match transaction or product")
    environment = apple_environment().value.lower()
    pool = await get_pool()
    async with pool.acquire() as connection, connection.transaction():
        if not await _pro_product(connection, txn.productId):
            raise ValueError("Unknown Apple product")
        await _lock_chain(connection, environment, txn.originalTransactionId)
        owners = await _owners(connection, environment, txn)
        if owners and (len(owners) != 1 or str(owners[0]['user_id']) != user_id):
            raise ValueError("Apple purchase is already linked to another account")
        if txn.appAccountToken and str(txn.appAccountToken).lower() != user_id.lower():
            raise ValueError("Apple purchase is linked to another account")
        if not owners and not txn.appAccountToken and not purchase_data.get("signedTransactionInfo") and not purchase_data.get("purchaseToken"):
            raise ValueError("An unlinked Apple purchase requires signed StoreKit data")
        existing = await connection.fetchval(
            """SELECT raw_payload ? 'apple_signed_at' FROM billing_transactions
               WHERE source = 'app_store' AND environment = $1 AND external_transaction_id = $2""",
            environment, txn.transactionId,
        )
        # Restoring an already verified purchase cannot overwrite server event state.
        if not existing:
            signed_at = _date(txn.signedDate)
            status, cutoff, revoked = _status("SYNC", None, txn, None, signed_at)
            await _apply_transaction(connection, user_id, environment, txn, signed_at, status, cutoff, revoked)
    return {"status": "ok", "entitlement": "pro"}
