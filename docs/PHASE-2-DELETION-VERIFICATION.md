# Phase 2 deletion verification — 3 December 2026

The deletion executor now takes a privacy request ID. It no longer issues direct writes to protected profile/participant tables. `tl_execute_privacy_deletion_database` locks the reviewed `PROCESSING` request, derives its subject, and atomically commits database cleanup and a retry checkpoint. Auth deletion or suspension follows, and the request is completed only after confirmation.

## Corrections

- `20261203000000_request_bound_privacy_deletion.sql`: narrowly authorizes the exact participant redaction shape using its processing deletion request. Ordinary accepted-detail and capability edits remain blocked. The retained participant cannot be reidentified, reassigned, or unmarked. Client capability hash and expiry are cleared together.
- Transaction retention includes customer bookings linked to jobs, even when the participant's account ID is null. Counts refer to distinct jobs.
- Open bookings increment their version, release active slot holds, and append cancellation/release events. Customer negotiation text and private addresses are redacted. Provider search areas, availability, and blackout notes are removed.
- Cleanup failures roll back atomically. The database checkpoint survives Auth failures and result-recording retries, including a fully deleted Auth user whose request subject has become null.
- `20261203000001_deferred_participant_validation.sql`: fixes a hosted-only commit failure. Deferred participant constraint triggers now execute their existing private assertion as definers with an empty search path. The internal assertion remains inaccessible to application roles. Aggregate writes also preserve a redacted client's `UNKNOWN` provenance.
- Browser workflow setup supplies both supported publishable-key names and builds with its own fixture environment. Next.js freezes public environment values at build time, so starting a build produced with hosted values against a local fixture is invalid.

## Hosted evidence

Both forward migrations were applied to linked project `trustlink-staging` (`bwcdhysjpiulrrgdnacc`). Supabase labels the linked main branch `production`; no application deployment was performed.

`npm run supabase:hosted:privacy-qa` passed against real PostgREST and Supabase Auth on 3 December 2026:

- full database cleanup and confirmed Auth removal;
- replay after Auth unlinked the subject from its privacy request;
- rejection before administrator approval and denial to the public key;
- accepted booking-client redaction and capability removal;
- confirmed future Auth ban;
- provider pseudonymization and retained contract rows;
- unchanged job, terms, and trust-event evidence;
- completed privacy requests and approval/start/completion audit entries.

Final successful synthetic run: `f90f86f8-656f-4be7-885a-ab5e04f259f3`. Retained contract: `aef7aac1-4130-4609-876f-24cbe39b3471`. Full-delete request: `f51d35ce-8b8d-45c9-bd20-85aa356c0b66`; client request: `b2e6f934-66a4-443c-9296-3c891b3c0dad`; provider request: `09f21496-9fb2-4898-8755-8919b4c70bdd`. These contain synthetic data only. All 18 synthetic QA accounts from successful and earlier failed attempts were suspended; their providers were removed from search. Shared fixtures and their reviewers remain because retained evidence/audit records reference them.

## Verification boundary

The hosted database/Auth deletion path is verified. As of 8 December 2026, the hosted preflight passes 25/26 checks; the deployed HTTPS login, HSTS, database grants, deletion-RPC availability, and private Storage checks pass. The remaining failure is the deployed `/api/health` response (503, `database: DOWN`) even though the same health RPC succeeds directly with the configured server credential. The browser journey through real login, TOTP/AAL2, administrator review, and deletion execution is still required before claiming the entire hosted Phase 2 gate is complete.

The final full source regression suite passed **161/161 tests**. Its database tests use `SET LOCAL ROLE service_role` through transaction commit, cover rollback after a late cleanup failure, and verify that later aggregate writes preserve redaction. Strict typecheck and generated database drift checks passed; ESLint passed with no errors or warnings. The production workflow build passed, followed by **8/8 workflow browser tests** covering the provider/client/admin lifecycle, secure sessions, onboarding, provider services/availability, discovery, anonymous booking recovery, booking conversion, and password recovery.

The public browser suite passed **11/11 tests**, including all 14 public routes at multiple viewport widths, browser security headers, missing-record/error behavior, search recovery, mobile filters/navigation, authentication guards, interrupted account submissions, and desktop/mobile screenshot capture. Browser suites ran sequentially.

Historical hosted preflight: **19/20 checks passed** on 3 December 2026; the sole failure then was the configured localhost application URL. The current preflight result is recorded in `docs/PHASE-1-HOSTED-SUPABASE-STAGING.md` and `docs/PHASE-22-HOSTED-SUPABASE.md`.
