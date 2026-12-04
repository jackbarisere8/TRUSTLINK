# TrustLink Web - Pilot release PRD

**Scope baseline:** 4 December 2026. Replaces the original transaction-only V0.1 scope.
**Status:** Local release candidate; hosted staging and launch gates remain open.
**Owner:** Founder
**Read alongside:** `AGENT.md`, `ARCHITECTURE.md`, `docs/ADR-001-MARKETPLACE-EXPANSION.md`, and `docs/PHASE-0-RELEASE-CANDIDATE.md`.

## 1. Product summary

TrustLink helps Nigerian customers discover independent service providers and turn proposed work into a structured, shareable transaction record. A provider can also create a transaction for an agreement reached through WhatsApp, Instagram, referral, or another external channel.

Both paths converge into the same **transaction** (called a Job in code), with a public agreement at `/j/[publicId]`. Scope, fee, deadline, revision allowance, acceptance, payment reports, delivery, disputes, completion, and eligible feedback belong to that transaction. A booking request is an inquiry awaiting exact final terms; it is not a second work or payment lifecycle.

## 2. Users and accounts

- **Customer/client:** discovers providers, requests work, reviews final terms, and follows the transaction. Marketplace booking requires an account; a direct-link client can act through a scoped guest capability.
- **Provider:** uses the same account identity with an optional provider workspace, published services, availability, requests, and transactions.
- **Administrator:** handles moderation, disputes, audit records, and privacy requests. Administrator access requires trusted role metadata, a verified TOTP factor, and an AAL2 session.

Provider identity, qualifications, location, and contact details are self-provided unless a specific implemented verification says otherwise. Email confirmation or a completed transaction does not verify professional credentials or work quality.

## 3. Pilot scope

### Included

- Signup, email confirmation, login, password recovery, account settings, and provider onboarding.
- Provider discovery at `/providers`, public profiles at `/p/[username]`, services, service areas, availability, and publication/moderation controls.
- Nigeria-wide State and LGA/Area Council references and optional location-based search.
- Booking requests, provider inbox, final-terms preparation, slot holds, expiry/cancellation, and conversion into one canonical transaction.
- Direct transaction creation with editable form fields, agreement preview, explicit confirmation, and a shareable client link.
- Exact client acceptance, immutable published terms, provider payment reports, work, private delivery/evidence, revision requests, approval, completion, and structured disputes.
- One eligible client rating per completed transaction, optional client comment, and a provider response. Trust Profiles derive their statistics from recorded work.
- Customer booking/transaction views, provider workspaces, administrator moderation, and privacy export/deletion workflows.
- Append-only transaction/booking events, explicit source-channel and prompted/unprompted repeat-use capture, notification inbox, and configured email/operations-worker code.

These are source scope statements. Hosted behavior must pass Phase 1 before the pilot opens; inclusion does not claim that every external service is operational.

### Explicit release decisions

| Question | Initial pilot decision | Existing behavior and limit |
|---|---|---|
| In-app chat | Deferred beyond this MVP | Participants use their own communication channels. TrustLink records terms, lifecycle events, delivery/revision notes, and dispute evidence; it does not store a general chat history. |
| Draft editing | Edit before publishing; persistent draft editor deferred | The creation form and preview's **Edit terms** action allow changes before submission. Creation publishes directly into `SENT`. `DRAFT` is reserved; there is no saved draft, autosave, or published-term amendment flow. Incorrect unaccepted terms require cancellation and a replacement record. Accepted terms remain immutable. |
| Provider reviews of clients / mutual ratings | Deferred beyond this MVP | The authorized client may rate a provider after completion. A provider response is a reply, not a second rating. No repeat-hire survey is required; repeat-client activity is derived from recorded transactions. |
| Initial pilot fees | Free use of TrustLink | No TrustLink subscription, per-job charge, commission, credit purchase, or billing flow. The provider's agreed service fee still applies and is paid directly between participants. Any later commercial model requires a separate Phase 4 decision and disclosure before charging. |

### Outside this release

