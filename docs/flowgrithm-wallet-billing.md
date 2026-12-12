# Flowgrithm subscription and AI wallet

## Audit and implementation

| Area | Existing source | Change |
| --- | --- | --- |
| Core | Site subscriptions, approved company billing, subscription history | £25 per site per month launch price and separate test Checkout. Existing subscription amounts and entitlement use their own records. |
| Ask funding | Private AI usage pools, entitlement and counted message windows | Company-wide wallet pool and append-only monetary entries. Legacy message records and permissions remain supported. |
| Usage | Existing messages, provider calls and guarded diagnostics | Versioned rates, per-request and per-call ceilings, holds and actual settlement. Customer records project their own amount and consumption. |
| Approvals | Company and project memberships and in-app notifications | Scoped access requests, one open request per employee and site, funding restoration and configurable 20%/5% warnings. |
| Payments | Existing subscription records and billing history | Optional Stripe Test Checkout for independent Core and AI package payments, verified event deduplication, company/site/price checks and payment history. |
| Reporting | Daily Intelligence, Company Billing and Owner AI navigation | Own-usage and company daily summaries, sortable spending by site, department and employee, pricing and FX registry, separate recognised usage, provider costs and contribution. |
| Integrations | Existing website sales lead and follow-up workflow | Authenticated structured integration enquiries with company-owned sites and a separate sales pipeline. Pricing is custom. |

## Charges and permissions

A one-site first purchase is £25 for the first Core month and £25 for a one-time AI package. At the initial rate of 100 credits per pound, the package supplies 2,500 credits. Company administrators explicitly initiate top-ups. Core access comes from its own subscription.

Provider rates and USD/GBP rates are forward-effective, versioned, owner-controlled configuration. Holds use the approved model, token and tool ceiling. Settlement sums exact rated calls, then applies the configured markup and rounds up to a GBP micropound, corresponding to six decimal places in pounds. At the initial 100% markup, £0.01 recorded processing costs £0.02 or two credits. Credits retain fractional precision. Cached tokens and reasoning tokens are inclusive subsets of the reported totals. Separately priced tool units are recorded explicitly. Price snapshots, role, site, actor, timings and outcome accompany usage reservations.

Company locks serialize a shared wallet's holds and settlements across sites. When cost exceeds the hold, the customer charge is capped at the confirmed amount and the reconciliation difference remains visible to the owner. Idempotent provider claims, request IDs and payment events prevent duplicate consumption and credit purchases. Calls with unknown actual provider costs stay pending reconciliation. Settled and released holds retain their append-only history.

Operational scope remains a precondition. An affirmative grant is required for traffic marshal Ask access and shared balance visibility. Employees see their own history and their permitted shared balance. Company administrators see their own company's activity, approvals and limits. Verified platform owners see provider costs and pricing versions. Billing projections use structured metadata, and private ledger tables deny direct client access. Scoped functions guard application reads. Service-only functions handle verified payment and usage writes.

Daily financial summaries use deterministic SQL and are included with Core. A future paid interpretation should present its disclosed charge before submission. Reports distinguish actual settled usage, accrued PAYG, top-up cash and provider expense. Forecasts are estimates based on sufficiently populated charge history.

## Migrations and operation

| Migration suffix | Purpose |
| --- | --- |
| 30021 | Company wallet, immutable ledger, balances, reservations, limits, package and PAYG accounting |
| 30022 | Stripe Test Checkout and verified Core/payment event processing |
| 30023 | Versioned provider tariffs and FX, verified usage calculation |
| 30025 | Approval requests, balance alerts, scoped Daily Intelligence summaries and fixture cleanup |
| 30026 | Company integration enquiries associated with existing sales leads |
| 30027 | Privileged owner commercial reporting |
| 30028 | Company activity, historical charges, controls and analytics |
| 30029 | Optional Stripe Test PAYG payment-method setup and verified consent |
| 30030 | Opt-in assigned-site consumption totals with default-off sharing |

For an isolated local Supabase deployment, run the ordered migrations and test with fictional companies, projects, users and accounts. Use the server-only variables in [Stripe test configuration](stripe-test-billing.md) for the optional payment routes.

For the authenticated fake provider runner, set FLOWGRITHM_AI_WALLET_TEST=1, an isolated loopback NEXT_PUBLIC_SUPABASE_URL, the matching publishable key, SITEFLOW_URL and server-only SUPABASE_SERVICE_ROLE_KEY. The runner also needs a fictional openai / test-model / responses / default rate and an explicit test FX version. The fixture sends zero external model requests. The hosted review uses separate browser-local fictional records.

Before production, confirm intro price and tax handling, check processor account and event mappings in Stripe Test, publish verified vendor and FX versions, set reconciliation and retention procedures, test the intended provider transport, and schedule expiry and reconciliation of stale holds. Period-end PAYG invoice collection needs implementation and reconciliation before authorising live PAYG. Live processing requires its own release decision, operational credentials and approved production migrations.

## Verification

- Replayed all 36 migrations from scratch and passed 11 SQL suites for wallet accounting, access and alerts, owner reporting, company reporting, Stripe Checkout, Stripe PAYG setup, legacy Ask, public pricing, access control, Daily Intelligence and Core renewal.
- Ran 37 wallet checks on isolated native PostgreSQL 17.12. A concurrent test gave two subscribed sites one £25 wallet. Only one of their overlapping £20 reservations succeeded, leaving £5 available.
- Verified signed-in simulated usage with the local Auth and site APIs. The £0.02 and £0.20 charges settled once, with linked tariff and FX versions and zero open holds. Tampered estimates, duplicate requests, unassigned sites and an unapproved traffic marshal were blocked. The concurrent hold test and the funding exhaustion tests preserved Core access.
- Tested the browser-local company wallet, cost confirmation, exhausted access request, administrator top-up and explicit resend on mobile and desktop. The development fixtures made zero external provider requests.
- Stripe signature, payment object and setup tests used offline fixtures. Online Stripe Test requires configured keys, GBP prices, and test webhook delivery. Live providers and hosted migrations remain release steps.
