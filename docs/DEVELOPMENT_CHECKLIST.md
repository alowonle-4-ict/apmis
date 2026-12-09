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

## Later phases

- [ ] Project/supervisor workflows and document versioning.
- [ ] Duplicate detection, guidelines and compliance.
- [ ] Postgraduate fees, invoices and verified payments.
- [ ] Assessments, notifications, reports and production hardening.
