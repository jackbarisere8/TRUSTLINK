# Phase 1: hosted Supabase staging activation

Status: **BLOCKED - hosted behavioral verification is incomplete**
Checked: December 9, 2026 (Africa/Lagos)

## Latest verified state

- The owner explicitly confirmed on December 9 that `trustlink-staging` (`bwcdhysjpiulrrgdnacc`) is isolated synthetic staging with no real customer data or production dependency, and authorized hosted QA despite Supabase's `production` label.
- `npx supabase db push --dry-run --remote` completed read-only and reported no pending migrations, seeds, or role changes.
- `npx supabase migration list --remote` reported all 33 local migration version IDs present remotely. The CLI marked `--linked` deprecated; use `--remote` for future checks.
- Migration history confirms version IDs only. No base migration is modified in this continuation; future schema repairs must use forward migrations rather than rewrite applied history.
- `.env.local` is ignored by Git. `TRUSTLINK_STORAGE`, the hosted Supabase URL, the server-only key, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are configured there. App configuration and preflight now prefer that variable and still accept the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` alias. `RESEND_API_KEY`, `TRUSTLINK_EMAIL_FROM`, and `CRON_SECRET` remain missing for the later email and scheduled-worker checks.
- The hosted preflight passes 25 of 26 checks. Its remote read-only checks pass: the public key is denied direct table/view/RPC access, the server key can access the expected tables/views/RPC, the request-bound deletion check is active, and the evidence bucket is private with the expected size and MIME limits. The deployed login, HSTS, and missing-cron-secret checks pass. The only failed check is the deployed `/api/health` endpoint, which returns 503 with `database: DOWN`; the same health RPC succeeds directly with the configured server credential.
- The real hosted run `4253e040-4fbb-40d1-bc16-c3dea9e53536` passed 7/16 checks, including rejected credentials, refresh rotation/logout revocation, authenticated-role denials, shared rate-limit concurrency, and all synthetic account cleanup. Deployed browser login/MFA failed with rate-limit messages; public transaction pages returned server errors. Storage and capability journeys therefore remain unverified. The initial rollback assertion also needed correction; use the subsequent focused run for that evidence.
- Report: `artifacts/phase-1-hosted/4253e040-4fbb-40d1-bc16-c3dea9e53536/report.json`. Synthetic provider/outsider accounts were deleted through the privacy workflow; the synthetic reviewer was suspended and stripped of administrator access. Synthetic immutable records remain pseudonymized.
- Corrected focused concurrency/rollback run `6496fcfd-11b4-492c-a1e9-c5a8f5d924a5` passed 4/4 checks, including cleanup. Simultaneous distinct acceptance/payment commands produced one commit each, and a forged completion event rolled back the attempted transition. Evidence: `artifacts/phase-1-hosted/6496fcfd-11b4-492c-a1e9-c5a8f5d924a5/report.json`.
- The configured server credential returns `HEALTHY` directly from `tl_get_system_health`; the deployed endpoint returns 503 and a booking-access error. Local health handling now returns a generic uncached error, with regression coverage. Render environment and deployed source must be inspected and corrected; a source patch alone does not prove this hosted failure fixed.

No migration or deployment was performed during this continuation. Hosted synthetic writes were authorized and executed. Render is not connected, no Render API credential is configured, and computer access is unavailable; the owner is connecting Render. Email/scheduler configuration and recovery evidence are still missing. Local candidate verification is recorded separately by `npm run release:check`.

## Remaining gates

1. Connect Render, inspect deployment provenance and server configuration against the confirmed staging project, and deploy the verified candidate. Never copy key values into reports or chat.
2. Rerun `npm run supabase:hosted:preflight` and the full hosted QA after health and public reads recover. Complete Auth/MFA, participant authorization, capability, Storage and browser privacy evidence.
3. Configure Resend/sender ownership and `CRON_SECRET`, then verify actual delivery and scheduled execution, hosting plan support, backup restoration and migration recovery.

Do not mark Phase 1 complete until the target is confirmed as staging and the required hosted evidence passes, including negative-access checks.
