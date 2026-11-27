# Hospital software onboarding

Your hospital or its authorized HMS vendor owns the connection. A directory entry establishes a facility identity. A partner feed requires a separate clinical operations sign-off, scoped server key, authorized unit mapping, current verification and successful staging tests.

## Mapping worksheet

| Field | Agree with the hospital |
| --- | --- |
| Facility and branch | Review facility ID, branch, lawful directory source, service unit and receiving desk. |
| External unit ID | Fix one stable, opaque source ID mapped to one approved branch unit. Record its owner and signing authority. |
| Installed / operational | Document physical installed beds versus staffed and operational beds. Leave unknown capacity blank. |
| Admission ready | A bed is open for a new admission after staff, equipment, preparation and cleaning are complete. Exclude occupied, closed, preparing, out-of-service and reserved beds. Validate against the receiving desk count. |
| Observation and version | Send ISO-8601 timestamps with timezone, stable event IDs, monotonically increasing positive source versions, and a new observation only for a newly checked state. Sync vendor clocks. |
| Future window | Specify stable planned event ID, version, time range, estimated count and cancellation/fulfillment signal. Forecasts do not contribute to current capacity. |
| Reservations | Enable only after the vendor can reserve atomically and send a stable reference, baseline source version and expiry. Test acceptance, decline, cancellation, timeout and an intervening snapshot. |

## Set up and test locally

From the project root, run `npm ci` and `npm run dev`. In a second terminal, run `node scripts/hms-demo.mjs`. The simulator signs in to the local synthetic workspace, creates a temporary unit key, publishes and replays a readiness observation, verifies it again, publishes and cancels a release estimate, checks the public read, then revokes its key. For a different local port set `DEMO_ORIGIN` to the matching loopback origin. The simulator changes the selected fictional unit.

In authorized staging, create a unit, attest service and desk ownership, configure the source and mapping, and issue a key in the staff portal. Available scopes are `units`, `availability`, `forecast` and `reservations`. Copy the secret once into the hospital's server-side vault. Keep separate credentials for test and production and never put keys in browser code or support tickets.

Fetch `GET /api/v1/partner/units` with `Authorization: Bearer <partner-key>`. Compare returned mappings with the signed-off unit list. Use `Content-Type: application/json` for mutations. The machine-readable OpenAPI 3.1 contract is served at `/openapi.json`.

## Snapshot and confirmation

Send one aggregate per `PUT /api/v1/partner/availability`. Each body is applied atomically. A batch or an extra field is rejected. Replace the example IDs and observation time with the current, verified source data.

```json
{
  "externalUnitId": "DEMO-ADULT-01",
  "eventId": "demo-hms-event-1042",
  "version": 1042,
  "observedAt": "2026-11-28T09:12:00+06:00",
  "ready": 2,
  "closed": false
}
```

Retry a lost response with the identical event ID and payload. The request ID changes for each HTTP attempt. An older version cannot overwrite the latest one. A current-version confirmation uses `POST /api/v1/partner/availability/confirm` with a new event ID and observation time plus the unchanged `externalUnitId` and `version`. Do this after an actual unit check. Replays and transport heartbeats leave the observation deadline unchanged. Default freshness budgets are 15 minutes for API and 30 minutes for staff entry.

When source versions unexpectedly restart, stop writes and contact the authorized unit administrator. Reconcile active holds with the hospital, revoke the old key, re-enroll under a distinct external mapping and obtain fresh scoped keys. Verify a current snapshot before restoring public service. During a time-limited manual override, the API may continue to submit observations. Publication returns to API only with a fresh eligible observation after override activation.

## Forecasts and referral delivery

Use `PUT /api/v1/partner/forecasts` to submit the full release window with a stable `id`, fresh `eventId`, incremented forecast version, explicit `estimate`, `startsAt`, `endsAt`, `observedAt` and `status` (`planned`, `cancelled`, `fulfilled`). An estimate of zero is meaningful. Submit a new aggregate when a forecasted bed is actually admission-ready.

For reservation-capable units use authenticated polling. Fetch `GET /api/v1/partner/deliveries` regularly, use the stable delivery ID as the idempotency key in the HMS, and acknowledge with `POST /api/v1/partner/deliveries/ack`. An acceptance carries `deliveryId`, `status: "accepted"`, stable `reference`, `expiresAt` and the current `sourceVersion`. Declines carry `deliveryId` and `status: "declined"`. Only acknowledge after the HMS commits the corresponding outcome. Repeat precisely the same acknowledgment if the network response is lost. On a capacity or version conflict, reconcile the reservation in the HMS before replying again. A request starts pending. A receiving hospital confirmation is required.

While the API baseline remains at the acknowledged version, the application subtracts the active reservation once. The next HMS snapshot must already exclude all active reservations. The application then trusts its newer reported ready count. When polling returns a delivery of kind `release`, reconcile its reservation reference in the HMS and acknowledge with the delivery ID and `status: "accepted"`. Never switch authoritative sources while active reservations are unreconciled. Hospitals without a working reservation capability should direct families to the verified desk.

## Errors and recovery

All application JSON responses carry `requestId`; errors include a stable `error.code` and a readable `error.message`. Keep private contact data and bearer credentials out of logs.

| HTTP | Vendor behavior |
| --- | --- |
| 400 / 404 / 413 / 415 | Fix the mapping, operation, allowed fields, timestamp, count, content type or 8 KiB body. |
| 401 / 403 | Stop retries, check scope/rotation and contact the hospital administrator. |
| 409 | Inspect the latest source state, release status, duplicate event body or version. Resume only with a reconciled event. |
| 429 | Wait for Retry-After, then retry the identical event with jitter. |
| 503 / timeout | Retry identical payload with exponential backoff and jitter. Bound the queue; notify the duty operator if data will expire. |

Rotate by installing a newly scoped key, validating the authorized unit mapping, switching the sender, and revoking the old key. Maintain one active producer per external unit/version sequence. No outbound webhook destination is accepted by this application.
