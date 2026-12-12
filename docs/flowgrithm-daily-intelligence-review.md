# Flowgrithm Daily Intelligence

Daily Intelligence is the third application interface alongside the manual ERP and Ask Flowgrithm. Every role can see the numerical reports and business-rule findings it is authorised to use in Core. The optional Ask entitlement controls conversational handoff and interpretation. The manual record links are available independently of AI access.

## Review links

[Interactive Vercel review](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?view=daily-intelligence)

- Traffic Marshal [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=gate&view=daily-intelligence) · [My Activity](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=gate&view=my-activity)
- Site Management [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=site&view=daily-intelligence)
- Procurement [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=procurement&view=daily-intelligence)
- Finance [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=finance&view=daily-intelligence)
- Company Admin [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=company&view=daily-intelligence) · [AI access and usage](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=company&view=ai-usage)
- Platform Owner [Daily Intelligence](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=owner&view=daily-intelligence)

Use the workspace selector to change role. The review is fictional and stores eligible changes in the current browser session. Sign in to the existing Vercel workspace if prompted. Users can select a date, follow a record, adjust separate report and reminder preferences, and review the effect of recording a Gate visit on report totals. The default fictional date is 14 December 2026. The review compares project activity with the selected actor's own recorded activity.

## Existing Figma master

| Flow | Desktop | Mobile |
| --- | --- | --- |
| Daily Intelligence index | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-18525) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-19697) |
| My Activity | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-18611) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-19777) |
| Traffic Marshal | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-15637) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-17071) |
| Site Management | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-16099) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-17502) |
| Procurement | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-16500) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-17867) |
| Finance | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-13551) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-14580) |
| Company Management | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-13982) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-14969) |
| Platform Owner | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-2549) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-3080) |
| Eight-layer diagram | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-20922) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=83-21028) |

## Departmental reporting matrix

| Department | Approved source categories | Typical action |
| --- | --- | --- |
| Traffic Marshal | Vehicle arrival/departure and evidence status, confirmed vehicle presence, visitor attendance counts, equipment movement and the person's own recorded events. | Resolve missing evidence, inspect a visit or record a departure. Financial and commercial values are restricted. |
| Site Management and Supervisor | Schedule and approved routing versions, partial allocations, vehicle presence, receipt exceptions and equipment collection. Visitor summaries are limited to the existing authorised register. | Publish complete instructions, review a flagged receipt or follow up an overdue collection. |
| Procurement | Orders, quantities by compatible unit, confirmed receipts, delivery completion, hire and supplier records. | Reconcile quantity exceptions or inspect a supplier collection interval and its evidence. Visitor identities and attendance are outside the report scope. |
| Finance | Purchase orders, approved receipts, recognised expenditure, available hire/repair costs, invoiced amounts, recorded payments and discrepancy lines. | Open reconciliation and review its source. Visitor data is outside the report scope. |
| Company Management | Equivalent authorised cross-project aggregates kept in compatible units and currencies, supplier and hire indicators, operational exceptions and finance. | Filter by company/project or investigate a source record. A single project's AI entitlement does not authorise company-wide interpretation. |
| Platform Owner | Platform companies/subscriptions, recorded commercial and usage facts, provider and product metrics and coded security events. | Check product or infrastructure sources through the private platform console. Customer Gate, receipt and invoice records are outside the ordinary owner report. |

A personal report requires its own authenticated actor, valid membership and attributed audit events. Project totals are distinct from personal totals. Neither produces an employee performance score.

## Metric contracts

