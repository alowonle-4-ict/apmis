# Security foundation

- Passwords use bcrypt hashes; plaintext passwords are never persisted.
- Access JWTs are short lived and held in HttpOnly cookies. Refresh tokens are random, hashed in PostgreSQL, single-use and rotated.
- The initial bootstrap requires a separate secret and succeeds only before any user exists.
- CORS allows one configured origin with credentials; production cookies are Secure and SameSite=Lax.
- Requests with an `Origin` header are rejected unless it exactly matches `WEB_APP_ORIGIN`.
- API DTOs reject unknown fields and validate input. Permission guards enforce declared permission requirements server-side.
- Similarity results show other projects' reference, title, programme and session, but never student identities. Comparison is limited to the same institution.
- Payments: card details never touch APMIS (Paystack hosted checkout). Invoices change only after server-side verification; webhooks require a valid HMAC-SHA512 signature over the raw body; amounts are integers in minor units; live keys are refused outside production. Bank transfers are recorded by named staff with a confirmation note.
- The service worker does not cache authenticated or financial data.
- Uploaded documents are type-checked by content, stored under random keys in a private bucket, checksummed, and downloaded only through permission-checked API calls as attachments with `nosniff` and `no-store`. Malware scanning is not yet in place and should be added before accepting files from the public.
- Secrets belong in server environment configuration, never source control or browser variables.
- Behind the web app's same-origin proxy, the API rate-limits by the browser IP forwarded in `x-apmis-client-ip`, honoured only with the shared `API_PROXY_SECRET`.
- The initial request throttler is process-local; it is a development guard only and must use shared storage in production.

Before production: use a secret manager, HTTPS, MFA for privileged roles, rate limits on auth routes, a CSRF review if cross-site cookie use is introduced, log redaction, database backups, dependency scanning and an independent security review. This foundation is not a substitute for those deployment controls.
