# Flowgrithm interactive review

The review is an independent, fictional workspace on the [Vercel Preview deployment](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review). Sign in to the existing Vercel workspace if prompted. It uses browser session state so that confirmed changes can be followed between screens and departments. The review route is unavailable on the Vercel Production deployment. The production application and its existing demonstration pages have their own routes and data paths.

## Review journeys and permission matrix

| Workspace | Review journey | Access boundary |
| --- | --- | --- |
| [Traffic Marshal](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=gate&view=ask) | Ask about today's schedule or approved directions. Prepare an arrival, supply missing fields, select a matching order or record an unexpected vehicle, attach photo evidence, confirm and record departure. Vehicles contains the shared visit history. | Project gate records, published instructions, eligible equipment and visitor summaries. Financial and management actions are restricted. |
| [Site Management](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=site&view=work) | Select a date and compatible activities. Assign all or split 25 loads between Zone A and Zone B. Publish, inspect the Gate view, then revise. Ask can prepare instructions for review. | Assigned project operations. Published routing and gate confirmations use separate authority. |
| [Procurement](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=procurement&view=ask) | Review outstanding quantities, supplier collection performance or an off-hire draft. Try the purchase order and schedule previews. | Assigned orders, schedules, fulfilment and commercial hire. Visitor personal information is restricted. |
| [Finance](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=finance&view=ask) | Ask which invoices fail to match receipts. Review the fictional £500 discrepancy between £12,500 invoiced and £12,000 received. Inspect source references, export the figures or prepare a payment record. | Authorised financial records and operational sources. Visitor personal information is restricted. A missing payment record remains unavailable. |
| [Company Admin](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=company&view=ask) | Ask to generate three traffic marshal invitation codes for Capstone. Edit the confirmation and copy the fictional codes. Create a project, assign or revoke access, revoke an unused invitation or review subscription figures. Projects shows updated records and action history. | Fictional company and its projects. Invitations cannot assign an arbitrary department or company. Company-wide management access is an explicit scope. |
| [Platform Owner](https://flowrithm-psxfzzr7j-olamilekans-projects-6812339f.vercel.app/review?role=owner&view=ask) | Review SaaS subscriptions, MRR, ARR, failed payments and leads. Prepare a verified-company approval and check it in Platform records. Try approving an unverified application to see validation. | SaaS registry and billing metrics. Customer operational and financial records are restricted. |

The desktop sidebar and mobile drawer contain Overview, the workspace's main record page, Ask Flowgrithm and Notifications. Gate also has Allocations. The fictional workspace switch is available in Review. Deployed production workspaces continue to derive roles from authenticated assignments.

## Interactive Figma master

Use the index to switch between departments and scenarios. The active Gate prototypes use manual vehicle registration, evidence capture and the exception path.

- [Desktop prototype index](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6203) · [Mobile prototype index](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=66-6854)
- Traffic Marshal [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-7087) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-8269) · [photo workflow](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-15264)
- Site Management [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-7218) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-8383) · [bulk routing](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-12024)
- Procurement [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-16479) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-17672)
- Finance [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-16652) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-17826)
- Company Admin [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-11338) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-13752)
- Platform Owner [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-530) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-1761)

## Implementation and boundaries

| Capability | Review implementation | Operational foundation |
| --- | --- | --- |
| Conversational actions | A deterministic engine provides department prompts, clarification, editable proposals, explicit confirmation and fictional record changes. The Company and Owner histories record action, actor, time and result reference. A conversation can only interpret the supported example intents. | The [54-function registry](../src/lib/saas/application-functions.ts) describes manual service bindings, permission scopes, fields, evidence and validation. It is metadata. The secure integration contract is in the [conversational function notes](flowgrithm-conversational-functions.md). |
| Invitations | Generated codes are fictional and shown on confirmation. Copy and copy-link controls are available at creation. Later history retains references and statuses only. | The existing service handles secure token generation, hashing, atomic single-use redemption, expiry, binding and revocation. A real multi-code conversation still needs an authorised batch adapter and delivery policy. |
| Gate evidence | Camera/upload, add or remove images, preview, retake, simulated upload failure and recovery, and an explicit incomplete record. Attachments stay in browser memory. | [Required Gate evidence](../supabase/migrations/20261212130013_required_gate_evidence.sql) validates private upload ownership, project and visit, use and expiry. Normal vehicle and equipment recording requires the relevant evidence. Incomplete exceptions retain a reason. Older photos and plates are preserved. |
| Bulk routing | Compatible activities can be grouped, selected and allocated together or split. The Gate view consumes remaining approved capacity. Planned and confirmed physical destinations remain separate. | [Bulk routing](../supabase/migrations/20261212130014_bulk_routing_allocations.sql) adds atomic, immutable revisions, eligible sequential and flexible routing, measured actual use, separate physical locations, and outstanding allocation reminders. Membership and subscription entitlement apply to writes. |
| Reporting and notifications | Finance demonstrates matched values and reconciliation, Company demonstrates cross-project and billing figures, and Owner shows SaaS metrics. In-app reminders can reflect review changes. Email has a preview state. | Existing role-specific reads and reconciliations use source references. Financial and visitor access restrictions apply at the data layer. See the [relational diagram, routes, prior migrations and release notes](flowgrithm-architecture-review.md). |

## Verification and release

- All 21 migrations replayed against an isolated PostgreSQL 17 database. All 14 SQL regression suites passed, including company and project isolation, invitation validity and revocation, required photo evidence, allocation availability, plant collection, finance and subscription expiry/renewal.
- Chromium verified all six review workspaces at mobile width and the Company and Owner flows on desktop. It verified clarification, cancellations and confirmations, one-time fictional codes, shared records, role denial and zero external requests. Targeted browser checks also verified the shared Gate, allocation and Finance pathways. Camera capture used browser emulation and synthetic test images.
- Type-check, lint and whitespace checks passed. Vercel built the Preview and returned the expected review content for all six departments.
- The existing Vercel Hobby and Supabase Free infrastructure covers this review. The hosted Supabase reference named for development also serves production. New database changes were tested in isolation and await a reviewed production migration and rollback decision. The review deployment uses fictional browser records.

## Future integrations

Before OpenAI integration, bind each reviewed capability to its existing server operation through a separate authenticated adapter. Resolve membership, project, subscription, field and record access before fetching data. Recheck those permissions, the current record revision and evidence when confirming a proposed write. Use idempotency, attributable audit references and minimal source payloads. Bound execution to registered operations and treat text, images and documents as untrusted inputs. Real invitations are generated only by the credential service, and plaintext codes must never enter model input or conversation storage. Establish retention and evaluation tests for cross-tenant access, authority changes, stale confirmations and evidence retries.

OpenAI, voice processing, Resend delivery and live payments are inactive. Priorities for the next integration stage include staging access-policy verification with real hosted sessions, private evidence upload and recovery on a physical handset, and approved billing and retention workflows.
