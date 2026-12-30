# Arya Tech HMS — Clinic & Hospital Management System

Integrated Clinic & Hospital Management System for Arya Tech, built on the Dockter clinic platform. The
requirements are in [docs/SRS.md](docs/SRS.md) and the phase plan in [docs/PROMPT-clinic-to-hospital.md](docs/PROMPT-clinic-to-hospital.md).
The original clinic system remains in its own repository; this copy is converted phase by phase.

## Folder map

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js 16 (App Router, Tailwind 4, next-intl). Public site at `/{fa,ps,en}`, admin at `/{locale}/admin`. |
| `apps/api` | NestJS 11 REST API at `/api/v1`, Swagger at `/api/docs`. |
| `packages/db` | Prisma 7 schema (every table of the spec), SQL migrations (partial unique indexes, views, ledger triggers), clinic-scoped client, seed. |
| `packages/shared` | Locales, permission keys + default role matrix, enums, Zod schemas, Solar Hijri / Kabul time, phone (E.164), digits, money, amount-in-words. |
| `legacy/` | The old Vite + React site. Read-only reference; not part of the workspace. |
| `docker-compose.yml` | Local PostgreSQL 17, Redis 7 and S3-compatible storage for development. |
| `docker-compose.prod.yml`, `docker/` | Production stack: Caddy (HTTPS), images in `apps/*/Dockerfile`, backup job in `docker/backup`. |
| `scripts/a11y-audit.mjs` | Accessibility audit (`pnpm a11y`). |

## Prerequisites

- Node.js 24+, pnpm 10 (`corepack enable`), Docker Desktop.

## First-time setup

```bash
cp .env.example .env          # development values; change secrets for any shared environment
docker compose up -d          # postgres :5450, redis :6390, S3 storage :9020
pnpm install
pnpm db:deploy                # apply migrations
pnpm db:seed                  # demo clinic, users, fake patients, website content from legacy/
pnpm build                    # build shared packages and apps once
```

Host ports 5450 / 6390 / 9020 (and web 3200 / API 4200) are used so this project runs side by side with the original Dockter clinic system (5440 / 6380 / 9010, 3000 / 4000).

## Daily development

```bash
pnpm dev                      # API on :4200 (nest --watch) and web on :3200 (next dev)
```

- Website: http://localhost:3200 (redirects to `/fa` or the browser's language)
- Admin: http://localhost:3200/fa/admin
- API docs: http://localhost:4200/api/docs

The browser only talks to the web origin: Next.js proxies `/api/v1/*` to the API, so the httpOnly auth cookies
are first-party.

### Demo accounts (development seed only)

All use the password in `SEED_USER_PASSWORD` (`.env`).

| Email | Role |
| --- | --- |
| `admin@arya-hms.local` | Super Admin |
| `doctor@arya-hms.local` | Doctor |
| `reception@arya-hms.local` | Receptionist |
| `accountant@arya-hms.local` | Accountant |

Patients, appointments and payments in the seed are fake (fixed faker seed). Nothing comes from real patient documents.

## Tests and checks

```bash
pnpm lint
pnpm typecheck
pnpm test        # shared unit tests, db integration tests (test DB), API unit tests
pnpm test:e2e    # API end-to-end tests over HTTP against the test DB
```

Integration and e2e tests use `TEST_DATABASE_URL` (`hospital_test`, created by `docker/postgres/init.sql`),
never the development database.

## Database workflow

- Change `packages/db/prisma/schema.prisma`, then `pnpm db:migrate` to create a migration (development).
- Rules Prisma cannot express (partial unique indexes, CHECK constraints, views, triggers) go in hand-written
  migration SQL. `prisma migrate diff` stays empty because Prisma ignores these objects.
- Deploys run `pnpm db:deploy` as a separate step — the app never migrates itself.
- `pnpm db:reset` drops all data (asks Prisma for confirmation).

## API conventions

- Prefix `/api/v1`. Success: `{ success: true, data, meta? }`. Error: `{ success: false, error: { code, message, details? } }`
  where `message` is a translation key (`errors.auth.invalid_credentials`, `validation.phone_invalid`) shown by the
  web app in the user's language.
