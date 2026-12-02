# ICU Bed Tracker

ICU Bed Tracker is a bilingual hospital directory and bed availability board for Dhaka. Families can look up admission-ready beds and verified admissions contacts. Hospital staff use a separate portal to publish bed counts, forecast releases, and manage requests and referrals.

The local demo uses fictional hospitals, simulated bed counts, and sample prices. For a real admission, confirm availability with the hospital’s admissions desk.

## Run the local demo

Install Node.js 22 and npm, then run these commands from the project directory.

```sh
npm ci
npm run dev
```

| Page | URL |
| --- | --- |
| English availability board | [localhost:3000](http://localhost:3000) |
| Bangla availability board | [localhost:3000/bn](http://localhost:3000/bn) |
| Hospital staff portal | [localhost:3000/portal](http://localhost:3000/portal) |

The demo runs without a database, a Supabase account, or an email provider. The app creates sample data on the first visit and saves changes in `.data/network-demo-v1.json`. Bed reports still expire between sessions. To start with fresh sample data while keeping the existing demo, set `DEMO_STORE_PATH` to a new file path before starting the server.

## Find a bed and check hospital details

1. Search by hospital, branch, area, or unit type. Use **Filters** to narrow by area, unit type, ownership, or emergency service. Select **Ready now** to see units with a current report of admission-ready beds.
2. Open a unit card to check the count, reporting source, and when it was last verified and expires. The card also links to the hospital profile. It shows the admissions phone number, directions, daily bed charge, deposit, and what the charge covers when those details are verified and available.
3. Open **Hospital directory** for a list view. Bookmark a unit to find it under **Saved hospitals** in the same browser.
4. Open **Release forecasts** for estimated bed releases and their time windows in Dhaka time. Forecasts are excluded from the ready-bed total.

The board supports Adult ICU, NICU, PICU, CCU, HDU, Ward, and Cabin. It refreshes automatically and replaces expired counts with **Update needed**. **At capacity** means the last valid report showed zero admission-ready beds. **Awaiting report** means there is no availability report to show.

### Requests, alerts, and corrections

| Action | Information you provide | What happens next |
| --- | --- | --- |
| **Request a bed** | Select a unit with a ready bed, choose **Family bed request** or **Clinician referral**, and provide a contact email. | Verify the email address so the receiving hospital can review the request. The hospital must confirm the admission. |
| **Availability alerts** | Choose an area and unit type, enter an email address, and consent to receive alerts. | After email verification, you can receive an alert when a matching unit reports an admission-ready bed. |
| **Report an issue** | Open the relevant unit card and choose **Reported availability**, **Desk phone number**, or **Tariff or deposit**. | Staff can review the report in the portal’s **Review inbox**. The form requires no email address. |

In the demo, submit a request or alert with an example address such as `name@example.com`. Select **Open demo message**, then **Confirm your email** on the next page. Keep patient names, identity documents, and medical records out of these forms.

On a live site, each feature must be enabled before its request or alert button appears. A unit that reports through a hospital management system (HMS) can receive bed requests only if its HMS can acknowledge reservations.

## Use the hospital staff portal

Choose a role directly in the demo. Sign out to switch roles. On a live site, sign in with your invited work email and password. With the default authentication settings, staff also enter a six-digit code from an authenticator app.

| Role | What you can do |
| --- | --- |
| **Unit staff** | Verify and publish bed counts for assigned units, manage release estimates, handle requests and referrals, review reported discrepancies, and see recent activity. |
| **Hospital administrator** | Manage the hospital’s staff invitations and permissions, update directory details and prices, and configure reporting sources, manual overrides, and partner API keys. |
| **Platform administrator** | Review hospital workspace claims and directory imports, verify and publish services, manage search pages and indexing settings, and retry failed deliveries. |

### Publish a bed count in the demo

1. Choose **Unit staff**. In **Unit desk**, select **Palm Grove Hospital · Adult ICU**.
2. Enter `1` in **Ready beds now**. For a real unit, count beds that are staffed, prepared, and available for a new admission. Exclude occupied, held, closed, and still-preparing beds.
3. Tick **I checked this unit’s availability just now** and select **Publish verified count**. Use **Unit temporarily closed** if the unit is closed. If the count is unchanged and the previous report is still valid, check it again and select **Reverify unchanged**.
4. Search for **Palm Grove** on the English board and refresh. Its card should show **1 bed ready**. Open it to see the new verification time.

In **Release estimates**, enter the estimated bed count and start and end times in Dhaka time. Staff can revise or cancel a manually entered estimate. In **Requests**, confirm a hold only after the receiving desk confirms a place. For an API-backed unit, the connected HMS acknowledges the reservation. An administrator can enable a timed manual override in **Sources & keys** by entering the duration and reason.

## Information needed to onboard a hospital

| Step | Information to prepare |
| --- | --- |
| Directory import | An authorized data source and extract date. Each JSON record needs the facility registry ID (`facilityId`), branch (`branch`), hospital name (`name`), and area (`area`). Import up to 100 rows at a time. |
| Hospital workspace claim | An invited account, hospital name, facility registry ID, and institutional contact email. A platform administrator verifies the applicant’s authority with the hospital before approving access. |
| Service publication | Hospital name, branch, area, confirmed unit type, operational bed count, verified admissions desk number, and the source of the hospital’s verification. |
| Additional directory details | Bangla hospital name, branch, and area, ownership, emergency services, directions link, and installed bed count, as available. Enter known daily charges and deposits in BDT and describe inclusions and extras. Leave unknown or unverified charges blank. |
| Routine bed reports | Current admission-ready count, temporary closure status, and confirmation that the unit was just checked. The ready count must be within operational capacity. Reports default to 30 minutes of validity for staff entry and 15 minutes for API reports. |
| Staff invitations | Work email, role, and unit assignments where applicable. |
| HMS integration | A stable external ID mapped to an approved unit and a scoped API key. Each availability snapshot needs an observation timestamp, event ID, increasing version number, ready count, and closure status. Enable reservation handling only after the HMS can acknowledge reservations. |

After approving the directory import, fill in the branch details in **Directory**. A platform administrator uses **Verify and publish service** to publish the verified unit. Before going live, obtain the hospital’s permission and identify the admissions desk responsible for availability reports and requests.

## Developer setup and checks

### Try the HMS integration

With the local server running, open a second terminal and run the simulator.

```sh
node scripts/hms-demo.mjs
```

The simulator updates a fictional unit and revokes its temporary key when it finishes. Set `DEMO_ORIGIN` if the app is running on a different port. [HMS onboarding guide](docs/partner-onboarding.md) · [OpenAPI contract](public/openapi.json)

### Run project checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

To run the production build locally with demo data, set `APP_MODE=demo` before running `npm start`.

To test PostgreSQL constraints, conflicting writes, and concurrent last-bed holds, use a disposable PostgreSQL database on `127.0.0.1`. Set `DATABASE_URL` and `DIRECT_URL` to its connection string. Set `APP_MODE=live`, `LOCAL_DATABASE_TEST=1`, and `BED_REQUESTS_ENABLED=true`. Run `npm run db:deploy` followed by `npx tsx prisma/check-local.ts`. The check writes test records to the database.

### Deploy in live mode

- Set `APP_MODE=live` and apply the Prisma migrations. The Next.js app uses Prisma and a private PostgreSQL `care` schema, Supabase Auth for staff, Redis for rate limits, and a protected job runner for background work. [Environment template](.env.example) · [Prisma migrations](prisma/migrations)
- Publish after the participating hospital approves the pilot and verifies its directory records and admissions desk responsibilities. Test email verification and delivery in staging before setting `BED_REQUESTS_ENABLED=true` or `ALERTS_ENABLED=true`. The runbook covers Supabase and Vercel setup, the Resend sending domain and API key, job scheduling, and recovery. [Operations runbook](docs/operations.md)
- Forecast shifts start at 06:00, 14:00, and 22:00 Dhaka time by default. Set `FORECAST_SHIFT_HOURS` to three ascending local hours to change them. The pilot board refreshes availability for up to 200 units. Larger API consumers can paginate `/api/availability` with a cursor. [OpenAPI contract](public/openapi.json)
