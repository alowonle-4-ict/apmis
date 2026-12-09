# Database setup

APMIS uses PostgreSQL and Prisma. Set `DATABASE_URL` to a PostgreSQL connection string. For local development, use a disposable database named `apmis`.

Run `pnpm db:generate` after schema changes. Use `pnpm db:migrate` during development to create a reviewed migration. In preview and production, commit migrations and apply them with `pnpm db:deploy` during a release. Do not use `db push` or destructive schema resets against production.

Back up the database and test restores before production use. Configure connection pooling for serverless deployments. Institution ownership is represented explicitly; future domain queries must include tenant scope and should add database-level row security for sensitive modules.
