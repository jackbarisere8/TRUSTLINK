# Phase 0 - Reviewable release candidate

Date: 4 December 2026 (Africa/Lagos).
Plan: the six-phase release improvement plan supplied by the user, starting with Phase 0. This is separate from historical implementation-phase numbering.

## Gate and result

The audit found Phase 0 incomplete: the PRD still excluded the marketplace and promised messages/mutual ratings; draft and commercial scope were unresolved; earlier passing counts referred to older source. Those scope gaps are now reconciled in [PRD.md](../PRD.md), agent guidance, architecture summaries, and the public terms.

**Final verification gate:** Phase 0 passes only when `npm run release:check` produces `status: "passed"`, `sourceUnchanged: true`, all five check commands exit zero, and its commit/tree match the clean verification checkout of the candidate. The workflow check includes a fresh production build. The exact commit and results are recorded in `artifacts/phase-0-release/<commit-prefix>/<UTC-run-time>/report.json`, alongside full check logs. A failed, interrupted, missing, or older-commit report does not pass the gate. The final handoff links the passing report; no pre-existing check result is substituted for that run.

A separate clean Git worktree may verify the committed candidate while newer work remains in the main working directory. That newer work is excluded from the candidate and is not covered by its passing report. Do not commit, discard, or certify it as part of this gate.

**Continuation review, 7 December 2026:** the saved run for `b9c4a55c31b27010142d572ca5998a990435d181` passed all five checks with unchanged source (163 unit/database tests, 11 public browser tests, and 8 workflow browser tests). A final documentation review found a remaining marketplace prohibition in `ARCHITECTURE-ESSENTIALS.md` and an obsolete no-hosted-project claim in `ARCHITECTURE.md`. This follow-up corrects both. Its new candidate requires its own complete release check before handoff; the earlier pass does not certify this correction or the newer uncommitted staging scripts/migration.

This gate establishes a **local release candidate**, not a deployed service. The next phase is **Phase 1 - prove the hosted system in staging**. No hosted migration, deployment, account creation, email, or scheduled job is authorized or run by this Phase 0 check.

## Requirement-by-requirement audit

| Phase 0 requirement | Finding | Resolution/evidence |
|---|---|---|
| Review extensive uncommitted work and record a candidate | The initial tree was clean at `b7be4f57be7963fec7f2ed85e9b0def5654e334f` on `main`. Earlier broad changes are committed in `7c88ac6`; the catalog failure fix is in `b7be4f5`. Earlier dirty-tree descriptions are stale. | Review scope/source boundaries below; commit this Phase 0 change set locally. The verification runner refuses uncommitted or untracked source and records the exact candidate commit/tree. |
| Reconcile marketplace scope | PRD and `AGENT.md` prohibited discovery despite implemented routes, services, booking, and customer accounts. | PRD now includes both marketplace and direct-link acquisition into one transaction engine. Agent/architecture guidance agrees; old baseline reports are marked historical. |
| Decide chat | No general conversation domain, persistence, or workspace chat exists. | Explicitly deferred. Conversations remain on participants' own channels; terms, delivery/revision notes, and dispute evidence remain recorded. Public terms disclose the boundary. |
| Decide draft editing | The form and preview support editing before publication; creation immediately persists `SENT`; no saved `DRAFT` editor exists. | Pre-publication editing is included; persistence, autosave, amendments, and a separate draft workflow are deferred. Existing unaccepted records can be cancelled/replaced; accepted terms remain immutable. |
| Decide provider reviews / mutual ratings | The canonical policy permits `REVIEW` only for the client after `COMPLETED`; providers may respond. | Client ratings plus provider replies are the pilot model. Provider-to-client ratings and mutual ratings are explicitly deferred. No new rating system is added. |
| Decide initial pilot pricing | No TrustLink billing, commission, or subscription flow exists. | Initial pilot is free to use; provider service fees still apply directly between participants. PRD and public terms agree. Later pricing is a Phase 4 decision. |
| Clean, reproducible source with fresh exact-source checks | Older evidence reports 149 or 161 tests; the incoming source has 163. The existing workflow runner rebuilds with fixture public variables. | Node version recorded in `.nvmrc`, committed lockfile, installed dependency verification, and a clean-commit-only release command with logs, Node/npm versions, lockfile SHA-256, all 33 migration SHA-256 values, commit/tree, durations, exit codes, and a final source-stability check. |

## Source review and limits

The review followed the current routes and Server Actions, creation/acceptance and transaction policy, review construction and provider replies, booking/marketplace boundaries, both persistence adapters and generated schema, migration manifests, privacy/MFA/operations changes, and existing regression/browser fixtures. It checked the installed Next.js 16.3.5 guides for pages, Playwright, and ESLint before edits. Application changes in this phase are limited to truthful public scope/fee disclosures; no transaction engine, schema, privacy executor, or hosted configuration is changed.

Relevant source evidence:

