# ICU Bed Tracker

ICU Bed Tracker is a bilingual hospital directory and ICU availability board with a hospital operations portal. The local workspace uses fictional facilities and simulated capacity. Real admission status and desk contacts require approval from participating hospitals.

## Run locally

Use Node.js 22 LTS and npm. Run the commands from this directory.

```sh
npm ci
npm run dev
```

Open [the availability board](http://localhost:3000), [the Bangla board](http://localhost:3000/bn), or [the staff portal](http://localhost:3000/portal). Choose **Unit staff** in the demo portal, open Palm Grove Hospital, and save or reverify its ready count. Refresh the public card to see the result. **Platform administrator** gives access to the directory review and SEO tools.

The demo database initializes on the first read. Its local state persists under `.data/`. Beds in an existing demo expire normally. Set `DEMO_STORE_PATH` to a new path before starting the app to get a fresh synthetic workspace. Verified emails in demo mode use a local confirmation link. Use disposable example addresses and fictional information.

In a second terminal, test the hospital interface:

```sh
node scripts/hms-demo.mjs
```

The simulator makes test changes to one fictional unit and revokes its temporary key when done. Set `DEMO_ORIGIN` for a different development port. [Hospital software onboarding](docs/partner-onboarding.md) · [OpenAPI contract](public/openapi.json)

## Project checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For a disposable PostgreSQL database on `127.0.0.1`, set `DATABASE_URL` and `DIRECT_URL` to its connection string. Set `APP_MODE=live`, `LOCAL_DATABASE_TEST=1`, and `BED_REQUESTS_ENABLED=true`. Run `npm run db:deploy` and then `npx tsx prisma/check-local.ts` to exercise database constraints, conflicting writes and concurrent last-bed holds. The script writes test records to that database.

Run a local production-mode demo by setting `APP_MODE=demo` before `npm start`. Use a new demo store to test first-run results.

## Reporting and deployment

The Next.js App Router serves the public board, portal and APIs. Live deployments use server-side Prisma against the private PostgreSQL `care` schema, Supabase Auth for staff, and Redis-backed limits. The public board polls within a bounded pilot directory of 200 units. The availability endpoint supports cursors for larger datasets. Canonical directory content is cached separately from short-lived readiness reports. The client independently hides expired reports.

The pilot uses aggregate manual entry and authorized HMS snapshots. Dhaka forecast windows are separate from ready-bed totals. Set `FORECAST_SHIFT_HOURS` to three ascending local hours to configure the operating shifts. The defaults are 06:00, 14:00 and 22:00. HMS delivery uses authenticated polling and acknowledges reservations only after the vendor accepts.

Configure live services from [the environment template](.env.example) and apply the [Prisma migrations](prisma/migrations). The [operations runbook](docs/operations.md) covers Supabase roles and MFA, Vercel deployments and Firewall, Redis, consent-based email, job scheduling, incident response, backups and restore drills. Production setup requires a separately authorized Supabase and Vercel environment, verified facility records and receiving-desk ownership, and a pilot sign-off. Confirm distributed limits and private data handling against staging before enabling requests or alerts.
