import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import jwt
import pytest
from appstoreserverlibrary.models.Environment import Environment

from app.services import apple_billing_service as apple


NOW = datetime.now(timezone.utc)


def millis(value):
    return int(value.timestamp() * 1000)


def transaction(**fields):
    return SimpleNamespace(**{
        "transactionId": "renewal", "originalTransactionId": "original",
        "productId": "ios.pro_monthly", "purchaseDate": millis(NOW - timedelta(days=1)),
        "expiresDate": millis(NOW + timedelta(days=29)), "signedDate": millis(NOW),
        "revocationDate": None, "appAccountToken": None, **fields,
    })


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["notification", "transaction", "renewal"])
async def test_reject_unsigned_payload(kind, monkeypatch):
    monkeypatch.setattr(apple, "apple_environment", lambda: Environment.SANDBOX)
    forged = jwt.encode({"bundleId": "com.cutthecrap.app", "environment": "Sandbox"}, "fake-secret", algorithm="HS256")
    with pytest.raises(ValueError, match="Invalid Apple signed payload"):
        await apple.verify_and_decode_jws(forged, kind)


@pytest.mark.parametrize("kind, subtype, expected", [
    ("DID_RENEW", None, "active"),
    ("SUBSCRIBED", None, "active"),
    ("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED", "active"),
    ("EXPIRED", "VOLUNTARY", "expired"),
    ("REFUND", None, "revoked"),
    ("REVOKE", None, "revoked"),
    ("DID_FAIL_TO_RENEW", None, "billing_retry"),
    ("DID_FAIL_TO_RENEW", "GRACE_PERIOD", "grace_period"),
    ("GRACE_PERIOD_EXPIRED", None, "expired"),
])
def test_lifecycle(kind, subtype, expected):
    txn = transaction()
    renewal = SimpleNamespace(gracePeriodExpiresDate=millis(NOW + timedelta(days=33)))
    status, cutoff, revoked = apple._status(kind, subtype, txn, renewal, NOW)
    assert status == expected
    assert cutoff == apple._date(renewal.gracePeriodExpiresDate if expected == "grace_period" else txn.expiresDate)
    assert (revoked is not None) == (expected == "revoked")


class ConnectionContext:
    def __init__(self, value):
        self.value = value

    async def __aenter__(self):
        return self.value

    async def __aexit__(self, *exc):
        return False


def mock_notification(kind="DID_RENEW", subtype=None, signed_transaction="transaction", signed_renewal="renewal"):
    return SimpleNamespace(
        rawNotificationType=kind, rawSubtype=subtype, signedDate=millis(NOW),
        notificationUUID=str(uuid4()), version="2.0",
        data=SimpleNamespace(signedTransactionInfo=signed_transaction,
                             signedRenewalInfo=signed_renewal, rawStatus=1),
    )


@pytest.mark.asyncio
async def test_invalid_nested_renewal_never_writes(monkeypatch):
    verify = AsyncMock(side_effect=[mock_notification(), transaction(), ValueError("invalid")])
    pool = AsyncMock()
    monkeypatch.setattr(apple, "verify_and_decode_jws", verify)
    monkeypatch.setattr(apple, "get_pool", pool)
    with pytest.raises(ValueError):
        await apple.handle_notification("outer")
    pool.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("inserted, owners, result", [
    (None, [], "duplicate"),
    (1, [], "unknown_transaction"),
    (1, [{"user_id": uuid4()}], "active"),
])
async def test_notification_retries_and_owner(monkeypatch, inserted, owners, result):
    txn = transaction()
    renewal = SimpleNamespace(originalTransactionId="original", gracePeriodExpiresDate=None)
    verify = AsyncMock(side_effect=[mock_notification(), txn, renewal])
    monkeypatch.setattr(apple, "verify_and_decode_jws", verify)
    connection = SimpleNamespace(fetchval=AsyncMock(return_value=inserted),
                                 fetch=AsyncMock(return_value=owners), execute=AsyncMock(),
                                 transaction=lambda: ConnectionContext(None))
    pool = SimpleNamespace(acquire=lambda: ConnectionContext(connection))
    monkeypatch.setattr(apple, "get_pool", AsyncMock(return_value=pool))
    apply = AsyncMock(return_value="active")
    monkeypatch.setattr(apple, "_apply_transaction", apply)
    response = await apple.handle_notification("outer")
    assert response["result"] == result
    assert verify.await_count == 3
    assert apply.await_count == (1 if result == "active" else 0)