- Chat, persistent transaction drafts, published agreement editing, mutual ratings, and billing, as specified above.
- Wallets, custody, escrow, payment processing, bank-transfer verification, protected funds, authorize/capture, and automated refunds.
- Social-platform API dependencies, native apps, lending, opaque trust scores, and AI pricing/matching.
- A live TrustLink jobs board, independent credentials/certificates, verified age enforcement, or verified professional identity.
- New career, learning, opportunity, and Skill Passport functionality. Existing career surfaces remain secondary experiments; opportunity cards are labelled synthetic examples/external portal links, and the Passport summarizes TrustLink-recorded activity.

## 4. Core journeys

**Direct agreement:** provider account/profile -> fill and edit terms -> preview -> confirm/publish -> share scoped client link -> client reviews and accepts exact terms.

**Marketplace:** customer searches -> provider profile/service -> booking request -> provider prepares final terms -> `TERMS_SENT` with a linked transaction and hold -> customer accepts that transaction -> booking `CONFIRMED`.

**Work:** accepted -> provider reports direct payment -> work started -> delivery -> client requests an allowed revision or approves -> provider completes -> eligible client review and optional provider response. Either participant may open a dispute in allowed accepted states; an administrator records the resolution.

The provider records payment receipt; TrustLink does not collect money, verify transfers, enforce refunds, or guarantee an outcome. Conversations remain external. Participants must attach relevant evidence when it is needed for a delivery or dispute.

## 5. Pages and data boundaries

- Public routes include `/`, `/providers`, `/p/[username]`, and `/j/[publicId]`; public projections omit private contacts, exact addresses, capabilities, and evidence.
- `/account/*` and `/dashboard/*` require server-validated accounts and resource authorization. `/admin/*` additionally requires administrator MFA.
- The public agreement opens without login. Private client actions and files require the transaction's authorized participant session/capability.
- Booking defaults are `Africa/Lagos`, 72-hour request expiry, a 24-hour final-terms hold, and provider capacity one. Availability describes eligibility, not a promise of immediate service.
- Authentication-interruption booking drafts contain only the allowed structured choices and broad area; never the free-text request or exact address. Exact customer location is private and available to authorized participants only after confirmation.
- Every transaction captures source channel and `FIRST`, `PROMPTED`, or `UNPROMPTED` use at creation. Important transitions append immutable events; UI state never authorizes a transition.

## 6. Payment discipline

`RECORDED` / `PAYMENT_RECORDED` is the only active payment mode/state. User-facing **Payment reported** means a provider declaration, not independently verified receipt. Future capability interfaces do not enable protected funds or payment authorization. There are no TrustLink-held balances. Payment-provider integration requires a separate product, legal, and technical decision; see `docs/trustlink-psp-interview-script-v2.md`.

## 7. Release acceptance and phase order

Phase numbers in older implementation reports describe historical work. The current release plan is:

0. Freeze/reconcile scope and produce a clean, reproducible, locally checked release candidate.
1. Prove the hosted system in dedicated staging over HTTPS, including negative access checks, Auth/MFA, Storage, concurrency, email, scheduled work, and recovery.
2. Close remaining privacy, safety, legal, and operational gaps.
3. Run a controlled marketplace pilot and measure real journeys.
4. Decide the commercial and transaction model.
5. Expand career/opportunity features only with verified content and explicit scope.

Phase 0 requires a committed candidate, a dependency lockfile, a clean Git tree, and fresh generated-type/TypeScript, lint, unit/database, production-build, public-browser, and workflow-browser results against that source. `npm run release:check` records the commit, tree, input hashes, commands, and outcomes. See `docs/PHASE-0-RELEASE-CANDIDATE.md` for the requirement-by-requirement audit and reproduction steps.

Passing Phase 0 permits Phase 1 work. It does not establish hosted readiness or permission to launch. Later-phase risks remain in the release record and hosted evidence matrix.

## 8. Open questions beyond Phase 0

- Dedicated staging HTTPS origin and the remaining hosted evidence.
- Pilot cohort/geography, operator support commitments, legal approval, safety/retention operations, and independent accessibility testing.
- Sustainable pricing after the free initial pilot, and any future payment integration.
- Whether deferred chat, saved drafts, mutual ratings, or career experiments earn further investment from pilot evidence.