- Validation uses the Zod schemas from `packages/shared`; unknown fields are stripped.
- `Accept-Language` sets the request locale.
- Typed web client: `pnpm --filter @arya-hms/api build && pnpm --filter @arya-hms/api openapi && pnpm api:client`.

## Security model

- Argon2id password hashes. Access JWT (15 min) + opaque refresh token rotated on every use, stored only as an HMAC
  hash; reusing an old refresh token revokes the whole session family. Logout and password changes end sessions at once.
- Cookies: `dk_access` (path `/`), `dk_refresh` (path `/api/v1/auth`), `dk_session` (marker for the web proxy) —
  all httpOnly, SameSite=Lax, `Secure` when `COOKIE_SECURE=true` (required in production).
- Lockout after 5 wrong passwords for 15 minutes; login rate limit per IP (Redis-backed throttler).
- Permission-based authorization (`@RequirePermissions`) enforced in the API; roles are editable bundles of
  permissions; `cms.edit` can be granted to a single user. Super Admin always keeps every permission.
- Multi-tenancy: every business table has `clinic_id`; the Prisma extension in `packages/db/src/scoping.ts`
  scopes every query to the signed-in user's clinic and rejects writes to another clinic.
- Field encryption (AES-256-GCM) for national ID, medical notes and diagnosis text; HMAC hash of national ID for lookup.
- Medical history is never overwritten: editing or removing a clinical record, prescription, vital signs or an allergy first keeps
  the previous version, encrypted, in the append-only `medical_revisions` table (shown under "Change history").
- Allergy check on every prescription (`packages/shared/src/utils/allergy.ts`): medicine names and common drug families only. The
  interaction check (`interactions.ts`) is a short starter list of serious interactions, compared with the other lines and with
  medicines the patient still takes. Neither replaces a drug database. A warned line needs a written reason, stored encrypted.
- Ledger (`financial_transactions`) is append-only and completed payments are immutable (database triggers).
- Helmet headers, strict CORS (`WEB_ORIGIN`), logs without bodies, cookies or auth headers.
- Audit trail: every create/update/delete by a signed-in user is written to `audit_logs` by a global interceptor
  (field **names** only, never values); medical and billing write richer entries themselves, including every view of
  a medical record. Sign-ins, prints, downloads and exports go to `activity_logs`. Both are browsable in
  Settings → Audit log (`audit.read`).
- Rate limits (Redis): login, token refresh, public booking, and the expensive PDF/export endpoints have their own
  stricter limits on top of the global one.

## Production deployment (one VPS)

Everything runs with Docker Compose behind Caddy, which gets and renews the HTTPS certificate automatically.

| Service | Image / build | Notes |
| --- | --- | --- |
| `caddy` | caddy:2.10 | HTTPS for `DOMAIN` and `files.DOMAIN`; `/api/*` → api, everything else → web; Swagger blocked publicly |
| `web` | `apps/web/Dockerfile` | Next.js standalone server |
| `api` | `apps/api/Dockerfile` (target `runtime`) | NestJS + Chromium for server-side PDFs; report export worker |
| `migrate` | same Dockerfile (target `migrate`) | one-off: `prisma migrate deploy` (and the first production seed) |
| `postgres`, `redis`, `storage` | official images | data in named volumes; `storage` can be replaced by any S3 bucket |
| `backup` | `docker/backup` | daily dump + off-server copy + weekly restore test |

First install on the server (DNS for `DOMAIN` and `files.DOMAIN` pointing at it, ports 80/443 open):

```bash
git clone <repo> /opt/arya-hms && cd /opt/arya-hms
cp .env.production.example .env.production        # fill in every value (openssl rand -base64 48 for secrets)
dc="docker compose -f docker-compose.prod.yml --env-file .env.production"
$dc build
$dc run --rm migrate                                # apply migrations
$dc run --rm migrate pnpm seed                      # SEED_MODE=production: clinic, roles, admin, catalogs, website — no demo data
$dc up -d
```

Then sign in with `SEED_ADMIN_EMAIL` / `SEED_USER_PASSWORD`, **change the password**, add staff in Users and fill
in Settings → Clinic profile (letterhead, logo, prefixes).

