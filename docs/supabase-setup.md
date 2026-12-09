# Supabase setup

Use separate development, staging and production projects. Populate `.env.local` or hosting environment variables from `.env.example`; never commit credentials or paste them into chat. Set `TRUSTLINK_STORAGE=supabase`. Put Supabase's current publishable key in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` alias remains accepted for existing setups. Put the secret key in `SUPABASE_SERVICE_ROLE_KEY` and keep it server-only. Local JSON mode has no replacement authentication and is refused in production.

Phase 22's exact activation order, read-only preflight and required hosted evidence are recorded in `docs/PHASE-22-HOSTED-SUPABASE.md`. The phase remains incomplete until those checks run against a real staging project.

## Migrations

Apply the complete version-controlled sequence:

1. `20260917000000_v0_core.sql`
2. `20260920000000_integrity.sql`
3. `20260920000001_final_audit.sql`
4. `20260921000000_database_model.sql`
5. `20260921000001_database_security.sql`
6. `20260921000002_trust_event_ledger.sql`
7. `20260921000003_payment_semantics.sql`
8. `20260922000000_real_job_creation.sql`
9. `20260922000001_public_transaction_projection.sql`
10. `20260922000002_secure_client_capabilities.sql`
11. `20260922000003_client_acceptance.sql`
12. `20260924000000_work_delivery_revisions.sql`
13. `20260924000001_evidence_storage.sql`
14. `20260926000000_disputes.sql`
15. `20260926000001_reviews_trust_profile.sql`
16. `20260927000000_transaction_notifications.sql`
17. `20260927000001_validation_analytics.sql`
18. `20261005000000_marketplace_booking_foundation.sql`
19. `20261005000001_nigeria_admin_seed.sql`
20. `20261005000002_unified_accounts.sql`
21. `20261005000003_provider_services_availability.sql`
22. `20261005000004_provider_search.sql`
23. `20261014000000_public_booking_requests.sql`
24. `20261014000001_provider_requests_conversion.sql`
25. `20261015000000_customer_account_bookings.sql`
26. `20261015000001_notifications_inbox_delivery.sql`
27. `20261015000002_trust_profile_reviews_integrity.sql`
28. `20261016000000_admin_moderation_operations.sql`
29. `20261116000000_shared_rate_limits.sql`
30. `20261116000001_privacy_requests.sql`
31. `20261203000000_request_bound_privacy_deletion.sql`
32. `20261203000001_deferred_participant_validation.sql`
33. `20261207000000_close_browser_rpc_grants.sql`

The original migration alone has permissive policies and must not serve this app. Back up existing project data before applying upgrades. Phase 6 validates historical fee/deadline shapes, requires every job to map to an Auth-linked provider profile, backfills provider/client participant rows, and then removes the former client contact/capability columns from `jobs`. Phase 7 forces RLS, removes direct browser-role access, makes the public projection view security invoker and narrows the elevated server grants. Phase 8 backfills deterministic event sequence numbers and installs the ledger constraints/wrapper. Phase 9 backfills recorded amount/currency from immutable terms, restricts payment rows to provider declarations, links each new row to its payment event and makes recorded evidence immutable. Phase 10 requires every existing public ID to use the 24-character opaque format and makes the commit RPC reject malformed initial aggregates before any row is written. Phase 11 replaces the public agreement view with only rendered agreement/provider fields, adds an independently redacted public-event view, and excludes DRAFT records. Phase 12 permits an explicitly revoked client capability to be absent as a pair and requires every initial, replacement, or revocation capability change to match its immutable ledger event. Phase 13 requires every new client acceptance to snapshot the immutable reviewed terms, identify details as self-provided, and update the participant only through a matching active-capability `JOB_ACCEPTED` transition. Phase 15 enforces work/delivery predecessor states, exact delivery/revision/dispute event links, authorized attachment ownership, immutable evidence, and the included revision limit. Phase 16 purpose-binds private uploads, marks submitted evidence atomically, authorizes pending deletion, and protects attached metadata. Phase 17 permits one response from the non-raising party, keeps the job paused, and links response and administrator resolution fields to exact immutable events. Phase 18 links each post-completion client review to its exact ledger event, makes the submitted review immutable, and derives public Trust Profile evidence without stored counters or payment totals. Repair inconsistent historical rows before retrying a failed migration; do not bypass its preflight checks. Historical foreign-key and event constraints marked NOT VALID still need inspection and explicit validation in the target project.

