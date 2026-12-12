# Flowgrithm interactive review

The review is an independent, fictional workspace on the [Vercel Preview deployment](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review). Sign in to the existing Vercel workspace if prompted. It uses browser session state so that confirmed changes can be followed between screens and departments. The review route is unavailable on the Vercel Production deployment. The production application and its existing demonstration pages have their own routes and data paths.

## Review journeys and permission matrix

| Workspace | Review journey | Access boundary |
| --- | --- | --- |
| [Traffic Marshal](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=gate&view=ask) | Prepare an arrival and supply missing fields and photo evidence. Use the documented exception path when applicable. Record a departure or equipment collection, register or check out a fictional visitor, and open scoped timelines. | Assigned project Gate and visitor recording. No commercial data. Visitor names stay out of Ask history. |
| [Site Management](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=site&view=work) | Prepare a bulk location plan, then confirm publication through the existing allocation flow. Confirm a fictional site exception and inspect visits, visitors and equipment. | Assigned project operations. Published routing and Gate confirmations use separate authority. |
| [Procurement](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=procurement&view=ask) | Preview and confirm a fictional PO, delivery schedule, hire agreement or off-hire request. Review receiving variances and supplier performance. | Assigned orders, schedules, fulfilment and commercial hire. Visitor personal information is restricted. Confirmed demo changes appear in the relevant workspace. |
| [Finance](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=finance&view=ask) | Review the £500 fictional discrepancy, export reconciliation and check source records. Prepare and confirm a fictional payment on an eligible matched invoice. Review possible cost issues with evidence. | Authorised financial records and operational sources. Visitor personal information is restricted. Discrepant or over-budget records are refused. |
| [Company Admin](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=company&view=ask) | Draft single, multiple or email-bound invitations. Confirm, copy/share and dismiss fictional codes. Create a project, assign or revoke access, review renewals, or export a management report. | Fictional company and its projects. Previously issued sample codes cannot be recovered. Company-wide roles and new cross-project assignments remain fictional. |
| [Platform Owner](https://flowrithm-git-preview-revi-f921bf-olamilekans-projects-6812339f.vercel.app/review?role=owner&view=ask) | Review SaaS subscriptions, MRR, ARR, failed payments and leads or export a monthly report. Prepare a verified-company approval and check it in Platform records. | Platform SaaS records only. A proposal cannot approve an unverified or already approved registration. Customer operational and financial records are restricted. |

The desktop sidebar and mobile drawer place **Ask Flowgrithm** beside **Daily Intelligence**. The Ask header links to the current role’s manual workspace and Daily Intelligence. Platform Owner has separate Companies, Subscriptions, Revenue and Leads views. The role switch applies to fictional Review sessions. Production roles come from authenticated assignments.

## Interactive Figma master

Use the index to switch between departments and scenarios. The active Gate prototypes use manual vehicle registration, evidence capture and the exception path.

- [Universal Ask desktop index](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-11972) · [Universal Ask mobile index](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-12679)
- [Invitation copy and sharing](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-13473) · [Mobile invitation sharing](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-15538)
- [Access scenarios](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-15237) · [Mobile access scenarios](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=89-17160)
- Traffic Marshal [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-7087) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-8269) · [photo workflow](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-15264)
- Site Management [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-7218) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-8383) · [bulk routing](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-12024)
- Procurement [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-16479) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-17672)
- Finance [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-16652) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=72-17826)
- Company Admin [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-11338) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-13752)
- Platform Owner [desktop](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-530) · [mobile](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=74-1761)

## Table-first review

| Layer | Implementation |
| --- | --- |
| Figma master | The table-first pass covered 312 existing screens across the six Ask flows and selected Gate, allocation, Daily Intelligence and reconciliation prototypes. The original links and click-through controls remain available. |
| Interactive preview | Conversation history, responses, role context, source references and editable proposals use tables. Manual workspaces use the same pattern for records, metrics, visits, photos, invitations and reminders. Wide multi-record views scroll inside their table panels. |
| Authenticated app | Operational summaries and record details share semantic table markup. Daily Intelligence and project reports show scoped rows, units and source links from the server. |
| Backend | [Report table types](../src/lib/saas/report-tables.ts) describe ordered columns, keyed rows, units and source references. The projections run after existing scoped reads and preserve nulls, evidence references and integer monetary values. The existing Supabase schema and policies support these views. |