| Metric | Calculation and limitations |
| --- | --- |
| Arrivals and departures | Count distinct visits whose corresponding timestamp is inside the selected Europe/London day. A visit can arrive and depart on different dates. Day bounds use the next local midnight so daylight-saving days work. |
| Open vehicles or visitors | A recorded arrival at or before the cut-off with no departure by that cut-off. An open record is evidence of missing departure data, not necessarily physical presence. An overdue or incomplete alert uses a rule on available evidence. |
| Turnaround | Recorded departure minus arrival for completed visits with valid times, summarised in minutes. Include the record pair and the threshold if a long visit is flagged. A threshold is triage guidance. |
| Evidence exceptions | Count flagged visits and receipts from recorded status and documentation. Grouped observations are deduplicated by record and rule. Missing source history stays unavailable. |
| Expected activity and routing | Use schedule date and the eligible published routing/allocation version. Missing and partial quantities come from compatible units; draft routes do not count as published instructions. |
| Quantities | Aggregate compatible underlying unit rows. Keep ordered, scheduled, delivered and accepted quantities separate. Record adjustments and evidence references. Avoid assuming an invoice quantity represents received material. |
| Supplier collections | Use confirmed collection and relevant effective or agreed dates, according to the source contract. Report the number of observed collections. Late intervals and repeats are observed, not proof of responsibility. |
| Money | Preserve currency. Keep commitments, accepted receipt value, estimated hire liabilities, invoices and confirmed payments distinct. A discrepancy uses comparable amounts or quantities. Missing payments stay unavailable. Order values use the order creation date because existing line items lack immutable creation timestamps. |
| Platform usage | Employee messages are distinct from provider requests. A month-to-date total uses the billing window defined for that metric. Provider estimate, reconciled cost and subscription revenue are separate; an absent reported value is not assumed to be zero. |

In the fictional Finance walkthrough PO-2118 traces £12,500 ordered and invoiced to £12,000 of accepted receipt value. The £500 variance is unresolved. The demo does not imply any payment, repair cost or hire liability without a recorded source.

## Generation, access and distribution

1. Use the underlying approved ERP, identity, billing, evidence and audit records. The database authorises the actor and tenant, project and role before dispatching the corresponding report builder.
2. Apply dated calculations and deterministic evidence rules. Emit source, timing basis, unit, value or missing state and safe record links. Historical position uses underlying event dates and declared limitations for incomplete history.
3. Calculate a material report fingerprint for that actor, access scope, report date and allowed facts. Reuse the matching version and invalidate it on source or access changes. An interpretation attaches to a specific version and is rechecked against the latest entitlement before it can be read.
4. Core tables and rules use no AI calls. The optional interpretation is a deterministic labelled draft in the review. Any future model request would receive a minimum verified projection, be metered separately and be reused for an unchanged authorised version.
5. Report delivery preferences are independent of actionable event alerts. The in-app alert path uses an attributable finding and same-record deduplication. Acknowledging an alert does not alter its source business record.
6. Contextual suggestions reuse role and project permission, dated record counts and the deterministic ranking engine. The manual links stay available in Core. An eligible Ask link pre-fills one allowlisted, dated suggestion and waits for the person to submit it.

The eight-layer architecture separates data collection, engineering, descriptive and diagnostic calculations, future predictive and prescriptive methods, optional AI interpretation and distribution. Predictive or prescriptive deployment requires enough reliable histories, measured out-of-sample quality and uncertainty, and review before recommendations can influence operations. No models or provider integrations are activated by this review. [Data science architecture and validation plan](flowgrithm-daily-intelligence-data-science.md)

## Database and rollout

- [Daily report queries and metric rules](../supabase/migrations/20261212130018_daily_intelligence_reports.sql)
- [Report cache, preferences and deduplicated alerts](../supabase/migrations/20261212130019_daily_intelligence_storage.sql)
- [Existing application function registry](../src/lib/saas/application-functions.ts)
- [Authenticated report routes](../src/features/saas/daily-intelligence/) and the [fictional review](../src/features/review/daily-intelligence-review.tsx)

The source layer and access controls are actual database code. Tests and any migration application use isolated local PostgreSQL. The Vercel Preview uses fictional records. Confirmed paid billing, automatic background dispatch, provider interpretations and live prediction require separate rollout and validation. The database stores preference schedules and can generate versioned reports and deduplicated alerts, while unattended dispatch is inactive. Existing Vercel Hobby and Supabase Free infrastructure is sufficient for this review. Hosted staging, selected prediction histories, operational thresholds and provider evaluation remain release dependencies.

## Verification

- All 26 migrations replayed cleanly on isolated PostgreSQL 17. All 19 SQL regression suites passed. The new suites exercise role and tenant boundaries, a UK reporting-day cut-off, actor-only activity, source-backed reconciliation, material cache invalidation, ownership and entitlement checks, repeat-alert deduplication, and UK time scheduling.
- Chromium exercised the six role views, dated history and missing states, live Gate updates, active record links, personal activity, reminder preferences, Core fallback, and a scoped Ask prefill. Optional interpretations update when source records change and reuse an unchanged authorised version. The review made no model requests.
- TypeScript and lint passed. The existing Figma master gained 102 responsive frames with 568 verified prototype interactions. The design links above connect to the review index and each role.
