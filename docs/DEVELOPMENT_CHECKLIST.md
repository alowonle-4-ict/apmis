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

## Later phases

- [ ] Institution provisioning, tenant policies and subscription management.
- [ ] Project/supervisor workflows and document versioning.
- [ ] Duplicate detection, guidelines and compliance.
- [ ] Postgraduate fees, invoices and verified payments.
- [ ] Assessments, notifications, reports and production hardening.
