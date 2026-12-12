# Flowgrithm architecture and implementation review

## Baseline audit

The review branch starts from the existing Next.js public-site and Project Intelligence Report preview. The baseline already had Supabase Auth, company approval, role-based project access, subscription entitlement checks, operational orders, one-load vehicle visits, goods receipts, one-receipt reconciliation, and a private Platform Owner workspace. Its employee application flow still required a second approval. It lacked a shared Site Management workspace, a separate plant lifecycle, auditable payment entries, visitor attendance, and role-scoped operational updates.

The hosted Supabase dashboard labels project `xspaxvlmtltijbbxapto` a review project. Vercel's live deployment configuration also points to that project. Its recorded migration history has the four December 11 foundation migrations. Website, billing and revised operational migrations are tested locally and require a coordinated release. The older application still calls RPC signatures that the revised application replaces. Applying the new migrations to the shared database independently of the application could break live registration.

The original DJCivil.site showed its branded sign-in page. Its authenticated Gate pages were unavailable in this session. The revised implementation uses the existing Flowgrithm code, the agreed gate requirements, and the Figma master. DJ Civils customer records were never used as test inputs.

## Relational model

```mermaid
erDiagram
  COMPANIES ||--o{ COMPANY_MEMBERSHIPS : grants
  COMPANIES ||--o{ PROJECTS : owns
  COMPANIES ||--o| REGISTRATION_DETAILS : verifies
  USERS ||--|| PROFILES : has
  USERS ||--o{ COMPANY_MEMBERSHIPS : holds
  USERS ||--o{ PROJECT_MEMBERSHIPS : holds
  PROJECTS ||--o{ PROJECT_MEMBERSHIPS : grants
  PROJECTS ||--o{ PROJECT_INVITATIONS : scopes
  PROJECTS ||--o| SUBSCRIPTIONS : has
  PROJECTS ||--o{ SUPPLIERS : records
  SUPPLIERS ||--o{ PURCHASE_ORDERS : supplies
  PURCHASE_ORDERS ||--o{ ORDER_LINES : contains
  ORDER_LINES ||--o{ SCHEDULED_ACTIVITIES : schedules
  SCHEDULED_ACTIVITIES ||--o{ ROUTING_VERSIONS : publishes
  SCHEDULED_ACTIVITIES ||--o| VISIT_ACTIVITY_LINKS : fulfilled_by
  VEHICLE_VISITS ||--o{ VISIT_ACTIVITY_LINKS : carries
  VISIT_ACTIVITY_LINKS ||--o| GOODS_RECEIPTS : supports
  PROJECTS ||--o{ VEHICLE_VISITS : records
  PROJECTS ||--o{ EQUIPMENT_ASSETS : tracks
  VEHICLE_VISITS ||--o{ ASSET_MOVEMENTS : carries
  EQUIPMENT_ASSETS ||--o{ ASSET_MOVEMENTS : moves
  EQUIPMENT_ASSETS ||--o{ EQUIPMENT_EVENTS : has
  EQUIPMENT_ASSETS ||--o| HIRE_TERMS : priced_by
  PROJECTS ||--o{ VISITOR_VISITS : records
  INVOICE_DOCUMENTS ||--o{ INVOICE_LINES : includes
  GOODS_RECEIPTS ||--o| INVOICE_LINES : reconciles
  INVOICE_LINES ||--o{ PAYMENTS : settled_by
  EQUIPMENT_ASSETS ||--o{ ASSET_INVOICE_LINKS : allocates
  INVOICE_LINES ||--o{ ASSET_INVOICE_LINKS : allocates
  PROJECTS ||--o{ PROJECT_REVISIONS : signals
  PROJECTS ||--o{ AUDIT_EVENTS : records
```

A gate visit ends when the vehicle leaves. Assets on its delivery manifest stay on site until their own collection movement ends. A project or subscription status does not change either historical timeline.

Foreign keys across operational entities carry project scope. Invitation credentials are hashed and consumed transactionally after verified email. Project roles are looked up in PostgreSQL on each request, so revocation takes effect even if an Auth session is still valid. Website lead and Platform Owner access do not confer project membership.

## Departmental access

