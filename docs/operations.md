# ICU Bed Tracker deployment and operations

## Environments

Use a separate Supabase project, database roles, Redis database, mail credentials, secrets and Vercel environment for each deployment stage. Run the local demo with `APP_MODE=demo`. The synthetic seed is created only in the local file store. Keep external previews access-protected. Production requires `APP_MODE=live`, verified facility records and a consenting hospital. A blank live database is a valid empty directory.

## Database and first administrator

1. Create a Supabase PostgreSQL project in a suitable region. Leave the `care` schema out of the Data API exposed schema list. Disable public signups and anonymous sign-in. Configure SMTP and Auth rate limits, TOTP MFA, production site URL and exact allowed redirects in the dashboard.
2. Create two login roles, for example `bedline_migrate` and `bedline_runtime`, using a privileged DBA connection. Generate their passwords in your secrets manager. Grant the migration role CONNECT and CREATE on the target database so it can own the `care` schema. The runtime role requires CONNECT only at database level. Both roles should have NOSUPERUSER, NOCREATEROLE, NOCREATEDB and NOBYPASSRLS. Give them no access to Supabase auth tables or other projects.
3. Supply `DIRECT_URL` to the migration pipeline using the migration role and direct port 5432 (a provider-supported session pooler may be used when direct IPv6 is unavailable). Give the app `DATABASE_URL` with the runtime role on the Supavisor transaction pooler, port 6543, and `pgbouncer=true&connection_limit=1&pool_timeout=8`. Use the exact host and username format from the project’s Connect dialog. Budget for every concurrent function instance plus operational connections. Keep the migration credential out of deployed runtime environment variables. Prisma migration needs both URL variables in CI.
4. Run `npm ci` and `npm run db:deploy` in the release job, then grant runtime USAGE on schema `care` and SELECT, INSERT, UPDATE, DELETE on its tables. Configure matching default table privileges for the migration owner. Revoke access from PUBLIC, the Supabase anon and authenticated roles. Test with the runtime role that application reads and writes work and DDL outside the schema is denied.
5. Invite the first platform operator through the Supabase dashboard. Verify their identity and the invitation address independently. Record their exact Auth user UUID in a change ticket. After acceptance and MFA enrollment, the migration owner can bootstrap a membership with a bound parameter as shown below. A second operator should review the assignment. No end-user form grants platform administration.

```sql
-- Run through a database client that binds $1 as the verified Auth user UUID.
BEGIN;
INSERT INTO care."Membership"(id,data)
VALUES ($1, jsonb_build_object('id',$1::text,'userId',$1::text,
  'role','platform_admin','hospitalId',NULL,'unitIds','[]'::jsonb,'active',true));
COMMIT;
```

6. Configure the invite and recovery email templates to use a same-site confirmation URL, for example `{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=invite` (use `type=recovery` for reset). Configure `APP_ORIGIN` and `SITE_URL` as the same canonical HTTPS origin. Confirm the setup path, TOTP, membership revocation and rejected wrong-hospital access in staging. The staff invite worker needs the server-only service role key. Rotate this key through the provider and deployment secret store.
7. Import authorized directory rows after review. Invite a prospective claimant through Supabase Auth, have them sign in to the portal and submit a claim, independently verify their hospital affiliation, then approve the claim for the correct verified hospital. A hospital administrator must verify ownership, contacts, ICU service and operational capacity. Verify one Adult ICU with written consent, including what counts as ready, who can update it, the freshness budget, shift handovers, and whether the HMS can reserve. Document approval before publishing live services.

## Vercel release

- Use the project root with the Next.js preset and a supported Node LTS satisfying Next.js 16. Configure production and preview secrets independently. Set `APP_ORIGIN`, `SITE_URL`, Supabase URL/publishable key, server service-role key, database pool URL, Redis REST URL/token, and a cryptographically random `CRON_SECRET` of at least 32 bytes. Credentials must stay in the deployment secret store. Only public Supabase connection values should have a `NEXT_PUBLIC_` prefix.
- Set the function region near the chosen database. Start at pilot scale, monitor pool wait time and p95 transaction duration, and cap platform concurrency according to database capacity. Publish only after migration and successful build, checks, portal update, expiry, request collision and real provider acceptance tests in authorized staging.
- On a Vercel plan supporting five-minute Cron Jobs, add `"crons": [{"path": "/api/internal/jobs", "schedule": "*/5 * * * *"}]` to `vercel.json`. Vercel supplies the bearer token from `CRON_SECRET`. On Hobby, use a trusted external HTTPS scheduler that calls the same endpoint every five minutes with the bearer credential. Before enabling email verification or alerts, confirm protected job execution in staging. One invocation claims at most 12 deliveries, and overlapping invocations use per-delivery leases.
- Use Redis-compatible REST supporting EVAL, INCR, EXPIRE and TTL, with a distinct credential and namespace per environment. Every instance uses the same store. Account, recipient, API-key and browser-network quotas have distinct buckets. App-level writes/readouts fail closed when Redis is unavailable. Directory fallback uses the stable content independently. Error bodies include a request ID. Test a shared limit by addressing two staging instances configured to the same Redis database. The local adapter cannot verify this deployment property.
- Configure the verified sending domain, `MAIL_FROM` and `RESEND_API_KEY` before setting `ALERTS_ENABLED=true` and/or `BED_REQUESTS_ENABLED=true`. Require contact verification, alert consent, hospital response ownership and a tested unsubscribe path. Keep flags off until staff have rehearsed abandoned requests, timeouts and cancellations. Provider delivery uses each job ID as an idempotency key. Review ambiguous delivery after the provider’s deduplication window before considering redelivery. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
- Run a production-mode preview against distinct staging services. Protect all preview URLs, including generated hostnames and branch aliases. Limit deployment and environment secret access. Do not promote data or secrets from demos to production. Keep raw credentials, email addresses, Auth tokens, authorization headers, query strings and partner payloads out of log drains.