@pytest.mark.asyncio
async def test_lifecycle_with_postgres(monkeypatch):
    """Exercise real SQL using session-local tables, never a customer's rows."""
    import asyncpg

    dsn = os.environ.get("APPLE_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("Optional PostgreSQL integration test")
    conn = await asyncpg.connect(dsn)
    try:
        await conn.execute("""
            CREATE TEMP TABLE billing_transactions (
                id uuid DEFAULT gen_random_uuid(), user_id uuid, source text,
                external_transaction_id text, external_original_id text,
                external_product_id text, raw_payload jsonb, environment text,
                purchased_at timestamptz, expires_at timestamptz, revoked_at timestamptz,
                UNIQUE (source, external_transaction_id));
            CREATE TEMP TABLE billing_products (
                platform text, external_product_id text, entitlement_key text, is_active bool);
            CREATE TEMP TABLE user_entitlements (
                user_id uuid, entitlement_key text, source text, status text,
                external_ref text, expires_at timestamptz, metadata jsonb,
                UNIQUE (user_id, entitlement_key, source));
            CREATE TEMP TABLE billing_webhook_events (
                id uuid DEFAULT gen_random_uuid(), provider text, event_id text, event_type text,
                UNIQUE (provider, event_id));
            INSERT INTO billing_products VALUES
                ('ios', 'ios.pro_monthly', 'pro', true), ('ios', 'ios.pro_yearly', 'pro', true);
        """)
        user_id = uuid4()
        await conn.execute("""
            INSERT INTO billing_transactions (user_id, source, external_transaction_id,
                external_original_id, environment) VALUES ($1, 'app_store', 'original', 'original', 'sandbox')
        """, user_id)
        pool = SimpleNamespace(acquire=lambda: ConnectionContext(conn))
        monkeypatch.setattr(apple, "get_pool", AsyncMock(return_value=pool))
        monkeypatch.setattr(apple, "apple_environment", lambda: Environment.SANDBOX)
        txn = transaction()
        renewal = SimpleNamespace(originalTransactionId="original", gracePeriodExpiresDate=None)

        async def deliver(kind, signed_date, subtype=None, transaction_info=txn):
            notification = mock_notification(kind, subtype)
            notification.signedDate = millis(signed_date)
            monkeypatch.setattr(apple, "verify_and_decode_jws",
                                AsyncMock(side_effect=[notification, transaction_info, renewal]))
            return await apple.handle_notification("outer")

        async def entitlement():
            return await conn.fetchrow("SELECT status, expires_at FROM user_entitlements WHERE user_id=$1", user_id)

        assert (await deliver("DID_RENEW", NOW))["result"] == "active"
        assert (await entitlement())["status"] == "active"
        assert (await deliver("DID_CHANGE_RENEWAL_STATUS", NOW + timedelta(seconds=1),
                              "AUTO_RENEW_DISABLED"))["result"] == "active"
        assert (await entitlement())["expires_at"] == apple._date(txn.expiresDate)
        assert (await deliver("REFUND", NOW + timedelta(seconds=2)))["result"] == "revoked"
        assert (await entitlement())["status"] == "revoked"
        assert (await deliver("DID_RENEW", NOW))["result"] == "stale_or_conflicting_transaction"
        assert (await entitlement())["status"] == "revoked"
        assert (await deliver("REFUND_REVERSED", NOW + timedelta(seconds=3)))["result"] == "active"
        assert (await deliver("EXPIRED", NOW + timedelta(seconds=4)))["result"] == "expired"
        assert (await entitlement())["status"] == "expired"
        assert await conn.fetchval("SELECT count(*) FROM billing_transactions") == 2
    finally:
        await conn.close()