| Workspace | Records | Writes and restrictions |
| --- | --- | --- |
| Company Management | Approved company's projects, operational and financial records, visitors, memberships and billing | Creates projects and invitations, revokes access and configures Site Management permissions. Company-wide grants require a company administrator. |
| Procurement | Assigned orders, suppliers, schedules, authorised hire terms, fulfilment | Creates orders and date-only schedules and manages hire and collection plans. Visitor details excluded. |
| Site Management | Assigned schedules, vehicle movements, equipment, receipts, visitors and routing history | Individual Site Manager and Supervisor titles retained. The company can configure instruction publishing and receipt approval. Ordinary site assignments have no purchase-order or invoice prices. |
| Gate Operations | Assigned published schedules, actual vehicle visits, asset identity and movements, operational evidence and visitors | Records arrivals, departures, links, evidence and visitor attendance. No order prices, hire rates, invoices, payments, expenditures or financial reminders. |
| Finance | Authorised orders, receipts, hire terms, invoices, payment entries and financial intelligence | Reconciles invoices and records payments. No visitor personal details. |
| Commercial | Financial and operational reports for authorised projects | Read-only unless the account holds a separate privileged assignment. |
| Platform Owner | Company verification, subscriptions, aggregate business metrics and leads | Approves companies and reviews billing and leads. No implicit tenant operations access. |

Expired subscriptions leave authorised reads and CSV exports available. New operational writes check project entitlement in PostgreSQL. Access to private photos is checked on every download. Real-time messages carry only a project and role-scoped revision marker. Clients reload the corresponding records using their existing authenticated access.

## Figma master

The existing master contains the revised desktop and mobile index. The Figma activity is illustrative. The implementation and test sections below describe the running behaviour.

| Screen or walkthrough | Desktop | Mobile |
| --- | --- | --- |
| Current workflow index | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6203) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6854) |
| Relational architecture | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=63-5527) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=63-5602) |
| Company registration | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-5569) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6282) |
| Employee invitation | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-4003) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-4178) |
| Date-only procurement | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-5754) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6449) |
| Site Management and routing | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-5477) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-6111) |
| Reminders | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-5862) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6548) |
| Gate | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-4359) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-4910) |
| Independent visitors | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=62-5061) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=62-5418) |
| Partial equipment collection | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=62-6047) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=62-6547) |
| Finance | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-7675) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=61-8091) |
| Supplier collections | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6051) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6722) |
| Platform Owner | [Desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-10418) | [Mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=5-11342) |

The current index adds 124 desktop and mobile frames and 575 verified prototype actions. Prior frames remain available. [Original screen inventory](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=8-443)

## Route inventory

`/p` in the table represents `/app/projects/[projectId]`.

| Area | Routes |
| --- | --- |
| Public | `/`, `/features`, `/how-it-works`, `/pricing`, `/about`, `/contact`, `/book-demo`, `/report-preview`, `/privacy`, `/terms`, `/cookies` |
| Identity | `/register`, `/join`, `/join/[token]` (legacy handoff), `/login`, `/auth/confirm`, `/forgot-password`, `/reset-password`, `/profile` |
| Company | `/app`, `/app/projects`, `/app/projects/reports`, `/app/billing`, `/p/manage`, `/p/permissions` |
| Operations | `/p`, `/p/orders`, `/p/site-management`, `/p/gate`, `/p/receipts`, `/p/equipment`, `/p/visitors`, `/p/notifications`, `/p/signals`, `/p/evidence/[recordType]/[recordId]/[fileName]` |
| Finance | `/app/finance`, `/p/finance`, `/p/invoices`, `/p/reconciliation`, `/p/reports` |
| SaaS administration | `/owner`, `/owner/registrations/[registrationId]`, `/owner/leads`, `/owner/leads/[leadId]`, `/owner/pricing` |

## Migration sequence

| Version | Change |
| --- | --- |
| `20261212130000` | Individual Site Management permissions and audit |
| `20261212130001` | Verified, hashed project and management invitations and immediate revocation |
| `20261212130002` | Order categories, date-only scheduling, instruction versions and scoped author access |
| `20261212130003` | Gate actuals, multi-activity visits and individual equipment lifecycles |
| `20261212130004` | Finance balances and append-only payments |
| `20261212130005` | Project revision feed, operational notices and derived reminders |
| `20261212130006` | Private photo evidence bucket and record-scoped read/write policies |
| `20261212130007` | Independent visitor register, search and roll call |
| `20261212130008` | Asset-level collection intervals and de-duplicated supplier collection visits |
| `20261212130009` | Company registration and restricted business contact details |
| `20261212130010` | Grouped invoice documents, source allocations, partial payments and order coverage |
| `20261212130011` | Receipt per matched visit and scheduled activity line |
| `20261212130012` | Audited lead follow-up stages |