Phase 23 adds public booking requests and their idempotent creation boundary. Phase 24 adds provider request conversion, slot holds, and the exact booking-to-job linkage. Phase 25 adds customer account booking views and mutations. Phase 26 adds notification preferences, the in-app inbox, queued `email_deliveries`, and the delivery RPCs. Phase 27 adds content reports and derived provider trust metrics. Phase 28 adds administrative moderation, audit logging, delivery observability, and the manual orphan-evidence cleanup RPC. Phase 29 adds the shared `rate_limit_buckets` table and `tl_consume_rate_limit`/`tl_purge_rate_limit_buckets`; the application fails closed if this RPC is unavailable in Supabase mode. Phase 30 adds `privacy_requests`, the `PRIVACY` audit target type, and the service-role-only review/claim/finish RPCs. Migrations 31–32 add atomic request-bound deletion, irreversible participant redaction, retry checkpoints, and commit-time participant validation under the service role. Migration 33 closes inherited `PUBLIC` execution for every `tl_*` RPC and revokes future browser-role defaults while preserving the server-role boundary. Apply all 33 files in order; never apply the original migration alone or skip a phase because the application starts.

## Generated database types

`lib/db/database.generated.ts` is generated from the complete migration sequence through an isolated PGlite database:

```powershell
npm run db:types
npm run db:types:check
```

Commit the generated file with its migration. `npm run typecheck` runs the drift check before TypeScript. The Supabase service client uses this generated contract for tables and RPCs. Domain records remain separate projections because `tl_read_job` intentionally assembles a transaction aggregate from multiple physical tables.

## Authentication

The implemented flow enters through `lib/auth/contracts.ts` and delegates to Supabase email/password Auth, with server-side `getUser()` validation, linked-profile resolution and SSR session refresh. Local storage selects an unconfigured provider that cannot authenticate. There is no second password/session system or fake dashboard login. New Auth users receive a customer account profile only; `tl_enable_provider` adds the optional provider capability. Existing provider rows are preserved by the unified-account migration. Enable email confirmation, configure the application Site URL, and use this confirmation template URL:

`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`

Set the Site URL to the actual HTTPS deployment. Test signup, email confirmation, rejected credentials, login, password recovery, expiration/refresh, refresh-token rotation and logout in staging. TOTP MFA is implemented at `/mfa` for any signed-in account. Administrator access requires both Auth `app_metadata.role = ADMIN` and an AAL2 session with a verified TOTP factor; `requireAdmin()` redirects an administrator without one to `/mfa`. Assign the admin role only through trusted operator tooling; user-editable metadata cannot grant it. Magic-link login and social login are not implemented. Confirm that each Auth user is linked to the intended `profiles.user_id`; missing or mismatched profiles fail closed.

Clients receive a transaction-specific capability instead of an account. Each capability has 256 bits of cryptographic randomness; only its SHA-256 hash and expiry are persisted. The URL fragment is stripped before a Server Action exchanges it for HTTP-only, `SameSite=Lax` cookies scoped to that transaction page and its evidence endpoint; both require HTTPS in production. Capabilities expire after 30 days, can be replaced, and can be explicitly revoked by the provider. Every private request resolves the requested transaction and validates its stored hash and expiry before authorizing the client.

