# Phase 22: hosted Supabase activation

**Current continuation - 9 December 2026:** the owner confirmed the linked project is isolated synthetic staging and authorized hosted QA. The migration dry run reports no pending changes. Preflight remains 25/26: direct database health is healthy, but the deployed health route returns 503. Real hosted QA passed 7/16 checks; deployed login/public-record failures block the browser journeys, while Auth refresh/logout, database-role denials, shared rate limits and synthetic cleanup passed. The corrected focused concurrency/rollback rerun passed 4/4 checks. Render connection, deployment correction, email/scheduler configuration and recovery evidence remain outstanding. See [the current Phase 1 record](PHASE-1-HOSTED-SUPABASE-STAGING.md). Historical no-write/no-configuration statements below describe their dated runs only.

**Current update — 8 December 2026:** the linked `trustlink-staging` project reports all 33 local migrations, including the forward RPC-grant fence. Real hosted PostgREST/Auth deletion QA passes; see [Phase 2 deletion verification](PHASE-2-DELETION-VERIFICATION.md). The credential-safe preflight passes 25/26 checks: Supabase configuration, migration manifest, browser-role denials, server-role reads, deletion-RPC availability, private Storage settings, HTTPS login, HSTS, and cron authentication all pass. The deployed `/api/health` route currently returns 503 with `database: DOWN`, while the same `tl_get_system_health` RPC succeeds directly with the configured server credential; this requires deployment-side investigation and redeployment before the health check can pass. A deployed HTTPS browser/MFA journey and the remaining hosted evidence matrix remain unverified. The older entries below are historical and do not describe the current credential or deletion-verification state.

Requested on September 27, 2026. **Hosted activation is pending and Phase 22 is not complete.** The workspace currently has no configured Supabase URL, publishable key or server secret, no Supabase CLI, and no `supabase/config.toml`. No remote project was created, linked, migrated, seeded or tested.

Continued October 9, 2026: updated the read-only preflight and this runbook from the stale seventeen-migration manifest to the then-current twenty-two-migration manifest in `docs/supabase-setup.md` and `scripts/generate-database-types.mts`.

Continued November 16, 2026: aligned the manifest, preflight, and evidence matrix with the then-current **thirty-migration** sequence, TOTP/AAL2 administrator access, shared rate limits, privacy request workflow, and Resend-backed operations worker. No hosted project was configured or changed; all hosted evidence rows below remain pending.

Continued December 2, 2026: Phase 1 prerequisites were rechecked after the user requested continuation. `.env.local` still selects local storage; the Supabase URL, publishable key, and server secret are absent. `NEXT_PUBLIC_APP_URL` is configured for local use, while `CRON_SECRET`, `RESEND_API_KEY`, and `TRUSTLINK_EMAIL_FROM` are absent. The file is ignored by Git. The Supabase CLI and `supabase/config.toml` are also absent. The last read-only preflight passed only the local migration-manifest and app-URL-presence checks (2/10); it could not run hosted endpoint checks. No project was provisioned or linked, no migration was applied remotely, and no Auth, Storage, deployment, or hosted workflow was changed. Phase 1 remains stopped at the required founder-supplied staging project and credentials gate.

Later December 2, 2026: the user installed the CLI as a development dependency and initialized local Supabase configuration. The current workspace now has `supabase/config.jsonc`, a valid hosted HTTPS Supabase URL, and a non-empty server secret in the ignored `.env.local`. The publishable-key variable is still empty, `NEXT_PUBLIC_APP_URL` is still local HTTP, and `supabase/.temp/project-ref` is absent, so the CLI is not linked to the hosted project and the hosted preflight/dry run cannot proceed. No key values were read into output or recorded here. Next: add the publishable key locally, link this repository to the staging project, then run and review the remote dry run. Set `NEXT_PUBLIC_APP_URL` to the staging HTTPS app origin before running the hosted preflight and Auth callback tests.