## Calculation rules

Order and accepted amounts use approved quantities, the agreed unit rate and integer pence. VAT-exclusive values are labelled where displayed. Unit groupings retain their original units. Invoice lines and the corresponding estimate are separate measures. An outstanding balance uses the invoiced amount less documented adjustments and recorded payments. Payment records mean a person recorded a payment. They do not initiate funds transfers.

Physical asset duration comes from gate movement timestamps. Commercial estimates use the agreed start, selected billing period, minimum and contract stop condition. Usage-based estimates are unavailable until usage has been entered. Compare dates in Europe/London. Supplier collection reports treat a collection as late when documented departure falls after the planned date. They count a multi-asset vehicle once per supplier. Average, median and same-day rates use assets with an effective off-hire and valid collection timestamps. Delays do not determine fault or financial savings.

## Production release and validation

The release needs an isolated hosted database or an explicitly scheduled joint application and database cutover. Confirm backups and the current migration ledger, run the regression scripts on a restored copy, then review Auth callback and mail delivery configuration before deploying. Preserve the previous build and database recovery point. Rolling back an application alone is insufficient after removing an old RPC signature. Restore the external routing and compatibility together if required.

Confirm retention periods, visitor access and evidence policy, residential address necessity, equipment identity labels, contract rounding and usage conventions, disputed repair liability, and company verification steps with the intended users. Production data, native apps, real payments, and new paid resources remain outside this development deployment.

## Verification record

| Status | Check and evidence |
| --- | --- |
| Designed | Desktop and mobile workflows and relational map in the existing master. |
| Implemented | The route and migration inventories above. Production-facing routes use authenticated records. The public example report uses labelled fictional data. |
| Tested | Clean PostgreSQL 17 replay of all 19 migrations against local Supabase Auth and Storage schemas. The rollback suites under `scripts/test-*.sql` cover policy isolation, scoped and expired invitations, old-code and existing-session revocation, routing confirmation and stale revisions, two receipt lines on one visit, private evidence, visitor restriction, asset movements, hire and allocation arithmetic, and subscription expiry and renewal. |
| Tested | Five hired assets arrive on one vehicle. Three are off-hired and physically collected, and two remain active. The test checks daily, weekly, monthly, fixed and usage estimates separately from presence days and checks mismatched collections. |
| Awaiting validation | Native Supabase Realtime delivery, in-handset photo capture and retry, scheduled operational mail through Resend, equipment identity and liability practices, retention periods and contract charging policy. The [interactive review](flowgrithm-interactive-review.md) covers the latest manual registration, evidence and routing changes. |

### Remaining implementation

- Hire estimates support the recorded rate basis, minimum and stop condition. Separate transport and additional contractual charge schedules, agreed chargeable-day overrides, payment timing and due-date configuration need further work.
- Asset damage, attended service and confirmed repair outcomes have a trace and can be allocated to grouped invoice lines. A dedicated repair queue, formal financial-responsibility decisions and a dispute workflow are still open.
- Grouped invoices cover several approved receipts and asset references. An individual receipt can source one reconciliation line. Splitting the same receipt into multiple supplier bills, standalone accruals without an approved source and payment-provider settlement remain open.
- Gate and Equipment accept private photos. Purchase order document attachments and a fuller equipment-identifier verification workflow need further work.
- Operational reminder counts resolve from underlying records and publishing, arrivals and hire events have history. Per-company reminder timing configuration, reminder resolution history as its own register and scheduled department emails remain open.
- Site photos and visitor records are sensitive operational data. There is no automated deletion in this release. Retention durations and authorised exports or redaction procedures need agreement before production.
- The browser provides an offline status and manual retry. Offline writes and native device applications are outside this implementation.
- No application calculates material usage, labour productivity or project cost-to-complete from these records.

### Infrastructure and costs

Vercel's existing workspace is on **Hobby** and the Supabase organisation is on **Free**. This work adds no paid service, provider connection, paid team, trial or plan upgrade. The verification stack ran in the existing Cloud development environment. Billing integration and Resend workspace changes require an approved production setup.
