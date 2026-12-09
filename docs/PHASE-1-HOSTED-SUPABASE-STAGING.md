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

## December 9 Render redeployment handoff

The saved backend run `0ed49604-fdbb-47ad-b5db-d1b8d27e3f09` passed all nine checks, including real signup-token confirmation/replay rejection, recovery/password rotation, TOTP AAL2, private Storage access denials/signed downloads/pending deletion, attached-evidence immutability, and synthetic-account cleanup. It was run from modified source based on `403e731`, so it is backend evidence rather than certification of the next committed candidate. Its script is now part of the reviewed source. Actual email inbox delivery, deployed browser authorization/cookies, scheduling, and restoration remain excluded.

Fresh read-only checks on December 9 successfully loaded six service categories and all 37 State/FCT entries. `tl_search_marketplace_services` returned a valid empty result (zero published services), and `tl_get_system_health` returned HTTP 200 directly from the configured Supabase project. Requests to the Render health and provider routes timed out from the verification environment, including a retry with network permission. The latest hosted preflight passed 22/23 checks; its failure is staging HTTPS reachability. This does not establish the cause of the screenshot's deployed error.

The candidate validates the server URL and rejects a public key used as the elevated server key, refreshes the cached client if runtime URL/key configuration changes, records credential-safe RPC status/code diagnostics, and includes the hosting commit in uncached health responses. Node test concurrency is capped at two after the uncapped database suite exhausted host memory. No hosted schema or Render setting was changed.

Render redeployment settings:

- Repository: `https://github.com/jackbarisere8/TRUSTLINK`, branch `main`. This checkout has only the `origin` remote; no second TrustLink destination is configured.
- Build command: `npm ci && npm run build`; start command: `npm start`; Node: `24.16.0` (the committed `.nvmrc`). Use **Clear build cache & deploy** after correcting environment settings.
- `TRUSTLINK_STORAGE=supabase`; `NEXT_PUBLIC_SUPABASE_URL=https://bwcdhysjpiulrrgdnacc.supabase.co`; `NEXT_PUBLIC_APP_URL=https://trustlink-kzph.onrender.com`.
- Set `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to this project's public key and `SUPABASE_SERVICE_ROLE_KEY` to its server secret. Remove an obsolete legacy alias or ensure it agrees. Enter values only in Render's environment settings; never commit or paste secrets into reports.
- Render supplies `RENDER_GIT_COMMIT` automatically. After deployment, `/api/health` must identify the pushed commit and report `database: HEALTHY`.

Run `npm run deployment:check -- --commit=<full-pushed-sha>` after Render finishes. It checks health/provenance, the provider search page including streamed error boundaries, and login independently. Then rerun the hosted preflight and authorized full staging QA. `npm run supabase:catalog:check` now tests both catalog reads and the actual search RPC.

Phase 1 remains incomplete until deployed journeys and the remaining email/scheduling/restoration gates have fresh passing evidence. A valid empty provider result is expected until staging has a published provider service.