Updates: the **Deploy** GitHub Action (`.github/workflows/deploy.yml`, manual for staging/production or on a `v*`
tag) builds and pushes the images to GHCR, copies the compose files to the server, runs `migrate` as its own step,
restarts the stack and checks `/api/v1/health`. Each GitHub Environment (staging, production) needs the secrets
`SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, `SSH_HOST`, `SSH_USER` and the variables `DOMAIN`, `DEPLOY_DIR`; give
production required reviewers. The web app can also run on Vercel (`apps/web`, root `apps/web`, env `API_URL`,
`SITE_URL`, `PUBLIC_MEDIA_BASE_URL`, `REVALIDATE_SECRET`) with the API stack on the VPS.

## Backups and restore

- The `backup` service dumps PostgreSQL every day at `BACKUP_HOUR` (Kabul time) with `pg_dump -Fc`, writes a
  SHA-256 checksum, copies both to `BACKUP_S3_BUCKET` (any S3-compatible bucket **on another provider**) and keeps
  `BACKUP_KEEP_DAYS` days locally. Set a lifecycle rule on the bucket for long-term retention.
- Every week (`RESTORE_TEST_WEEKDAY`) it restores the newest dump into a scratch database, compares row counts,
  checks the views, the append-only ledger trigger, the payment-immutability trigger, the double-booking constraint
  and the migration history, then drops the scratch database. Run it by hand any time:
  `docker compose -f docker-compose.prod.yml exec backup restore-test.sh` (PASS/FAIL, exit code).
- **Real restore** (after data loss): stop `api` and `web`, then
  `docker compose … exec backup sh -c 'pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" /backups/<file>.dump'`
  (or download the file from the bucket first), start the stack and check `/api/v1/health`.
- Uploaded files live in the `storage` volume (or your bucket) — back that up with the provider's replication or
  `aws s3 sync`. **Keep `FIELD_ENCRYPTION_KEY` and `NATIONAL_ID_HMAC_KEY` safe and separate from the backups:**
  without them encrypted fields cannot be read.

## Monitoring and error tracking

- `GET /api/v1/health` checks the database and Redis; point an uptime monitor (UptimeRobot, Better Stack, …) at
  `https://DOMAIN/api/v1/health` and `https://DOMAIN/fa`. Docker health checks restart unhealthy containers.
- Server errors (5xx) are logged as JSON and, when `ERROR_WEBHOOK_URL` is set, posted to that webhook
  (Slack/Discord/Better Stack style) with the error type, route pattern and request id only — never request data.
  The same error on the same route is reported at most once a minute.
- Report exports that fail are visible in Reports → Your exports with the reason.

## Accessibility and performance checks

```bash
A11Y_BASE_URL=http://localhost:3200 SEED_USER_PASSWORD=… pnpm a11y
```

Runs axe-core (WCAG 2.1 A/AA rules) on the public pages and every admin screen in fa/ps/en, light and dark,
and fails on any serious or critical issue. At the end of Phase 8 all 84 page views passed with no violations.
Patient search uses trigram indexes; dashboard and reports are computed with grouped SQL (each well under a second
on the seed data).

## Phase status

| Phase | Status |
| --- | --- |
| 1. Foundation (monorepo, Docker, schema + seed, auth, roles, clinic scoping, i18n/RTL, Solar Hijri) | Done — awaiting review |
| 2. Website migration (server-rendered site in fa/ps/en from the CMS tables, SEO, booking requests) | Done — awaiting review |
| 3. Admin glass design system (all admin screens) + website CMS panel | Done — awaiting review |
| 4. Patients (register, search, profile, contacts, allergies, private documents) + appointments (day/week/month calendar, drag-to-reschedule, status flow with check-in visits, website request inbox, working hours, time off, double-booking guard) | Done — awaiting review |
| 5. Medical records (visit workspace: vitals with °C/°F, clinical records with diagnoses/ICD-10 and treatments, prescriptions from the medicine catalog, English A4 print page, medical history tab, notes, audit of every view) | Done — awaiting review |
| 6. Billing (price list, invoices with discount, full/partial payments with allocation, credit, refunds, reversals, voids, expenses, ledger, patient balances, English A5 / 80 mm receipt with DUPLICATE on reprint) | Done — awaiting review |
| 7. Dashboard (cards and charts per permission, recent activity) + reports (summary, revenue, expenses, outstanding, patients, appointments, treatments; day / Solar Hijri month / custom range) with PDF and Excel exports as background jobs; server-side PDF for prescriptions and receipts | Done — awaiting review |
| 8. Hardening: users/roles and clinic settings screens, staff notifications, audit interceptor + audit log viewer, stricter rate limits, complete Swagger, backups with restore test, production Docker images + compose + Caddy, deploy workflow, error reporting, accessibility audit | Done — awaiting review |

