# APMIS

Academic Project Management and Intelligence System: a multi-institution platform for academic project workflows.

## Development status

- [x] Next.js App Router shell, responsive role-aware navigation and dashboards.
- [x] Installable PWA manifest and a conservative offline app shell.
- [x] NestJS REST API with health, bootstrap and rotating-cookie authentication endpoints.
- [x] Prisma/PostgreSQL tenant, user, role and refresh-session foundation.
- [x] Permission decorator/guard foundation and tenant-scoped current-user endpoint.
- [x] Vercel deployment split documented for web and API.
- [x] SaaS institution registry, activation/suspension, plans and subscriptions.
- [x] Tenant-scoped faculties, departments, programmes, sessions and settings.
- [x] Single-use institution administrator invitations and seat-limit enforcement.
- [x] Role-based member invitations, student and supervisor profiles.
- [x] Draft project registration, supervisor assignment and registration confirmation.
- [x] Versioned project documents (PDF/DOCX) with supervisor review on S3-compatible storage.
- [x] Duplicate-topic detection, institution guidelines and registration compliance gates.
- [x] Postgraduate fee items, invoices, Paystack payments verified server-side, and recorded bank transfers.
- [ ] Production database, domain, email and other provider credentials configured.

## Requirements

- Node.js 22+
- pnpm 11.25+
- PostgreSQL 15+

## Local setup

1. Copy `.env.example` to `.env` and set fresh secrets. Do not commit `.env`.
2. Start PostgreSQL with `docker compose up -d postgres` (the Compose password is for local development only).
3. Run `corepack enable`, then `pnpm install`.
4. Run `pnpm db:generate` and `pnpm db:migrate`.
5. Run `pnpm dev` (web at port 3000; API at port 4000).
6. Create the first institution administrator with `POST /api/v1/auth/bootstrap`, sending `X-Setup-Secret: $APMIS_BOOTSTRAP_SECRET`. Bootstrap is permitted only while the database has no users.

The first account receives both SaaS administrator and institution administrator roles. Example JSON body: `{ "institutionName": "Example University", "institutionSlug": "example-university", "fullName": "Initial Administrator", "email": "admin@example.edu", "password": "use-a-unique-password-at-least-12-chars" }`.

The bootstrap endpoint is an initial installation path, not an ongoing public registration flow. SaaS administrators register additional tenants from the Institutions page, activate their workspaces and issue administrator invitations. Until email delivery is configured, the single-use invitation link is returned for secure manual delivery. Institution administrators configure academic structure from Academic setup, invite students, supervisors and staff from People & access, and create the student and supervisor profiles projects are linked to. Students draft projects from Projects; coordinators assign one principal supervisor (plus optional co-supervisors) and confirm registration. Students upload proposals and chapters as numbered versions, and the project's supervisors approve or request changes on the latest version. Coordinators publish guidelines that students must acknowledge, and every registration records a similarity check against the institution's other projects; at or above the institution's threshold (default 40%, set in Academic setup) registration needs a recorded override reason. Institution administrators and postgraduate coordinators set fee items and issue invoices from Fees & payments; postgraduate students pay through Paystack, and an invoice changes only after the API re-verifies the transaction with Paystack (amount, currency and reference must match). Register `https://<api-host>/api/v1/payments/webhooks/paystack` as the Paystack webhook so payments settle even if the student closes the browser.

## Commands

- `pnpm dev` — run web and API.
- `pnpm build` — generate Prisma client and build API and web.
- `pnpm lint` — lint both applications.
- `pnpm typecheck` — type check both applications.
- `pnpm db:migrate` — create/apply a development migration.
- `pnpm db:deploy` — apply committed migrations in production.

## Security notes

Authentication cookies are HttpOnly, Secure in production, SameSite=Lax, and scoped to the configured domain. Access tokens are short lived. Refresh tokens are opaque, stored only as SHA-256 hashes, and rotated on use. Configure the web and API on the same site and set an exact `WEB_APP_ORIGIN`; the API does not allow wildcard credentialed CORS.

All institution-owned data carries an institution boundary. Academic department and programme relationships use composite foreign keys, and API role checks are scoped to the requested institution. The current-user API returns the signed-in user's institution memberships. Never treat the UI as an authorization boundary.

No student documents or API responses are cached by the service worker. Offline mode only provides the public shell and never confirms protected actions.

## Vercel

Create two Vercel projects from this monorepo:

- Web project root: `apps/web`; configure `NEXT_PUBLIC_API_URL` to the API URL.
- API project root: `apps/api`; use its `vercel.json`; configure `DATABASE_URL`, JWT secrets, `WEB_APP_ORIGIN` and bootstrap secret.

Set the same `COOKIE_DOMAIN` and use HTTPS in preview/production. Run `pnpm --filter @apmis/database db:deploy` as a controlled release step before promoting a build. Do not run migrations in application startup. PostgreSQL and uploaded files must use managed external services; Vercel local storage is ephemeral. Set `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY` and `OBJECT_STORAGE_REGION` for any S3-compatible bucket (AWS S3, Cloudflare R2, MinIO). Keep the bucket private: files are only served through the authenticated API. Without these variables, production refuses uploads rather than writing to disk. Uploads are limited to 4 MB to fit Vercel's request body limit.

See [Architecture](docs/ARCHITECTURE.md), [Deployment](docs/DEPLOYMENT.md), [Database setup](docs/DATABASE_SETUP.md), [PWA setup](docs/PWA_SETUP.md), [Security](docs/SECURITY.md), and [Development checklist](docs/DEVELOPMENT_CHECKLIST.md).
