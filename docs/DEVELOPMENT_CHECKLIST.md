# Development checklist

## Repository inspection

- [x] Confirmed repository has no commits or application files.
- [x] Selected the requested modular monorepo and separate web/API Vercel projects.
- [x] Recorded that no existing features or dependencies need preservation.

## Phase 1 — Foundation and PWA

- [x] Add pnpm workspace and Next.js web app.
- [x] Add NestJS REST API and Vercel function adapter.
- [x] Add PostgreSQL Prisma schema and initial migration setup.
- [x] Add bootstrap, login, refresh rotation, logout and role/permission foundation.
- [x] Add role-aware SaaS and institution dashboard shells.
- [x] Add manifest, install icon, offline shell and update messaging.
- [x] Add environment template and setup/deployment/security docs.
- [x] Install dependencies, generate Prisma client, and verify API/web builds, lint and type checks.
- [x] Run API permission unit tests and smoke-check API health and Swagger endpoints.
- [ ] Configure external PostgreSQL and exercise migration and database-backed auth flows.

## Phase 2 — SaaS and institutional management

- [x] Add institution lifecycle states and tenant-scoped organization models.
- [x] Add subscription plans, subscriptions, starter plan and seat-limit checks.
- [x] Add SaaS institution registry, plan management, activation and suspension APIs.
- [x] Add institution administrator invitations with hashed tokens and one-time acceptance.
- [x] Add tenant-safe faculties, departments, programmes and academic sessions.
- [x] Add tenant academic settings and a current-session database constraint.
- [x] Add SaaS and institution configuration screens.
- [x] Verify Prisma schema, API/web type checks, lint and permission unit tests.
- [ ] Apply migrations and exercise invitation/subscription flows against PostgreSQL.
- [ ] Configure email delivery so invitation URLs can be sent automatically.

## Phase 3 — People, students, supervisors and projects

- [x] Add role on institution invitations so any institution role can be invited.
- [x] Add tenant-scoped student and supervisor profiles linked to programmes and sessions.
- [x] Add projects with plan project limits, DRAFT/REGISTERED/ON_HOLD states and unique references.
- [x] Add supervisor assignments with a database-enforced single active principal supervisor.
- [x] Add people, student, supervisor and project APIs with row-level visibility for students and supervisors.
- [x] Add People & access and Projects screens and wire them into navigation.
- [x] Verify API/web type checks, lint, builds, permission unit tests and API route registration.
- [ ] Apply the Phase 3 migration and exercise project flows against PostgreSQL.

## Phase 4 — Project documents and versioning

- [x] Add project documents and numbered, immutable versions with SHA-256 checksums.
- [x] Add S3-compatible storage (SigV4, no SDK) and a development-only local disk driver.
- [x] Validate uploads by file content (PDF/DOCX only, 4 MB limit) and sanitise file names.
- [x] Add supervisor/staff review of the latest version, with no self-review.
- [x] Serve downloads only through the authenticated API with integrity checks and no caching.
- [x] Add the documents panel to the project workspace.
- [x] Verify signer against the AWS reference signature, file validation and permission tests, lint and builds.
- [ ] Apply the Phase 4 migration and exercise uploads against PostgreSQL and a real bucket.

## Phase 5 — Duplicate detection, guidelines and compliance

- [x] Add a dependency-free similarity engine (TF-IDF cosine over stemmed terms and bigrams, plus title similarity) with calibration tests.
- [x] Add a per-institution similarity threshold (20–95%, default 40%).
- [x] Add draft "check for similar projects" previews and recorded checks with history.
- [x] Block registration at or above the threshold unless an override reason is recorded.
- [x] Add institution guidelines (required/advisory, per qualification, retire/reinstate) and student acknowledgements.
- [x] Block registration until all required applicable guidelines are acknowledged.
- [x] Add the Guidelines page and the project compliance panel.
- [x] Verify similarity, permission and storage tests, lint, type checks, builds and route registration.
- [ ] Apply the Phase 5 migration and exercise registration gates against PostgreSQL.
- [ ] Tune the threshold on real institutional data; consider cross-institution comparison once data-sharing agreements exist.

## Phase 6 — Postgraduate fees, invoices and verified payments

- [x] Add fee items, invoices, invoice lines and payments with integer minor-unit amounts and database checks (paid never exceeds total).
- [x] Restrict invoices to postgraduate students; fee items can target PGD, MSc or PhD.
- [x] Add a dependency-free Paystack client (initialise, verify) that refuses live keys outside production.
- [x] Mark payments successful only after server-side verification with matching reference, amount and currency.
- [x] Add an HMAC-SHA512 signed, idempotent, retry-safe Paystack webhook using the raw request body.
- [x] Flag overpayments and payments on cancelled invoices for refund review instead of absorbing them.
- [x] Add recorded bank-transfer payments with staff attribution and confirmation notes.
- [x] Add the Fees & payments page (staff and student views) and the payment return page.
- [x] Verify payment-rule and permission tests, webhook signature handling against the running API, lint, type checks and builds.
- [ ] Apply the Phase 6 migration and run an end-to-end Paystack test-mode payment.
- [ ] Add Flutterwave, receipts (PDF) and refund workflow.

## Later phases

- [ ] Assessments, notifications, reports and production hardening.
