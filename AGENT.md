# AGENT.md — Rules for whoever (or whatever) builds this

**Read in this order before writing any code:** this file → `PRD.md` → `ARCHITECTURE.md` → `ARCHITECTURE-ESSENTIALS.md` for quick reference afterward.

This is validation-stage software for a real company handling real people's money and identity data, built under real Nigerian financial regulation. Move fast on UI and workflow. Move carefully on anything touching funds, credentials, or personal data.

---

## 1. Product thesis (2 sentences)

TrustLink helps Nigerian customers discover providers or bring an existing informal agreement into a structured, evidence-backed transaction. Provider discovery and booking converge into the canonical public Job link; TrustLink records terms, evidence, and reputation while conversations and money transfers remain between participants.

The current release scope is `PRD.md` (4 December 2026), with architecture in `docs/ADR-001-MARKETPLACE-EXPANSION.md` and the release gate in `docs/PHASE-0-RELEASE-CANDIDATE.md`. Historical numbered implementation reports do not set the current release phase order.

## 2. Hard rules — do not build these in V0.1

- **Preserve the implemented marketplace.** `/providers`, public provider services, booking requests, and one-account customer/provider access are in scope. Booking must converge into the existing transaction engine; do not create a second work/payment lifecycle.
- **No custody.** No wallet balances, no internal ledger implying TrustLink holds funds, no fake escrow, no "money held by TrustLink" language anywhere in code, copy, or seed data.
- **No invented payment protection.** The UI must never say "Payment Protected" or "Payment Authorized" unless a real, confirmed payment integration is live and explicitly configured for that capability. V0.1 ships `PAYMENT_RECORDED` only.
- **No social-platform API dependency.** No WhatsApp/Instagram/TikTok/Facebook/X/LinkedIn integration for the core workflow. Distribution is Copy Link + Web Share + QR — all of which just encode a URL.
- **No lending, no AI scoring, no opaque Trust Score, no native app.** These are later-phase decisions that have to be earned by validation evidence, not built ahead of it.

The initial pilot is free to use: no TrustLink billing, subscription, or commission. In-app chat, saved transaction drafts, published-term amendments, and provider-to-client ratings are deferred. Form editing before publication and client ratings with provider responses are included. See `PRD.md` for the explicit scope decisions. A new request crossing the remaining custody/payment boundaries requires an explicit founder decision; existing session authorization takes precedence over historical restrictions.

## 3. Payment mode discipline

Three modes exist architecturally (`PROTECTED`, `AUTHORIZED`, `RECORDED`); only `RECORDED` is active. `FUNDS_PROTECTED` must not be a reachable state under any code path — including demo/seed data, including error-state fallbacks. See `ARCHITECTURE.md` §6 and §8.

---

## 4. Credentials & secrets — guardrails

This is the section that matters most for this file. Treat it as non-negotiable.

### 4.1 Never hardcode secrets

No API keys, database credentials, connection strings, signing secrets, or tokens ever appear directly in source code, comments, seed data, or commit history. All configuration comes from environment variables, loaded from `.env.local`, which is never committed (see `.gitignore`).

### 4.2 `.env.example` only, real values never

`.env.example` at the repo root lists every required variable name with a placeholder or blank value. It is the only env file that gets committed. If a new integration needs a new credential, add its name to `.env.example` with a blank/placeholder value — never with a real key, even a test one.

### 4.3 No live payment-provider credentials in this phase

Payment integration stays at the interface/stub level (`lib/payments/types.ts`) until Assumption #1 is resolved through the process in `docs/trustlink-psp-interview-script-v2.md`. Do not request, generate a config slot for, or integrate real Paystack/Flutterwave/other PSP keys — sandbox or production — as part of V0.1 work. If asked to "just wire up Paystack for testing," decline and point back to this section; that decision belongs to the founder once Assumption #1 has a documented answer, not to a mid-build judgment call.

### 4.4 Service-role keys are server-side only

Supabase's service-role key (or any equivalent elevated-privilege key) must only ever be read inside server-side code (route handlers, server actions, server components) — never in client components, never shipped in the browser bundle, never returned in an API response. The anon/public key is the only Supabase credential that belongs on the client.

### 4.5 Never log secrets

No credential, token, or full API key appears in console output, error messages, stack traces, or analytics events — including in development. If a value must be identified for debugging, log a redacted form (e.g., last 4 characters) or an opaque reference ID instead.

### 4.6 If a real secret shows up in the wrong place, don't just proceed

If a real credential is ever pasted into chat, committed accidentally, or found hardcoded during a review, the correct response is to flag it and recommend the founder rotate it immediately — not to quietly continue using it or scrub it without mention. Treat any secret that has touched an agent's context or a git history as potentially compromised.

### 4.7 Least privilege

Request or configure only the scope/permissions the current build step actually needs. Don't provision a broader API key, database role, or storage bucket policy "in case it's useful later." Expand scope when a specific requirement appears, not preemptively.

### 4.8 Seed and test data

Fake credentials used in seed/demo data must be obviously fake and clearly non-functional — e.g., `sk_test_placeholder_do_not_use` — never a realistic-looking key that could be mistaken for a real one or accidentally reused.

### 4.9 What actually needs a credential in V0.1

Supabase uses `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (client-safe; the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` alias is accepted), and `SUPABASE_SERVICE_ROLE_KEY` (server-only). The implemented email/operations worker also uses server-only `RESEND_API_KEY`, `TRUSTLINK_EMAIL_FROM`, and `CRON_SECRET` when configured. `.env.example` is the configuration-name reference. No payment-provider credential is required or authorized by this release scope.

---

## 5. Database rules

No wallet, escrow, or balance tables. `payments`/`payment_events` record that a transaction happened; they never represent TrustLink holding money. See `ARCHITECTURE.md` §5.

## 6. Development order

The list below records the original transaction-engine implementation order; these features now exist. For current work follow the release order in `PRD.md`: Phase 0 release candidate, Phase 1 hosted staging, then the remaining safety, pilot, commercial, and content phases. Do not rebuild implemented features or start a later phase without authorization.

1. Project setup
2. Authentication
3. Database schema
4. Provider profile
5. Create Job
6. Public Job Page
7. Client acceptance
8. Job workspace
9. Delivery / revision
10. Completion / reviews
11. Disputes
12. Trust events
13. Admin dashboard
14. Analytics
15. Performance / security polish

## 7. Definition of done

See `PRD.md` §7 and `docs/PHASE-0-RELEASE-CANDIDATE.md` for the current release gate. **No screen ever claims payment protection that does not exist**, and **repeat usage is classified prompted vs. unprompted at the moment it happens**, not reconstructed later. A local pass does not replace hosted staging evidence.

## 8. When uncertain

Prefer the smallest implementation that preserves the thesis in §1. Before adding anything not explicitly specified, ask: *"Does this help an existing service transaction become clearer, safer, more accountable, or more trustworthy?"* If not, don't build it yet — flag it as a question instead of deciding silently.

## 9. Escalation

Real fund custody or a live payment integration requires an explicit founder decision. Marketplace functionality is already authorized and implemented. Follow the user's active phase scope; do not infer permission to deploy, migrate a remote project, or open the pilot from a local release-candidate check.