- `components/jobs/create-job-form.tsx`, `lib/domain/jobs/index.ts`, `lib/domain/transactions/index.ts`, and `lib/domain/transactions/policy.ts`: edit/preview/confirmation, immediate `SENT` creation, immutable terms, authorized lifecycle, and client-only review eligibility.
- `lib/domain/reviews/index.ts`, marketplace repositories, and review tests: client feedback and provider response, not mutual ratings.
- `app/actions/jobs.ts`, account/provider booking actions, `lib/auth/`, and `lib/db/`: server identity/resource checks, shared transaction engine, public/private projections, local and Supabase adapters.
- `supabase/migrations/` and `scripts/generate-database-types.mts`: 33 ordered migrations, including the two December 3 forward privacy/participant-validation migrations and the December 7 browser-RPC grant fence. The generated contract is checked against cumulative SQL by the release gate.
- `tests/browser/public.spec.ts`, `tests/browser/workflow.spec.ts`, and domain/database tests: public responsive behavior, direct and marketplace journeys, lifecycle, capabilities, reviews, negative access, concurrency, rollback, and privacy invariants within their local fixture coverage.

Local migration/type tests use PGlite, and workflow browser tests use a test-only loopback Supabase HTTP fixture. These cannot prove hosted Auth delivery/session behavior, real PostgREST/RLS/Storage enforcement, deployed HTTPS/MFA, production concurrency, email, scheduling, or recovery. Passing tests do not constitute a complete security, legal, accessibility, or work-quality review.

The December 3 [deletion verification record](./PHASE-2-DELETION-VERIFICATION.md) documents limited hosted database/Auth evidence. Its migration count is historical; the linked project now reports all 33 local migration versions. Matching migration version IDs alone do not prove matching SQL. No migration history is rewritten in Phase 0.

## Reproduction and evidence

December 9 continuation: the owner requested completion of the pending fixes and local commit, and separately confirmed synthetic hosted QA. The candidate now includes the reviewed forward RPC grant fence, strict permission-denial checks, hosted QA tooling, and uncached generic health failures with regression coverage. The prior machine-local `.codex/phase0-verify-*` checkout is retained and ignored, so it cannot be mistaken for untracked candidate source. This candidate needs its own clean-commit release report under the gate above. Hosted failures remain independent of local Phase 0 certification; see the current Phase 1 report.

Use Node **24.16.0** (`.nvmrc`) and npm **11.13.0**, and an installed Microsoft Edge browser (the existing Playwright configurations use `channel: "msedge"`). A new checkout installs dependencies from the committed lockfile:

```powershell
npm ci
git status --porcelain=v1
npm run release:check
```

Run from a clean, reviewed, committed checkout. The runner performs these sequentially:

| Command | Required evidence |
|---|---|
| `npm run lint` | ESLint exits zero. |
| `npm run test` | All unit/domain/PGlite database tests pass; incoming inventory is 163 tests. |
| `npm run test:browser` | All 11 public browser tests pass. |
| `npm run test:workflow` | Next.js production build succeeds, then all 8 fixture workflow browser tests pass. |
| `npm run typecheck` | Generated database-type drift check and strict TypeScript pass, including regenerated Next route types. |

Browser suites must run sequentially because they generate `.next` output. The release command clears hosted Supabase/email/cron values in its child environment, uses explicit local public-server configuration, and lets the workflow runner supply only its nonfunctional loopback fixture values. It neither loads `.env.local` into its own process nor prints credentials. Generated logs/builds/screenshots remain ignored; reviewed source is preserved. If the sandbox blocks child processes with `spawn EPERM`, the command requires the execution permission to run Node workers/browser servers; that blocked attempt is not test failure evidence about application behavior.

If verification changes tracked generated files, fails, or detects source changes, inspect the difference, fix and commit the candidate, then rerun the gate. Do not suppress failures or restore files just to conceal source drift. The report stores no arbitrary environment dump. Keep the report and logs with the handoff; rerun checks after any later source change.

## Deferred work and next phase

Phase 1 starts from this candidate and the current update in [the hosted evidence matrix](./PHASE-22-HOSTED-SUPABASE.md). Reconcile the historical [Phase 1 status](./PHASE-1-HOSTED-SUPABASE-STAGING.md) with the December 3 migration/deletion evidence before performing hosted work. Verify the isolated staging target, deployed HTTPS origin, migration contents/generated contract, Auth/MFA, role denial and participant isolation, capabilities, Storage, shared limits, concurrency/rollback, Resend/sender configuration, cron/booking expiry, hosting schedule support, backup restoration, and migration recovery.

Later phases retain legal/retention review, upload malware scanning, operator monitoring/support/recovery, age-safety/public-claim review, real pilot inventory/journeys, accessibility/user testing, visual consistency, the commercial/dispute model, and sourced career/opportunity content. Recording these does not complete or authorize those phases. The pilot does not open on a Phase 0 pass.
