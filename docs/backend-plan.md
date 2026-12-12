# Flowgrithm backend plan

Phase 1 runs on fictional seed data and a browser-local repository. Changes persist on that browser, including across demo role switches. The demo role picker, approvals, payments, and notifications are simulations. A later Supabase adapter should replace the repository boundary after the database and permission rules pass testing in a separate staging project.

## Proposed database relationships

| Records | Relationships and constraints |
|---|---|
| Companies, profiles and company members | A registered company owns its identity, contacts and projects. Profiles reference Supabase Auth users. Company membership grants organisational roles. |
| Projects and project memberships | Each project belongs to one company. Membership joins a user to a project with a requested role, an approved role, and a review status. Record the reviewer, decision time, and previous values in an audit event. Support pending, action-required, approved and rejected decisions. |
| Onboarding requirements and personal documents | A company policy specifies the document kinds applicable to an invitation. Keep employee contact/address fields and document metadata in restricted tables. Use a separate private store for any future document objects, indexed by company and owner profile. |
| Suppliers, purchase orders and order items | Suppliers belong to the company. Orders belong to a project and reference a company supplier. Order items capture the agreed material, unit, quantity and rate. |
| Scheduled deliveries and vehicle visits | One order item can have many scheduled loads. A visit references a load when pre-booked. Unexpected operational visits can be recorded without a load and reviewed for routing. Capture the approved unloading location and marshal instructions per load. |
| Goods receipts and evidence | A receipt references a load and its corresponding visit. Record the actual, accepted, rejected and short quantities, damage, evidence, recorder and approval. Evidence objects sit in private storage under a company/project path. |
| Invoices, lines and reconciliation | Invoices belong to a project and company supplier. Invoice lines link verified order items and receipts. Compare rates and billed quantities with accepted quantities. Store disputes, credit adjustments and resolution events with reviewer and timestamp. |
| Subscriptions, payments and owner notifications | Subscriptions belong to a company and one project. Verified payment-provider events drive lifecycle state, payment history and cancellation history. Emit platform notifications from those events. |
| Audit and integration events | Append actor, tenant, project, event type, record ID and time. Use a transactional outbox for notification delivery and external integrations that are added later. |

Use database-generated UUIDs for records and separate human-facing references such as PO numbers. Put explicit company and project IDs on scoped records. Composite foreign keys should reject references to a project, supplier, load, visit or receipt outside the parent record’s scope. Keep amounts in integer minor units and quantities in fixed-precision decimals. Preserve the unit and agreed price used for each match.

## Permissions

- Enable row-level security on all client-accessible tenant tables. Derive the actor from the verified Supabase session. Use persisted memberships and the target record’s company and project in policies. A browser role selector grants no privileges.
- Approve, change or reject a requested project role through a scoped manager action. Pending, action-required and rejected requests grant no operational access. Multiple approved roles can coexist where explicitly assigned.
- Grant each role only its operations. Procurement creates orders, site managers approve routing, marshals record visits, supervisors approve receipts, and finance reviews invoices and discrepancies. Company-wide reporting requires organisational authority. Shared references must preserve the underlying project scope.
- Keep platform-owner billing, contacts and subscription information in a separate administrative API. Owner access does not automatically include project operational records. Keep privileged keys and provider credentials on the server.
- Grant profile owners access to their own personal data and activity. Grant designated employment reviewers only the applicant fields and document metadata applicable to their review. Keep identity-document access separate from operational roles, general manager access, platform billing and goods-receipt evidence. Audit reads and writes for this restricted area.
- Before collecting real identity documents, establish the documented purpose, lawful basis, UK data protection review, retention/deletion rules and access controls. Keep the policy configurable so an invitation requests only the relevant evidence. The current mock uses fixed fictional details and placeholder metadata.
- Restrict evidence uploads and reads to authorised project members. Use private storage, short-lived signed downloads, file type and size validation, and reviewable retention rules.

## Transaction boundaries

1. **Schedule and approve a load.** Verify project ownership and order-item balance together. Lock the affected order item when scheduling concurrent loads. Publish location and instruction changes to the gate view after approval.
2. **Record a visit.** Create the visit and update the delivery’s status in the same transaction. Enforce a single active visit per scheduled load, validate the departure timestamp, and calculate turnaround from stored arrival and departure times.
3. **Confirm receiving.** Validate the load/visit relationship and enforce quantity conservation. For a short delivery, accepted and rejected quantities reconcile to actual received quantity. The short amount is measured against the scheduled quantity. Corrections create audited revisions.
4. **Match the invoice.** Validate supplier, order and receipt scope inside a transaction. Calculate the variance and prevent duplicate invoicing of the same accepted quantity. Require a recorded discrepancy decision before approving an under- or over-billed item.
5. **Apply billing events.** Verify provider signatures, store a unique event ID, and make processing safe to retry. Update subscription state, history and the notification outbox together. Activation billing authority belongs to the company and applies to individual projects.

## Implementation sequence

1. Export mock data contracts into a repository interface with typed asynchronous queries and commands. Keep the mock adapter available for discovery and repeatable tests.
2. Create a fresh staging Supabase project. Apply reviewed migrations, deploy permissions and storage policies, and seed fictional projects and memberships.
3. Connect Auth and project scoping first. Test denial of unassigned projects and cross-company references, including direct requests outside the UI.
4. Connect procurement through finance in order. Exercise the PO-1042 fixture end to end and test concurrent scheduling, repeat submissions, bad quantities, and out-of-order events.
5. Connect billing and notification adapters in test mode. Verify permissions, history and idempotency before considering production onboarding. Reconcile changes between the mock and staging journeys.
6. Validate inventory, material consumption and forecasting with customers before setting their production rules, data collection responsibilities and approval paths.