## Implementation and boundaries

| Capability | Review implementation | Operational foundation |
| --- | --- | --- |
| Conversational actions | A deterministic engine provides department prompts, clarification, editable proposals, explicit confirmation and fictional record changes. Company and Owner replies show a receipt with the actor, confirmation time, audit reference and record reference. Read-only results open their relevant workspace without an approval step. | The [function registry](../src/lib/saas/application-functions.ts) describes manual service bindings, permission scopes, fields, evidence and validation. It is metadata. The secure integration contract is in the [conversational function notes](flowgrithm-conversational-functions.md). |
| Invitations | Generated codes are fictional and shown on confirmation. Copy and copy-link controls are available at creation. Later history retains references and statuses only. | The existing service handles cryptographic token generation, hashing, single-use redemption, expiry, binding and revocation. The isolated [secure invitation batch migration](../supabase/migrations/20261212130020_secure_invitation_batches.sql) reuses that generator for authenticated company administrators on active projects and rejects duplicate confirmation requests without returning credentials. It is available for a future secure application handoff. Any new company-wide invitation or cross-project access in Review is fictional. |
| Gate evidence | Camera/upload, add or remove images, preview, retake, simulated upload failure and recovery, and an explicit incomplete record. Attachments stay in browser memory. | [Required Gate evidence](../supabase/migrations/20261212130013_required_gate_evidence.sql) validates private upload ownership, project and visit, use and expiry. Normal vehicle and equipment recording requires the relevant evidence. Incomplete exceptions retain a reason. Older photos and plates are preserved. |
| Bulk routing | Compatible activities can be grouped, selected and allocated together or split. The Gate view consumes remaining approved capacity. Planned and confirmed physical destinations remain separate. | [Bulk routing](../supabase/migrations/20261212130014_bulk_routing_allocations.sql) adds atomic, immutable revisions, eligible sequential and flexible routing, measured actual use, separate physical locations, and outstanding allocation reminders. Membership and subscription entitlement apply to writes. |
| Reporting and notifications | Finance demonstrates matched values and reconciliation, Company demonstrates cross-project and billing figures, and Owner shows SaaS metrics. In-app reminders can reflect review changes. Email has a preview state. | Existing role-specific reads and reconciliations use source references. Financial and visitor access restrictions apply at the data layer. See the [relational diagram, routes, prior migrations and release notes](flowgrithm-architecture-review.md). |

## Verification and release

- All 27 migrations replayed against an isolated PostgreSQL 17 database. All 20 SQL regression suites passed, including company and project isolation, invitation validity and revocation, required photo evidence, allocation availability, plant collection, finance and subscription expiry/renewal.
- Chromium verified all six review workspaces at mobile width and the Company and Owner flows on desktop. It verified clarification, cancellations and confirmations, one-time fictional codes, shared records, role denial and zero external requests. Targeted browser checks also verified the shared Gate, allocation and Finance pathways. An authenticated mobile-browser check also blocked a normal arrival without a photo, opened the file picker, previewed the sample, saved the visit and fetched private evidence. The test used a synthetic image. Physical-device camera capture still needs verification.
- Type-check, lint and whitespace checks passed. Vercel built the Preview and returned the expected review content for all six departments.
- The existing Vercel Hobby and Supabase Free infrastructure covers this review. The hosted Supabase reference named for development also serves production. New database changes were tested in isolation and await a reviewed production migration and rollback decision. The review deployment uses fictional browser records.

## Future integrations

Before OpenAI integration, bind each reviewed capability to its existing server operation through a separate authenticated adapter. Resolve membership, project, subscription, field and record access before fetching data. Recheck those permissions, the current record revision and evidence when confirming a proposed write. Use idempotency, attributable audit references and minimal source payloads. Bound execution to registered operations and treat text, images and documents as untrusted inputs. Real invitations are generated only by the credential service, and plaintext codes must never enter model input or conversation storage. Establish retention and evaluation tests for cross-tenant access, authority changes, stale confirmations and evidence retries.

OpenAI, voice processing, Resend delivery and live payments are inactive. Priorities for the next integration stage include staging access-policy verification with real hosted sessions, private evidence upload and recovery on a physical handset, and approved billing and retention workflows.

[Capability matrix, permission boundaries and provider readiness](flowgrithm-conversational-parity.md)
