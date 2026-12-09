# Architecture

APMIS starts as a modular monorepo, with a Next.js web application, NestJS REST API and shared Prisma package. Business rules belong on the API side; the UI is not an authorization boundary.

```text
apps/web       Next.js App Router, PWA shell
apps/api       NestJS REST API; standalone and Vercel function entry points
packages/database   Prisma schema, client and migrations
```

The PostgreSQL schema uses institution-owned records and composite uniqueness where tenant scope matters. Users may hold multiple roles scoped to an institution. The initial auth module provides bootstrap, login, refresh rotation, logout and a protected `me` endpoint. Permission checks are server-side and default to deny when permissions are declared.

The web and API are separate Vercel projects because their runtimes and scaling needs differ. The API exposes a Vercel Node.js function handler around NestJS/Express and can also run as a normal Nest server on a VPS or container. External PostgreSQL, object storage and job processing prevent reliance on ephemeral function filesystems.

## Phase 1 boundaries

This phase is a runnable security and deployment foundation, not the complete academic product. It does not yet include project, workflow, payment, AI or document entities. Database tenant row-level policies and end-to-end tests will be added with the domain modules; API queries must continue to scope records by the authenticated institution.
