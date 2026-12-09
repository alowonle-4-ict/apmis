# Security foundation

- Passwords use bcrypt hashes; plaintext passwords are never persisted.
- Access JWTs are short lived and held in HttpOnly cookies. Refresh tokens are random, hashed in PostgreSQL, single-use and rotated.
- The initial bootstrap requires a separate secret and succeeds only before any user exists.
- CORS allows one configured origin with credentials; production cookies are Secure and SameSite=Lax.
- Requests with an `Origin` header are rejected unless it exactly matches `WEB_APP_ORIGIN`.
- API DTOs reject unknown fields and validate input. Permission guards enforce declared permission requirements server-side.
- The service worker does not cache authenticated or financial data.
- Secrets belong in server environment configuration, never source control or browser variables.
- The initial request throttler is process-local; it is a development guard only and must use shared storage in production.

Before production: use a secret manager, HTTPS, MFA for privileged roles, rate limits on auth routes, a CSRF review if cross-site cookie use is introduced, log redaction, database backups, dependency scanning and an independent security review. This foundation is not a substitute for those deployment controls.