Later December 2, 2026: repository state progressed after the user added a CLI link to Supabase project `trustlink-staging` (`bwcdhysjpiulrrgdnacc`). With telemetry disabled for the invocation, `npx supabase db push --dry-run --remote` succeeded and listed exactly the 30 reviewed migrations; no seed files or role changes were listed. The actual `db push --remote` was attempted without `--yes`; the Supabase CLI returned `HostedMutationConsentRequiredError`, explicitly said nothing was changed, and required user approval before rerunning with `--yes`. Its target label is `trustlink-staging … · production`. Do not apply until the user confirms that this is the dedicated, disposable staging project and authorizes applying the 30 listed migrations despite that environment label. The publishable key and staging HTTPS application URL also remain to be configured before the hosted app preflight/auth tests.

Latest December 2, 2026: read-only checks against the linked `trustlink-staging` project show Supabase's environment label as `production`. The migration dry run reports no pending migrations, and the remote history contains all 30 local migration version IDs. No database writes were attempted. Migration history does not verify SQL file contents; the working tree changes the already-versioned `20260917000000_v0_core.sql`, so review that difference and use a forward migration if needed. Local generated-type check, typecheck, lint, all 149 unit tests, and production build pass. Hosted preflight is 6/10 because the publishable key is missing and `NEXT_PUBLIC_APP_URL` is still localhost HTTP; no hosted endpoint or workflow checks ran. Phase 1 remains blocked pending confirmation that the linked project is isolated staging, a deployed staging HTTPS origin, and the local publishable key. Resend and cron configuration remain outstanding for operations checks.

Latest December 2, 2026: the user pointed out that the publishable key is already saved in `.env.local` as `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The application and preflight previously recognized only the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`; both now accept the preferred name and preserve the legacy alias. The preflight passes 8/10 checks. Only the staging HTTPS app origin is still blocking its hosted read-only endpoint checks. Typecheck, lint, all 149 unit tests, and production build pass after the compatibility update. No hosted workflow checks or database writes were performed.

Latest December 2, 2026: the preflight now checks Supabase grants and Storage metadata independently of the app URL and calls `tl_read_job` with its actual `p_id`/`p_public` parameters. Its nine remote read-only checks pass: public table, view, and RPC access is denied; server access to the expected tables, views, and RPC succeeds; and the evidence bucket is private with the expected size and MIME allowlist. The overall preflight passes 17/18; only the staging HTTPS app-origin check fails because `NEXT_PUBLIC_APP_URL` remains localhost. No hosted Auth or user-workflow checks and no database writes were performed.

This phase can become active only after the founder creates a separate staging project and configures its values outside source control. Do not paste a project secret, database password or CLI access token into chat, documentation, source code or a shell command that will be recorded.

## Repository readiness

The repository contains thirty-three ordered migrations and a credential-safe, read-only hosted preflight:

```powershell
npm run supabase:hosted:preflight
```

The script loads `.env.local` through Node's environment-file support. It prints only named pass/fail results. It never prints credential values and performs no remote writes. Once configured, it verifies:

- the hosted HTTPS application and Supabase configuration;
- the exact reviewed thirty-three-migration local manifest;
- denial of direct application-table, service-view and private-RPC access with the public key;
- successful table, service-view and private-reader access with the server key;
- a private `transaction-evidence` bucket with its 10 MiB limit and reviewed MIME allowlist.

For a new project, put Supabase's current **publishable key** in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` alias remains accepted. Put the current **secret key** in `SUPABASE_SERVICE_ROLE_KEY`. The latter bypasses RLS and remains server-only. Supabase's current key guidance is documented at <https://supabase.com/docs/guides/getting-started/api-keys>.

## Activation sequence