## Firewall and observability

Vercel enables platform-level DDoS mitigation. Configure application-specific rules on the project and its generated domains. Start each custom rule in logging mode. Review traffic from hospital networks and legitimate crawlers before choosing an enforcement threshold. Available managed rules, retention, alerts and rule quotas vary by plan. [Vercel Firewall](https://vercel.com/docs/vercel-firewall) · [Custom rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)

| Route | Initial treatment |
| --- | --- |
| Canonical directory, hospital and area pages | Cache verified directory content. Allow verified search crawlers for indexable pages. Measure per-path traffic and preserve static CSS/font access. |
| `/api/availability` | Keep private/no-store. Observe polling rates and aggregate load at shared mobile gateways. Use 429 and Retry-After if sustained abusive volume persists. |
| `/api/auth/*`, `/api/public/*` | Watch account, recipient and IP quotas and provider-native Auth limits. Log suspicious browser traffic before selectively challenging browser entry pages. |
| `/api/portal` | Prioritize authenticated unit updates and verification. Keep valid source changes available to authorized staff. |
| `/api/v1/partner/*` | Keep machine requests challenge-free. Use bearer authentication, scoped quotas, strict JSON, tight size limits and provider source restrictions when certified. |
| `/api/internal/jobs` | Require the scheduler credential. Observe failures, backlog, lease age and retry count. |

Monitor HTTP request counts, 4xx/5xx, p95 duration, DB connections/locks, rejected partner events by safe error category, number of stale units, expired holds and failed jobs. Alert operators for prolonged fresh-data loss or increasing backlog. Aggregate metrics from safe request IDs and status counts. An authenticated operator may inspect the review inbox and audit records. Use a synthetic uptime check for the directory and an isolated staging unit for writes. Never issue test writes to a live patient-facing source. Stage rule changes as log → bounded enforcement → review. Retain an immediate rollback owner and last-known-good rules.

**Traffic surge.** Inspect Vercel Firewall and function/database metrics. Preserve directory pages, verified phone links, authenticated hospital writes and partner ingestion. Reduce expensive public requests, defer delivery and increase polling intervals. Narrow enforcement to affected paths or abusive fingerprints and review shared-network false positives.

**Database or limiter outage.** Let deadlines expire. Keep directory access available from its last verified snapshot and phone fallback. Pause new high-cost requests. Restore shared storage, recheck consistency and compare inbound HMS versions before reopening writes.

**Compromised machine key.** Revoke the specific key, review source and audit timestamps, pause publication if the last valid observation is uncertain, and rotate with the hospital. Require a checked new observation before resuming publication. For a service-role, database or mail-provider key incident, rotate at both the provider and deployment, redeploy and inspect audit history.

**Backups and restore.** Enable database backups and a retention/PITR tier appropriate for the hospital agreement. Encrypt backups, restrict operators and rehearse a restore to a segregated staging project. Pause requests and mail, reconcile restored holds and partner queues with the hospital, and set `REQUIRE_VERIFIED_AFTER` to the UTC recovery timestamp on every instance *before* resuming traffic. Revoke any restored superseded credentials. Request new observations, compare current source versions and reconcile any ambiguous deliveries before restarting workers. Verify positive availability stays hidden until a new check.

**Retention and deletion.** The bounded worker clears used or expired verification intents, strips mail contacts and links from delivery payloads after one day, and removes request contact data and inactive subscription contact data 30 days after expiry. Monitor repeated job execution so its bounded batches drain the backlog. Minimize free text in public reports. Handle any mistakenly supplied clinical details and deletion requests through restricted operations. Agree on the shortest lawful pilot retention with the hospitals, publish a support channel, and regularly purge reports, invitation records and metadata using a reviewed maintenance job or controlled DBA transaction. Delete obsolete mail-provider records according to its retention policy. Preserve only pseudonymous operational outcomes and the audit history required by the agreement. Drill deletion against staging backups and document when deletions age out of backups. Review dependencies monthly and expedite verified security fixes.

## Links

[Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Vercel cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) · [Deployment protection](https://vercel.com/docs/deployment-protection) · [Request headers](https://vercel.com/docs/headers/request-headers)
