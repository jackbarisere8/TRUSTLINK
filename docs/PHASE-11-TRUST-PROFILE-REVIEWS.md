# Phase 11 — Trust Profile, reviews, and marketplace integrity

## Delivered Scope

Phase 11 enhances TrustLink public profiles with truthful, defensible reputation metrics and community integrity controls. It ensures every trust claim presented to potential clients is strictly derived from verified, completed transactions, while offering transparent reporting mechanisms and preventing private transaction data from leaking into public projections.

Key delivered capabilities:

1. **Truthful Trust Metrics & Aggregation (`tl_get_provider_trust_metrics`)**:
   - **Average Rating & Review Count**: Calculated strictly from verified client reviews stored in `public.reviews`.
   - **Repeat-Client Count**: Calculated by counting distinct client participants who have completed 2 or more transactions with the provider.
   - **On-Time Delivery Rate**: Derived strictly from completed jobs with agreed deadlines (`delivered_at <= deadline`), tracking both the percentage and the denominator (`X of Y transactions`).
   - **No Fake Defaults**: New providers or providers without completed jobs display honest empty states (e.g., *"No reviews yet"*, *"No completed transactions recorded yet"*) rather than misleading default 5-star ratings or fabricated 100% on-time percentages.

2. **Strict Review Lifecycle & Integrity**:
   - **Completion Requirement**: Reviews are permitted strictly for transactions in `JOB_COMPLETED` status.
   - **Authorization**: Only the authorized client participant of the transaction may submit a review.
   - **Single Review Constraint**: Guaranteed 1 review per transaction enforced by database unique constraint `UNIQUE (job_id)`.
   - **Review Immutability**: Client rating and review comments cannot be modified or replaced once submitted, enforced at the database layer via `private.tl_prevent_review_mutation()` trigger.

3. **Provider Response Boundary**:
   - Providers can submit a single, professional response to a client review (up to 2,000 characters).
   - Enforced by server actions and database trigger: once set, `provider_response` cannot be mutated.
   - Rendered visibly and cleanly beneath the client review with verified provider attribution and timestamp.

4. **Marketplace Content Reporting (`public.marketplace_reports`)**:
   - Public reporting flow for profiles and reviews violating community standards (e.g., harassment, spam, offensive content, fraudulent claims).
   - Secured via database function `tl_report_marketplace_content(p_reporter_id, p_content_type, p_content_id, p_reason, p_details)`.
   - Rate-limited via `marketplaceReport` security policy to prevent reporting abuse.
   - Accessible modal interface (`ReportModal`) available directly on public profile and review elements.

5. **Strict Privacy Boundary**:
   - All private transaction records (contract prices, dispute records, client telephone numbers, delivery notes, and evidence artifact URLs) are excluded from public search and profile projections.
   - Public projections only expose sanitized reviews, provider public profiles, and aggregated numerical metrics.

---

## Gate Verification

> **Gate Requirement**: Every public metric must be traceable to stored eligible records and named accurately.

- **Metric Traceability**:
  - `averageRating`: Direct `AVG(rating)` from eligible `public.reviews` where `p.provider_id = p_provider_id`.
  - `reviewCount`: Direct `COUNT(r.id)` from eligible `public.reviews`.
  - `repeatClientCount`: Direct query over `public.job_participants` where `role = 'CLIENT_PARTICIPANT'` and `j.status = 'JOB_COMPLETED'`, grouped by client with `COUNT(*) >= 2`.
  - `onTimeDeliveryRate`: Direct comparison between transaction completion timestamp / delivery submission and `job_terms.deadline`.
- **Accurate Naming & Defensibility**:
  - When no reviews exist, the UI renders *"No reviews yet"* instead of an empty star rating.
  - When no completed transactions exist, on-time delivery renders *"No completed transactions recorded yet"* without any speculative percentage badge.
  - The Gate verification tests (`tests/trust-profile-phase11.test.ts`) assert exact mathematical derivations and reject all non-traceable claims.

---

## Verification & Test Results

- `npm run lint`: **0 errors, 0 warnings**.
- `npm run typecheck`: **0 errors**.
- `npm test`: **110 passed, 0 failed** across all test suites (including 5 dedicated Phase 11 tests).
- `npm run build`: **Next.js production build succeeded with Turbopack**.