1. Create a dedicated staging project in the founder's Supabase organization. Store the database password in the team's password manager. Do not reuse a production project or personal customer data.
2. Install the official Supabase CLI, then run `supabase init`, `supabase login`, and `supabase link --project-ref <staging-project-ref>`. The project reference is non-secret; the CLI access token and database password are secrets. Follow <https://supabase.com/docs/guides/local-development/cli-workflows>.
3. Configure `.env.local` and the staging host with `TRUSTLINK_STORAGE=supabase`, the project URL, publishable key, secret key and the staging HTTPS `NEXT_PUBLIC_APP_URL`. Add `RESEND_API_KEY`, `TRUSTLINK_EMAIL_FROM`, and a long random `CRON_SECRET` when staging email delivery and the scheduled worker are in scope. Confirm `.env.local` remains ignored by Git.
4. In Supabase Auth, enable email confirmation, set the Site URL to the staging HTTPS origin, allow only required redirect origins, and set the confirmation link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`. See <https://supabase.com/docs/guides/auth/auth-email-templates> and <https://supabase.com/docs/guides/auth/redirect-urls>. Keep TOTP enabled and confirm that an administrator without a verified factor or an AAL2 session is redirected to `/mfa` rather than reaching `/admin`.
5. Preview the database change with `supabase db push --dry-run`. It must show only the thirty-three reviewed migrations in `docs/supabase-setup.md`. Resolve historical-data preflight failures from backed-up source data; do not weaken a migration.
6. Apply with `supabase db push`, then run `supabase migration list`. Never use `supabase db reset --linked` against a project containing data.
7. Run `npm run db:types`, `npm run db:types:check`, and `npm run supabase:hosted:preflight`. Review and commit any legitimate generated-type change before application deployment.
8. Create controlled staging users through the real signup and email-confirmation flow. Use obviously synthetic names and transactions. Assign an administrator only through trusted Auth `app_metadata` tooling.
9. Deploy the application with the same staging configuration and complete the evidence matrix below.

The migrations create the private bucket and restrictive Storage policy. A private bucket requires authenticated access or a time-limited signed URL; it must never be changed to public. Supabase's current Storage model is documented at <https://supabase.com/docs/guides/storage/buckets/fundamentals>.

## Required hosted evidence

| Area | Required staging proof | Status |
|---|---|---|
| Project and migrations | Dry run reviewed; all thirty-three migrations applied and listed | Pending |
| Generated contract | Database types regenerated; drift check passes | Pending |
| Auth | Signup, confirmation, rejected credentials, login, refresh/rotation and logout work over HTTPS | Pending |
| Administrator MFA | Admin without a verified TOTP factor is redirected to `/mfa`; AAL2 is required before `/admin` renders; enrollment and verification work over HTTPS | Pending |
| Shared rate limits | `tl_consume_rate_limit` is the only production limiter, shared across instances; unauthenticated and authenticated roles cannot execute it; database failure fails closed | Pending |
| Provider isolation | Provider A cannot read or mutate Provider B's private transaction through any reachable route | Pending |
| Client isolation | A missing, altered, expired, revoked or wrong-job capability cannot access private transaction data or evidence | Pending |
| Public projection | Anonymous users receive only the allowlisted public agreement and event fields | Pending |
| RLS and grants | `anon` and `authenticated` cannot access application tables/views/RPCs; server access matches the reviewed grant matrix | Pending |
| Storage | Bucket remains private; upload limits, signatures, purpose binding, signed downloads and attached-evidence immutability hold | Pending |
| Privacy workflow | Export returns only the account's records; deletion request requires admin review; review/claim/finish and audit rows are atomic; completed request survives auth-user deletion; service-role-only RPCs deny browser roles | Pending |
| Operations worker | `GET /api/operations/cron` rejects a missing or wrong `CRON_SECRET`; booking expiry, Resend delivery, and rate-limit purge execute on the configured schedule; no send is reported without a 2xx provider response | Pending |
| Rollback | A deliberately rejected aggregate leaves job, child rows, evidence status and event history unchanged | Pending |
| Concurrency | Simultaneous acceptance/payment and double-first creation produce one valid commit and one safe conflict/replay result | Pending |
| Validation | `npm test`, hosted workflow checks, typecheck, lint and production build pass against the activated staging configuration | Pending |

Record only non-secret evidence: timestamps, command names, pass/fail results, migration identifiers and redacted opaque record IDs. Remove controlled staging data after verification. Phase 22 becomes complete only after every row above has real hosted evidence.