Participant contact data and guest capability hashes are stored in `job_participants`, not `jobs`. Each job has one provider row and one client-participant row. The client row may have no account `user_id`; acceptance preserves that association and changes its provenance from `UNKNOWN` to `SELF_PROVIDED` only through a valid client capability and matching `JOB_ACCEPTED` event. The immutable event records the exact reviewed agreement terms. This does not establish verified identity.

## Authorization and ledger

Anonymous and authenticated database roles cannot directly read or mutate application tables, query service-only projection views, or call privileged RPCs. Application tables have RLS enabled and forced; browser roles remain default-deny. Server-only elevated operations first authorize the authenticated actor or client capability in the application. Providers are restricted to their own profile/jobs, customers to customer-owned resources, clients to their scoped transaction, and administrators to explicit trusted-metadata flows at that boundary. The anonymous `/j/[publicId]` path reads only `public_job_records` and `public_transaction_events`; it never calls the private aggregate RPC or reads notification intents. Never expose service credentials to browser code or bypass the application authorization layer. See `docs/PHASE-7-DATABASE-SECURITY.md` and `docs/PHASE-11-PUBLIC-TRANSACTION-PAGE.md`.

The public commit RPC checks the job version and exact persisted event prefix, then delegates to its private atomic persistence function. Creation requires a canonical SENT/version-zero job, immutable initial terms, empty evidence collections, an unused capability whose expiry is after the database clock, and exact `JOB_CREATED`/`JOB_SENT` provider events. The same transaction creates one provider and one client-participant relationship. Each later commit requires exactly one new, correctly sequenced event with matching actor, state, request ID, command hash and reviewed version. Phase 13 also locks the persisted predecessor before an acceptance, requiring `SENT`, an unused unexpired capability, and supplied details before private state changes. The capability trigger measures newly issued and replacement capability expiry against the database clock and requires creation, replacement, or clearing to match its ledger event. The Phase 13 triggers require a `JOB_ACCEPTED` event to carry the exact immutable terms snapshot and make the accepted client details immutable. Phase 15 locks the same predecessor before work/delivery mutations, validates the actor and state edge, permits exactly one matching evidence delta, checks attachment ownership, and links the resulting row to its event. Phase 16 additionally locks purpose-bound pending evidence and marks it attached in the same transaction. Phase 17 locks the active dispute, authorizes the non-raising party response or administrator resolution, and binds each mutable dispute field to its immutable event. Phase 18 locks the completed job, admits one client review, requires its exact review ID and rating in the matching event, and makes review rows immutable. Event insert failure rolls back state, child writes, attachment state, dispute changes, and reviews. Update/delete/truncate remain denied for submitted evidence, dispute claims, and reviews. Database owners remain trusted operators who can alter privileges; the ledger is not cryptographic proof against an owner. See `docs/PHASE-8-TRUST-EVENT-LEDGER.md`, `docs/PHASE-10-REAL-JOB-CREATION.md`, `docs/PHASE-12-CLIENT-CAPABILITY.md`, `docs/PHASE-13-CLIENT-ACCEPTANCE.md`, `docs/PHASE-15-WORK-DELIVERY-REVISIONS.md`, `docs/PHASE-16-EVIDENCE-STORAGE.md`, `docs/PHASE-17-DISPUTES.md`, and `docs/PHASE-18-REVIEWS-TRUST-PROFILE.md`.

Phase 19 adds no migration. Application requests retain one UUID for the same submitted payload and reviewed version. If an exact acceptance or command loses the version race, the service rereads the persisted aggregate and succeeds only when the request ID, actor, normalized command hash, and expected version match its immutable event. Changed reuse remains an error. Delivery/dispute pending-evidence checks run only for a new operation, while PostgreSQL still attaches evidence inside the same atomic commit. See `docs/PHASE-19-IDEMPOTENCY-CONCURRENCY.md`.

