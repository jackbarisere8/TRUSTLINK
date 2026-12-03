# Phase 25: Operations, Privacy, and Trust Boundaries

Implemented November 16, 2026. This phase closes the abuse, administrator-access, delivery, privacy, sourced-opportunity, and Skill Passport gaps identified in the trust audit. It is a **local implementation and test record**, not hosted staging evidence. Hosted Supabase activation remains pending in `docs/PHASE-22-HOSTED-SUPABASE.md`.

Update 3 December 2026: the deletion database/Auth path has now passed hosted staging QA after two forward migrations. The remaining hosted browser/MFA boundary and exact evidence are in `docs/PHASE-2-DELETION-VERIFICATION.md`. The November verification and limitations below are historical.

## 1. Shared abuse limits

`supabase/migrations/20261116000000_shared_rate_limits.sql` adds `rate_limit_buckets` and two service-role-only functions:

- `tl_consume_rate_limit(p_key, p_limit, p_window_ms)` performs an atomic consume and returns `allowed`, `remaining`, and `retryAfterSeconds`.
- `tl_purge_rate_limit_buckets(p_older_than_hours)` removes expired buckets; the operations worker calls it with 24 hours.

`lib/security/rate-limit.ts` hashes the scope and identifier with SHA-256 before storage, so raw IP addresses, emails, and account IDs are not written to the bucket table. In Supabase mode the application uses only the shared RPC. If the RPC is missing, errors, or returns an invalid shape, the request **fails closed** with a retry delay; it never silently falls back to per-instance memory. The in-memory limiter remains only for local storage and tests.

Policies cover login, signup, recovery, password update, MFA verification, capabilities, transactions, evidence, reports, search, booking creation/mutation, privacy export, and privacy deletion. Forwarded IP headers are ignored unless Vercel supplies them or `TRUSTLINK_TRUSTED_IP_HEADER` names a header stripped and rewritten by a trusted proxy; see `lib/security/request.ts`.

## 2. Administrator MFA

`lib/auth/mfa.ts` defines the only accepted administrator state: at least one verified TOTP factor **and** an AAL2 session. `requireAdmin()` redirects to `/mfa?reason=enroll|verify&returnTo=%2Fadmin` when either condition is missing. `/mfa` supports enrollment, verification, and disabling a factor; disabling requires AAL2 first. MFA actions share the same rate-limit store.

Operational boundary: if an administrator loses the authenticator, recovery is performed by a trusted Supabase operator removing the factor through Auth administration. The application has no email-based MFA bypass and no break-glass account. This is intentional; document the operator procedure before launch.

## 3. Transactional email and scheduled operations

Delivery is implemented without an SDK:

- `lib/notifications/resend-sender.ts` posts to `https://api.resend.com/emails`, requires a 2xx response, and throws on rejection.
- `lib/notifications/delivery-worker.ts` supplies `Idempotency-Key: trustlink-delivery-<delivery id>` for every attempt.
- `GET /api/operations/cron` requires `Authorization: Bearer <CRON_SECRET>` using a timing-safe comparison. A missing secret fails closed.
- `vercel.json` schedules the route every ten minutes. Confirm the hosting plan permits that frequency; if it does not, call the route from an equivalent scheduler that supplies the same bearer secret.
- The route runs booking expiry, claims up to 25 pending email deliveries, and purges expired rate-limit buckets.

Required staging/production variables are `RESEND_API_KEY`, `TRUSTLINK_EMAIL_FROM`, and `CRON_SECRET`. When email variables are absent, the route reports `not_configured` and does not claim a message was sent. No Resend account, verified sending domain, Vercel Cron run, or hosted delivery has been observed in this workspace.

`TRUSTLINK_EMAIL_FROM` must be an address on a domain verified by Resend. Resend's terms, retention, and delivery limits apply to message content and recipient addresses.

## 4. Privacy export and deletion

The implemented workflow is documented in `docs/DATA-RETENTION-EXPORT-DELETION.md`. In summary:

