# Tee-sheet connection foundation

Fairway Flow has a provider-neutral intake contract and a staff booking-status view. No commercial tee-time provider is connected by default. After a partnership, build a small server-side adapter for that provider's approved API, webhook format, and authorization method. Provider credentials stay in the adapter's secret store, never in the website or golfer app.

## Enable a course

Set the server secret `TEE_SYNC_CONNECTIONS` to a JSON array:

```json
[{"course":"bandon","provider":"partner-adapter","token":"REPLACE_WITH_A_RANDOM_32_TO_128_CHARACTER_TOKEN"}]
```

Use a cryptographically random base64url token, scoped to exactly one course/provider. The example is a placeholder, not a usable credential. Node reads the environment variable; Cloudflare reads the same named secret (`wrangler secret put TEE_SYNC_CONNECTIONS`). One connection per course; rotate by replacing its token. Removing a course from the secret revokes its intake access and unlocks manual imports. Do not commit tokens. Existing public deployments remain disconnected until a secret and adapter are configured.

## Adapter contract

Send server-to-server over HTTPS to `POST /api/integrations/teesheet`, with `Content-Type: application/json` and `Authorization: Bearer <course-token>`:

```json
{
  "c": "bandon",
  "provider": "partner-adapter",
  "date": "2026-12-18",
  "eventId": "delivery-0001",
  "slots": [
    {"id":"slot-001","version":1,"status":"booked","tee":1797613200000,"size":4,"start":1,"holes":18},
    {"id":"slot-002","version":1,"status":"open","tee":1797613800000,"size":0,"start":1,"holes":18},
    {"id":"slot-003","version":2,"status":"cancelled","tee":1797614400000,"size":0,"start":1,"holes":18}
  ]
}
```

The sample date is illustrative: intake accepts only the **current operating day in the course's time zone** (including the app's overnight rollover rules). Epoch timestamps are milliseconds, aligned to a whole minute, on that local calendar date. Starting hole must exist; supported round lengths are 9 or 18 holes, limited by course size. Booked slots contain 1–6 players; open/cancelled slots have zero. One normalized slot is one group, not one individual player reservation. An adapter must aggregate individual player bookings into the correct group before delivery.

- IDs: 1–100 letters, digits, underscores, dots or hyphens. Stable slot IDs are required even when time or size changes. They must not contain customer names or contact details.
- `version`: a positive, monotonically increasing integer **per slot**, assigned durably by the adapter if the provider lacks one. Never use delivery order as a substitute for source ordering. Reusing a version with different normalized data returns 409.
- `eventId`: stable for a retried delivery. Recent event receipts are retained (500 per current-day state); slot versions also reject older updates after receipts expire.
- `status`: `booked`, `open`, or `cancelled`. A changed booking uses `booked` with a newer version and full updated fields. Changes, including cancellation, must be explicit; omitted slots are left unchanged. Omission never means cancellation.
- 1–160 slots per request, at most 160 booked slots / 320 known slots per operating day. Body limit: 64 KB; total normalized current-day state is capped at 110,000 bytes. Rate limit: 120 requests/minute/IP. Send batches for initial load and incremental changes afterwards.
- Only normalized fields are stored. No names, emails, payment details, phone coordinates, or raw provider payloads are required or retained.

A success includes `{accepted:true,eventId,duplicate,applied,ignored}`. Acceptance waits for durable booking storage. Replaying the stored state rebuilds the day's group projection after a restart, even if a crash preceded the normal debounced course save. Requests for one course are serialized. Retry transient failures with backoff and the same event ID; investigate 400/401/409 rather than retrying indefinitely.

## Staff behavior and safeguards

The staff tee-sheet screen automatically shows booked, open and cancelled slots, provider, last receipt time, and a warning after 15 minutes without an update. A configured connection with no data says it is waiting; it never claims to be connected. Manual sheet replacement is blocked while a connection is configured. The first sync can adopt a unique unjoined/unstarted imported group at the same tee time and starting hole; ambiguous or already joined imported groups return 409 for onboarding review. Walk-in groups and unrelated imports are retained.

A booking creates a scheduled group, not a check-in, location or claim that it has started. Stable IDs preserve the group's identity when an unstarted booking changes. Cancelling/opening a slot removes only its unstarted scheduled group. If play has begun, the round, scores and timing remain intact and the staff tee sheet displays a review notice. Staff can mark that specific revision reviewed; a later source revision raises a new notice. Changes to started groups do not rewrite their original tee time or round plan.

## When the partner provides its software details

1. Confirm the provider permits access, how group/slot IDs work, its status definitions and timezone, webhook signatures, pagination, quotas and missed-event recovery.
2. Implement provider authentication and webhook signature verification in the adapter. The normalized intake is **not** a replacement for authenticating the provider's original webhook.
3. Map source records into stable group slots, handle split/merged reservations explicitly, and establish a durable source revision strategy. Test time changes, partial cancellations, two-tee starts and duplicate deliveries.
4. Seed the current day, then forward updates. A polling adapter must compare complete paginated snapshots and emit explicit cancellations only after confirming a source record is gone. Failed/partial reads must never cancel groups.
5. Send a fresh no-change delivery periodically (new event ID, unchanged slot versions) so last receipt time reflects a healthy feed. Deliver at least every 5 minutes; keep the original source freshness under adapter monitoring. A healthy intake alone does not prove the provider is current.
6. Run a shadow pilot alongside the source sheet, verify counts and cancellations with the course, then enable the connection. Alert operators on persistent errors or stale reads.

This first foundation is for one operating day and normalized updates. Future-day inventory persistence, provider OAuth screens, provider-specific adapters, automated reconciliation jobs and external alert delivery are still to be implemented with a partner. Booking changes flow from the provider into Fairway Flow; no reservation is written back or cancelled in the provider's system by this intake.

## Verification

`node --test app/tests/tee-sync.test.mjs` checks scope/authentication, strict validation, duplicate and out-of-order deliveries, stable IDs, cancellation after play, import adoption, durable-write failure, restart replay, and private staff visibility. Run the full `npm test` before releasing.
