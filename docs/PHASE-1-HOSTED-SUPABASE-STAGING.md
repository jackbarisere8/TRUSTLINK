# Phase 1: hosted Supabase staging activation

Status: **BLOCKED - hosted behavioral verification has not started**
Checked: December 2, 2026 (Africa/Lagos)

## Latest verified state

- The local Supabase CLI is linked to project `trustlink-staging`. Supabase reports its environment as `production`; the project must be confirmed as an isolated staging target before any hosted write or synthetic-user test.
- `npx supabase db push --dry-run --remote` completed read-only and reported no pending migrations, seeds, or role changes.
- `npx supabase migration list --linked` reported all 30 local migration version IDs present remotely. The CLI marked `--linked` deprecated; use `--remote` for future checks.
- Migration history confirms version IDs only. The working tree changes `20260917000000_v0_core.sql`, an already-versioned migration, so the history output does not establish that the remote schema reflects its current file contents. Review the change and use a forward migration if a schema correction is needed; do not edit or reapply an already-applied migration as a substitute.
- `.env.local` is ignored by Git. `TRUSTLINK_STORAGE`, the hosted Supabase URL, the server-only key, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are configured there. App configuration and preflight now prefer that variable and still accept the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` alias. `RESEND_API_KEY`, `TRUSTLINK_EMAIL_FROM`, and `CRON_SECRET` remain missing for the later email and scheduled-worker checks.
- The hosted preflight passes 17 of 18 checks. Its nine remote read-only checks pass: the public key is denied direct table/view/RPC access, the server key can access the expected tables/views/RPC, and the evidence bucket is private with the expected size and MIME limits. The only failed check is that `NEXT_PUBLIC_APP_URL` is localhost HTTP rather than the staging HTTPS origin.
- `npm run db:types:check`, `npm run typecheck`, `npm run lint`, `npm test` (149 tests), and `npm run build` pass after the key-name compatibility change.

No migration was applied during this continuation. The preflight only checked database grants and bucket metadata; hosted Auth, MFA, participant isolation, privacy workflow, rollback, concurrency, email, and scheduled-worker behavior remain untested.

## Remaining gates

1. Confirm that `trustlink-staging` is the dedicated, isolated staging project and contains no real customer data, despite Supabase's `production` environment label. Do not use it for hosted test writes until confirmed.
2. Provide the deployed staging application's HTTPS origin and set `NEXT_PUBLIC_APP_URL` to it. The project's publishable key is already configured locally; keep all keys and passwords out of chat and documentation.
3. Review the modified base migration against the remote schema. If the SQL change is required and the migration is already applied, make a reviewed forward migration rather than changing migration history.
4. With the staging HTTPS origin configured, rerun `npm run supabase:hosted:preflight`. Then complete the Auth, MFA, participant authorization, storage lifecycle, privacy, rollback, and concurrency evidence matrix in `docs/PHASE-22-HOSTED-SUPABASE.md` using synthetic staging accounts and records.
5. Configure Resend and `CRON_SECRET` before verifying delivery and scheduled-worker behavior. Confirm the hosting plan supports the configured ten-minute cron schedule.

Do not mark Phase 1 complete until the target is confirmed as staging and the required hosted evidence passes, including negative-access checks.
