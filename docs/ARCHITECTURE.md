# Architecture

APMIS starts as a modular monorepo, with a Next.js web application, NestJS REST API and shared Prisma package. Business rules belong on the API side; the UI is not an authorization boundary.

```text
apps/web       Next.js App Router, PWA shell
apps/api       NestJS REST API; standalone and Vercel function entry points
packages/database   Prisma schema, client and migrations
```

The PostgreSQL schema uses institution-owned records and composite foreign keys where tenant scope matters. Departments must reference a faculty in the same institution; programmes must reference a department in the same institution. Users may hold multiple roles scoped to an institution. Tenant routes check the requested institution against the user's role assignments before applying permission checks.

SaaS administration supports institution registration, activation/suspension, subscription plans and subscription assignment. Institution administrators receive expiring, single-use invitations; token hashes are stored, and invited administrators set their own passwords. While outbound email is not configured, the SaaS administrator must deliver the generated link through a secure channel. User-seat limits are enforced during invitation and role assignment.

Institution administrators manage faculties, departments, programmes, academic sessions, timezone, academic year start month and cross-institution comparison settings. Composite foreign keys keep the academic hierarchy inside its institution. The database also enforces one current academic session per institution with a partial unique index.

The web and API are separate Vercel projects because their runtimes and scaling needs differ. The API exposes a Vercel Node.js function handler around NestJS/Express and can also run as a normal Nest server on a VPS or container. External PostgreSQL, object storage and job processing prevent reliance on ephemeral function filesystems.

## Phase 2 boundaries

Phase 2 completes tenant provisioning and institutional configuration, but the product still does not include project, workflow, payment, AI or document entities. Subscription billing and metering for project and storage limits are not connected to a payment provider. Apply the committed migrations to PostgreSQL and exercise database-backed onboarding before production use. API queries must continue to scope records by the authenticated institution.
