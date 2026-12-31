# Apple App Store Server Notifications V2

| API | Workload environment | Apple environment | Notification URL |
| --- | --- | --- | --- |
| Development | staging | Sandbox | https://dev.ctc.api.deploy-box.com/api/v1/billing/apple/notifications |
| Production | production | Production | https://ctc.api.deploy-box.com/api/v1/billing/apple/notifications |

Application identity: bundle ID `com.cutthecrap.app`, App Store numeric ID `6761305478`.
Both `ios.pro_monthly` and `ios.pro_yearly` map to `pro` in migration 005.

Incoming notifications and both nested JWS values are verified using Apple's
official Python server library. The trusted root certificate is Apple Root CA G3
from [Apple PKI](https://www.apple.com/certificateauthority/). Its SHA-256
fingerprint is `63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179`.
The verifier performs online certificate revocation checks. No credential is
required to receive or verify notifications.

Event UUID, transaction changes, and entitlement projection are committed in
one database transaction. Duplicate events and older state updates are harmless.
During grace, the entitlement remains active until the signed grace deadline;
the underlying Apple state is recorded in metadata. A canceled auto-renewal
retains the paid expiration date. Unknown original transactions are acknowledged
and their event IDs are retained for reconciliation. Once a purchase is linked,
the same notification may be replayed from Apple's notification history.
Logs contain event type, subtype, environment, UUID, and outcome.

## Database permissions and delivery diagnosis

The API role requires SELECT, INSERT and UPDATE on `billing_webhook_events`
for atomic event deduplication and unknown-transaction reconciliation.
The production role is `cutthecrap_prod_user` on `cutthecrap_prod`.
If the role already has INSERT but lacks SELECT or UPDATE, an authorized
PostgreSQL administrator can repair those two grants without modifying data:

```sql
GRANT SELECT, UPDATE ON TABLE public.billing_webhook_events
TO cutthecrap_prod_user;
```

If Apple's test reports `UNSUCCESSFUL_HTTP_RESPONSE_CODE`, check the
application's `logs/combined.log` for the notification processing result and
exception class. An `InsufficientPrivilegeError` on the event table causes
HTTP 500 and prevents the event transaction from committing.

For `TIMED_OUT`, verify the public HTTPS URL independently, check the app's
configured server URL, and look for inbound connections on TCP 443 from
[Apple's published network](https://developer.apple.com/documentation/AppStoreServerNotifications/enabling-app-store-server-notifications)
(`17.0.0.0/8`). A successful local replay of Apple's signed TEST payload
verifies signature and handler behavior; Apple's `SUCCESS` delivery status
confirms the server-to-server path. A second replay should return `duplicate`
and HTTP 200.

## Credentials and Apple test flow

The App Store Server API's authenticated calls (including Get Transaction Info,
Request a Test Notification, Get Test Notification Status and Get Notification
History) require an In-App Purchase key from App Store Connect, its Key ID,
and the Issuer ID. Store these in the matching Azure Key Vault using the
following secret names. Never commit the .p8 key or place it on a command line.

* `ctc-apple-issuer-id`
* `ctc-apple-key-id`
* `ctc-apple-private-key` (PEM contents or base64-encoded PEM)

`ctc-apple-shared-secret` is optional for legacy receipt verification and
is not used by V2 or the App Store Server API. The Pi launcher reads these
optional entries on startup.

An iOS client can submit Apple-signed StoreKit 2 transaction data as
`signedTransactionInfo` or `purchaseToken` instead of relying on the API
lookup. An unlinked transaction requires signed client data or a matching
Apple-signed app account token. Existing transaction chains cannot be taken
over by another user.

With the sandbox credentials configured, use the official library
`AppStoreServerAPIClient(..., Environment.SANDBOX)` to call
`request_test_notification()`; retain the `testNotificationToken`, then call
`get_test_notification_status(token)`. The response should report a successful
delivery, and the dev API logs should report `TEST`, `sandbox`, and
`test_accepted`. For production, use `Environment.PRODUCTION` to send the
same non-customer TEST event. Apple's TEST request does not create, renew,
expire, or refund a subscription.

For lifecycle tests, purchase each product in the sandbox using a dedicated
test account; verify its original transaction is linked in the dev database.
Observe accelerated renewals, disable auto-renewal and wait for expiration,
then request a sandbox refund. Check `billing_transactions`,
`user_entitlements`, `billing_webhook_events`, and the API logs after each
event. Use the production TEST event or a malformed-payload HTTP check only
for production endpoint verification.

References: [App Store Server Notifications V2](https://developer.apple.com/documentation/appstoreservernotifications/app-store-server-notifications-v2),
[Apple Python server library](https://github.com/apple/app-store-server-library-python).
