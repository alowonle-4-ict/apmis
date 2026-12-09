# Deployment

## Vercel projects

Use two projects connected to this repository: `apps/web` and `apps/api`. Build from the monorepo with pnpm. The API exposes a Vercel Node.js function handler around an initialized Nest/Express application; it also runs as a normal Nest server.

Set the install command to `pnpm install --frozen-lockfile --trust-lockfile`. For the web project, use build command `pnpm --filter @apmis/database db:generate && pnpm --filter @apmis/web build`. For the API project, use `pnpm --filter @apmis/database db:generate && pnpm --filter @apmis/api build`. The API project root is `apps/api`; the web project root is `apps/web`.

Configure the variables from `.env.example` in each project. Set production secrets independently from preview and development. Use PostgreSQL with SSL and connection pooling appropriate for serverless workloads. Keep the browser origin exact in `WEB_APP_ORIGIN`; do not use `*` with credentials.

Keep the web and API hostnames under the same site so browsers can send the `SameSite=Lax` cookies. Leave `COOKIE_DOMAIN` unset for host-only cookies unless a shared parent domain is required. Deploy in this order: provision database, apply `db:deploy`, deploy API, set `NEXT_PUBLIC_API_URL`, deploy web. Use a separate preview database. Never run migrations automatically on boot and never put gateway or AI secret keys in `NEXT_PUBLIC_*` variables.

The current Nest throttler uses in-process counters. Vercel function instances do not share them, so replace its storage with a managed shared rate-limit store before production.

## Moving off Vercel

Run `apps/api` as a normal Node process behind a reverse proxy; the core Nest application and Prisma data layer are not tied to the Vercel adapter. Move the web app to any Node-compatible Next.js host and repoint the API origin. Migrate managed object storage and job providers using their provider interfaces as those modules are introduced.