**Reports and PDFs:** a report is one document (KPIs, tables, charts) built by the API in the user's language and
drawn the same way on screen, in Excel (ExcelJS, right-to-left sheets for fa/ps) and in PDF. PDFs are made by opening
the web app's own print page in headless Chrome (`puppeteer-core`) — signed in as the requesting user with a
short-lived token for that user's existing session — so the PDF, the screen and the paper print always match, with
the embedded Vazirmatn font. Exports are rows in `report_exports`; a worker in the API process claims them with
`FOR UPDATE SKIP LOCKED`, stores the file privately and the client polls; downloads are 5-minute signed links and are
logged. PDFs need Chrome/Chromium/Edge on the API host (`CHROME_PATH`, auto-detected) and the web app reachable at
`WEB_INTERNAL_URL`. Financial reports need `reports.financial`, clinical/operational ones `reports.operational`.

**Billing rules:** money is `Decimal(14,2)` in the database and a two-decimal string everywhere else (never a float).
Totals are calculated by the server. Every money operation (payment, allocation, refund, reversal, expense) runs in one
transaction that also writes `financial_transactions`; payments and ledger rows are never edited or deleted (database
triggers), so mistakes are fixed with a **reversal** (payment entered by mistake) or a **refund** (money given back),
each with a reason and the user. Money beyond what the invoices owe — or money freed by voiding an invoice — stays as
the patient's **credit**, which can be applied to another invoice or refunded. Operations on the same patient take an
advisory lock, so two desks cannot pay the same balance twice. Receipt and invoice numbers restart each Solar Hijri
year (`R1405…`, `INV1405…`). Reception can invoice and take payments; only the accountant and admin can reverse,
refund, void and record expenses.

**Medical records:** doctor-only by default (`medical.*` permissions; reception and accountant get 403 from the API).
Diagnosis text, clinical summaries, treatment notes, provisional diagnoses and notes are AES-256-GCM encrypted
at rest; `audit_logs` records every create/update/delete **and every view**, with field names only — never the
clinical text. Every prescription line must have a catalog medicine, a frequency and a route. The prescription
prints in English on A4 from `/{locale}/admin/print/prescription/{id}` (browser print or "Save as PDF");
each print is written to `activity_logs`. Server-side PDF download comes with the Phase 7 export jobs.

**Double booking:** every booking takes a per-doctor advisory lock and the database also has an
`EXCLUDE USING gist` constraint on (doctor, time range) for active appointments, so two receptionists
booking the same slot at once get exactly one success and one "already booked" error.

**Website CMS (`/{locale}/admin/website`):** editors with `cms.edit` change drafts only — page sections (text in
fa/ps/en side by side with missing-translation markers), SEO per page, services, FAQ, credentials, clinic information
(contact, address, opening hours, map, social links) and the media library (upload → WebP, resized, metadata removed,
crop, alt text per language). **Preview** opens the real website with the drafts (Next.js draft mode). **Publish**
(`cms.publish`) makes the whole draft live at once, stores it as a revision, clears the API cache and expires the web
cache via `POST /api/revalidate`; **Restore** puts any earlier revision back in one step. Public images are streamed by
`GET /api/v1/public/media/*` (versioned file names, cached for a year — put a CDN in front in production).

**Admin design:** every admin screen (login, sidebar, dashboard, lists, forms, dialogs, CMS, calendar, billing,
reports) uses a glass style — frosted translucent panels over a soft navy/indigo/lavender gradient — built from
`--glass-*` design tokens in `apps/web/src/app/globals.css`. The public website and printed documents are not glass.

SMS and WhatsApp messages are out of scope (only the notification data model exists).