Phase 20 creates immutable `notification_intents` from selected trust-event inserts in the same database transaction. The unique event/recipient-role key prevents duplicates, the trigger validates the exact event/kind/audience mapping, and historical supported events are backfilled. Phase 26 adds the separate in-app inbox, preferences, and `email_deliveries` queue. Delivery is now implemented through `lib/notifications/resend-sender.ts` when `RESEND_API_KEY` and `TRUSTLINK_EMAIL_FROM` are set; the protected operations route `GET /api/operations/cron` claims the queue and supplies a stable per-delivery Resend idempotency key. If either email variable is missing, the worker reports `not_configured` and does not claim a send succeeded. `CRON_SECRET` authorizes the route, and `vercel.json` schedules it every ten minutes. See `docs/PHASE-20-TRANSACTION-NOTIFICATIONS.md` and `docs/PHASE-25-OPERATIONS-AND-TRUST-BOUNDARIES.md`.

Phase 21 adds no analytics table. Its migration requires the earliest persisted transaction to be each provider's only immutable `FIRST` classification and requires later transactions to retain their creation-time `PROMPTED` or `UNPROMPTED` value. The administrator report derives aggregate validation signals from `jobs` and `trust_events`; it does not write page-view events or configure an external analytics provider. See `docs/PHASE-21-VALIDATION-ANALYTICS.md`.

The Phase 5 marketplace migration adds owner-scoped provider service, area, availability, blackout, archive, and publication RPCs. Direct provider-configuration mutations remain denied. Its server-only `public_marketplace_services` view includes only published providers with published services and excludes account contact details, private addresses, blackout reasons, and precise coordinates. See `docs/PHASE-5-PROVIDER-SERVICES-AVAILABILITY.md`.

The Phase 6 discovery migration adds private, explicitly consented provider matching origins plus server-only search and origin-control RPCs. Nearby distance is measured in PostgreSQL and only a rounded distance leaves the RPC; visitor coordinates are transient and provider coordinates remain private. See `docs/PHASE-6-PROVIDER-SEARCH.md`.

## Evidence

Migrations create the private `transaction-evidence` bucket and purpose-bound evidence metadata. A restrictive Storage policy prevents broad older anonymous/authenticated policies from exposing this bucket. Server uploads validate authorization, bounded body size, structural signatures, normalized filenames, safe generated paths, purpose, and current action; downloads authorize the transaction and issue 60-second signed access. Only PDF, JPEG, PNG, WebP and plain text are accepted, up to 10 MiB per file.

Pending uploads can be removed only by their uploader through the same transaction-scoped route. Submission atomically marks referenced metadata attached; attached delivery or dispute evidence cannot be updated, deleted, or reused for the other purpose. Failed metadata insertion triggers immediate object cleanup. A failed Storage deletion after metadata removal can still leave a private, unreachable object, and abandoned pending uploads still need scheduled cleanup. Define retention and orphan cleanup operationally before launch. Signature validation is not malware scanning. Public profile/portfolio uploads are not implemented and must never reuse the private evidence bucket.

## Validation and boundaries

`npm test` exercises the domain, auth boundary and real PostgreSQL through PGlite. `npm run test:workflow` exercises the production Next server and Supabase adapter against a test-only HTTP fixture backed by that database. The fixture requires `TRUSTLINK_TEST_FIXTURE=1` in a non-production fixture process; the application server has no fixture-auth mode. It substitutes Auth/Storage/PostgREST services and does not validate hosted Supabase behavior. Run staging checks against real Auth, PostgREST and Storage before claiming deployment readiness.

No payment provider configuration is needed. `PAYMENT_RECORDED` snapshots the agreed transaction value and means the provider reports direct receipt; TrustLink does not verify, process, authorize, settle, hold or protect funds. The Phase 14 provider action derives the amount from immutable terms and uses the existing atomic payment/event constraints, so it adds no migration. See `docs/PHASE-9-PAYMENT-SEMANTICS.md` and `docs/PHASE-14-PAYMENT-RECORDING.md`.
