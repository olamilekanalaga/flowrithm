# Ask Flowgrithm model routing and provider monitoring

## Review delivery

The review uses a deterministic simulator, optional project eligibility, and browser-local fictional records. The simulator reports zero external provider requests. No model names from a live account, token prices, actual account balance, or promotional grant are configured by this delivery. The manual ERP retains its existing application routes when Ask is unavailable.

`src/lib/saas/ai-runtime.ts` provides the preflight domain filter, per-request model selection, bounded authorised context, a structured proposal validator, and the unavailable responses. `src/lib/saas/application-functions.ts` remains the application function registry. The registry describes capabilities and required fields. Existing application and database permissions authorise retrieval, validate business inputs, and control execution.

## Provider boundary

1. The authenticated application resolves company, assigned project, role and the applicable AI entitlement before preparing provider context. Company-level requests require explicit company scope. Project entitlement applies to the named authorised project.
2. Classify an obvious out-of-domain request or credential-bearing input before looking up business records. Unclear product queries ask for a reference or required field. The domain filter runs before the mandatory scope and allowlisted output checks.
3. Build context from current authenticated feature queries. Send the requested scope, curated function identifiers, named required fields and the smallest useful source projection. Exclude complete conversations, raw exports, attachment bytes, provider keys, authentication tokens and invitation secrets.
4. Treat the model as a structured interpreter. A proposal cannot invoke arbitrary tools or perform a write. Validate the selected function and fields against the current user's scope, resolve source records and calculate in the domain service. In production, require the existing confirmation and idempotency checks before running the corresponding command. Financial, quantity, allocation, evidence, invitation and hire rules stay in the application and database.
5. Only communicate facts returned by the authorised command or query. When a needed source fact is unavailable, report its absence. Preserve the local draft when the provider fails and link to the equivalent manual workflow.

The current simulator accepts a typed, local interpretation callback. A future real provider adapter belongs in server-only code and requires separate approval. Keep the inference project credential, management reporting credential and provider account credentials separate. Browser code receives availability and permissible usage summaries only. Keep model ID, availability, currency and effective-dated prices configurable. Graceful failure must be observable without putting raw model responses or conversation content in general diagnostics.

## Routing

| Condition | Route |
| --- | --- |
| Routine question, known action or one-project retrieval | Economical candidate |
| A required field has no authorised value | Clarify with the user |
| Valid proposal selects a disallowed function or scope | Deny before any application execution |
| A high-complexity class meets the configured benchmark advantage and permission threshold | Capable candidate |
| Economical candidate returns an invalid structure | One capable retry when configured and available |
| Provider unavailable, quota exhausted, network error or timeout | Preserve draft and offer the manual route |
| Capable candidate or second validation fails | Preserve draft and stop the attempt |

High-complexity classes use measured comparisons, number of authorised projects, or unresolved ambiguity. An expensive route requires qualifying benchmark evidence for a complexity escalation. Retry escalation is bounded to one attempt after a structural failure. The default review uses no provider benchmark evidence and starts economically. These decisions never grant new permissions. A missing value or timeout does not automatically justify an expensive retry.

## Benchmark plan and current coverage

Prepare versioned, fictional scenarios from current application contracts. Cover routine high-volume Gate arrivals and departures, missing or invalid photo evidence, visitor access, ambiguous delivery choices, fixed-role invitations, approved location retrieval, bulk allocations, accepted quantity and invoice mismatches, repair, hire, supplier timing, multi-project reporting, administrative scope, out-of-domain questions, credentials, outages and retries. Give every fixture an expected intent, function or refusal, specific fields, missing fields and source references. Use a held-out set distinct from the routing examples.

Run each candidate with the same snapshot and scope. Separate application permissions from model performance and require passing every mandatory permission and evidence case. Record per-task intent accuracy, function accuracy, exact extraction, missing-field accuracy, material claim grounding, completion including correctly blocked cases, median and p95 latency, provider token use and effective cost per completed task. Count all attempts in cost. Where the provider exposes only aggregate costs, retain a separately marked allocation or estimate. Evaluate cautious clarification separately from a wrong record choice.

Run the local harness with `node scripts/test-ai-review.mjs`. It verifies refusal before retrieval, function and company/project scope, missing fields, model routing, at most one recovery attempt, draft-preserving fallbacks, 120 routine messages, suggestion ranking, cost unit arithmetic and the scoring harness. Its timing comes from the local simulator. Tokens and real provider costs remain unavailable in this run. A separate, explicitly authorised development project is required for measurement of any real model.

## Adaptive questions

The review ranks existing departmental suggestions with a browser-local, role-and-project keyed history of selections. The ranking uses a recency decay, the recorded clock and weekday, and greater weight when the caller supplies confirmed successful interactions. Data-backed cards depend on the shared review records. Published allocation workflow changes affect Site routing gaps, Gate arrivals and departures affect on-site counts, and administrative changes affect unused invitations and pending registrations. Finance, equipment and scheduled context use the same fictional sources visible to those review workspaces. A contextual label is omitted when its count is unavailable or zero. A suggestion cannot use a fact allocated to another role.

For production, generate comparable facts from authorised application queries using the worksite timezone. Store event categories and pseudonymous preference aggregates with a separate retention policy. Retain the role and authorised project as the ranking partition. Treat frequency as a product signal, independent of performance, employment, and customer satisfaction. The ranker makes no provider requests.

## OpenAI reporting and credits

OpenAI's organisation Usage API reports activity such as request counts and token use. API response details can supply request-level units when the selected API and model report them. Keep input, output, cached input, reasoning where reported, and media usage separate. When reasoning is reported as a subset of output, record the subset without charging it twice. Images have a separate usage route. The organisation Costs API reports spend, with documented grouping and currency fields. Use the Costs API or invoices to reconcile provider spend, and label app-side allocations and price snapshots as estimates. A documented, authorised organisation Admin API key is required for organisation-level reporting. [OpenAI API reference](https://platform.openai.com/docs/api-reference/usage) · [OpenAI Costs endpoint](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs) · [OpenAI usage and costs help](https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs)

OpenAI's help documentation directs organisation owners to the Billing page for credit-grant details. Purchased and promotional credits need separate grant records with amount, currency, source, confirmation date and expiry. The checked public documentation establishes usage and costs reporting. It provides no supported general real-time remaining-credit or next-grant endpoint for this design. Use the account Billing view and a dated manual reconciliation when a verified balance is required. Show observed time and provenance, and separate the estimated remaining balance and exhaustion date. Where verified grant amounts, direction of debits or an eligible balance are unknown, show unavailable. [OpenAI credits and usage help](https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs) · [OpenAI billing overview](https://platform.openai.com/settings/organization/billing/overview)

The prepaid guide documents the provider's available auto-recharge controls and explains that credits can take time to appear. Review estimates and alert thresholds remain internal. Before any subsequent authorisation, verify actual account and project configuration, grant terms, expiry, currency and limits directly with the provider. This work read public documentation only and left recharge, purchases, promotional grant reliance, model calls and email delivery inactive. [OpenAI prepaid billing guide](https://help.openai.com/en/articles/8264644-how-can-i-set-up-prepaid-billing)

## Accounting and continuity handoff

One employee message can yield zero, one, or several provider calls and application function invocations. Store these as independent events and link the calls to the originating interaction. Aggregate usage by actor, project, company and provider separately. Report unresolved reconciliation gaps and keep platform cost and margins outside customer-facing queries. Show estimated provision separately from invoiced charges, credits and actual reporting. Provider unavailability has a stable reason code and manual continuation path. Keep retries under the existing operation-level idempotency policy and retain only the authorised context necessary for a retry.