- `POST /api/account/export` returns a synchronous JSON archive to the signed-in account after a same-origin check and a limit of three exports per 24 hours. The archive includes the account profile, provider details, bookings, participant records, transaction rows, evidence metadata, reviews, notifications, and delivery records; it excludes capability hashes, auth credentials, and evidence bytes.
- `POST /api/account/deletion` records a `DELETION` request after the person types `DELETE`; it does not delete anything immediately.
- Administrators review at `/admin/privacy`. Approval, claim, completion, and failure are atomic RPCs that write `admin_audit_logs` target type `PRIVACY`.
- Accounts with no transaction records are fully removed. Accounts with transaction records are pseudonymized: the counterparty keeps the contract record, while display identity, provider listing, client contact details, open bookings, and customer booking free text are removed or redacted. The Auth account is banned rather than deleted; an access token already issued may remain valid until its normal short expiry.
- `privacy_requests.user_id` becomes `NULL` when the auth user is deleted, so completed requests and their audit trail survive.

Payment rows remain participant reports. Neither export nor deletion converts a report into proof of transfer, escrow, or protected funds.

## 5. Sourced opportunities

`lib/opportunities/sources.ts` lists five external portals checked on **16 November 2026**: LEEP Jobs, NiYA Jobs, ITF SIWES, FME TVET, and Jobberman. Each entry records the operator, coverage, access model, and whether TrustLink treats it as official. `/opportunities` presents these as routers to external portals, not as TrustLink-owned vacancies.

The existing opportunity examples remain synthetic. Every synthetic record carries `isSynthetic: true`, the UI labels the collection **Example only**, and the explanatory copy says TrustLink does not verify, endorse, or guarantee any external listing. Source URLs are checked at build time by a test, but no automated availability monitor exists. Recheck each URL and operator before editing the checked date.

## 6. Skill Passport

`/p/[username]/passport` is a read-only synthesis built by `lib/passport/index.ts`:

- Skills are derived from services attached to completed transactions and are labelled `COMPLETED_TRANSACTION_SERVICE` / `NOT_INDEPENDENTLY_VERIFIED`.
- Recorded evidence shows completed-transaction count, review count, average rating when reviews exist, on-time records, repeat clients, and up to eight completed records.
- The page explicitly lists what is not recorded: identity documents, academic or professional credentials, courses, external references, and work-quality assessment.
- The page is `noindex` and links back to the public profile. It does not create a new credential, certificate, score, or verification claim.

## 7. Truthful disclosure tests

`lib/trust/disclosures.ts` is the canonical copy for payment status, synthetic opportunity examples, privacy, and the Skill Passport. `tests/trust-claims.test.ts` fails the suite if customer-facing surfaces reintroduce unsupported escrow/protected-funds claims, unlabeled synthetic examples, broken `/services` links, or a misleading example-profile metadata claim.

## 8. Verification and remaining boundaries

Local checks for this phase are:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Verified November 16, 2026 in this workspace: typecheck passed with no generated-type drift, lint passed with zero errors and zero warnings, all 149 tests passed, and the Next.js production build completed. `tests/privacy.test.ts`, `tests/passport.test.ts`, and `tests/trust-claims.test.ts` cover the new boundaries. `docs/PHASE-14-STAGING-QA-LAUNCH-READINESS.md` records the overall local status.

Still unverified or unimplemented:

- No hosted Supabase migration, RLS, Auth, Storage, MFA, or rate-limit run.
- No Resend account, verified sender domain, delivery, or Vercel Cron execution.
- No automated retention purge after the six-year target or 90-day booking target.
- No browser or workflow run was repeated for this documentation-only closeout; the component lint cleanup was covered by typecheck, the full source test suite, and the production build.
- No malware scan for uploaded evidence.
- No independent legal review of the retention periods or privacy notice.
- No external availability monitor for the opportunity source URLs.
- No independent identity, certificate, license, or work-quality verification behind the Skill Passport.
