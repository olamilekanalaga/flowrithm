# Flowgrithm conversational functions

The application function registry describes what Ask Flowgrithm can prepare, what evidence it needs and which signed-in roles can use the underlying application capability. Each entry includes its ID, purpose, scope, role list, required and optional fields, validation, evidence, affected entities, output, confirmation policy, error behaviour and audit outcome. The registry contains capability metadata. The review workspace uses fictional records and keeps its changes in the current browser session. [Application function registry](../src/lib/saas/application-functions.ts)

## Request handling

1. Resolve the intent and identify the project or company from the current authorised workspace.
2. Retrieve the minimum source records needed to support the request. Offer a choice when more than one authorised activity, vehicle, invoice or project matches.
3. Ask for the missing fields. Keep required evidence, dates, quantities, monetary amounts, roles and record references visible in the draft.
4. Show the complete proposed change and its effect on the selected record. Require explicit confirmation for any mutation.
5. Recheck the signed-in actor, current role, entity identifiers, project or company scope, subscription entitlement and source state in the existing server workflow.
6. Show the recorded reference and audit outcome only after a successful mutation. Refresh stale permissions, revisions or balances before offering another confirmation.

The names in `requiredFields` and `optionalFields` are form-level fields. Existing forms and typed server actions map those fields to the exact RPC parameter and operation names. For example, the browser form label “Vehicle registration” maps to `vehicle_plate` in the `record_gate_arrival` payload sent to `write_gate_equipment`. [Gate action adapter](../src/features/saas-gate-equipment/actions.ts)

## Capability sources

| Area | Existing authority and binding |
| --- | --- |
| Authentication and onboarding | Supabase Auth handles credentials and verification. `submit_company_registration` records a verified company application. `resolve_project_invitation`, `create_project_invitation`, `redeem_project_invitation` and `revoke_project_invitation` implement invitation checks. `update_project_access` applies authorised changes to existing memberships. |
| Company and project management | Company administrators can create projects with `create_project`. Scoped project reads use RLS and role-specific permissions. Legacy employee approvals use `decide_employee_application`. |
| Procurement and allocations | `record_project_operation` handles supplier records, orders, date-only schedules and versioned per-load directions. Local allocation drafts stay in review until a separate confirmed `publish_bulk_routing_batch` call. Gate reads published options and a confirmed use may call `record_gate_bulk_allocation_use`. |
| Gate and equipment | `write_gate_equipment` records arrivals and departures, links equipment and captures hire or service milestones. `stage_gate_evidence` provides the existing evidence upload workflow. |
| Visitors | `record_project_visitor` updates the independent visitor register. Conversational reads produce aggregate counts from the permitted project scope. |
| Finance and commercial reporting | `record_invoice_document` captures supported invoice documents. `record_project_operation` with `resolve_invoice` applies the existing legacy resolution path. `record_invoice_document_payment` and `record_invoice_payment` record ledger entries. Financial and supplier reports use scoped datasets and existing exports. |
| Company subscription management | `request_company_billing_review` submits renewal or cancellation requests. `company_monthly_bill` provides the company bill. The private platform workspace uses `review_company_billing_request` to record the review. |
| Private platform administration | A verified platform owner reviews registrations with `decide_company_registration`, manages enquiries with `update_website_lead_stage` and updates public pricing with `save_website_pricing`. Metrics derive from platform registry and subscription records. |

The migration files grant the relevant RPCs to authenticated callers. Invitation resolution also grants an anonymous caller the minimal valid invite context. Each checked implementation applies its own actor and resource conditions. The public functions are named metadata bindings for integration review. A conversational confirmation is an input to the appropriate existing authorised form or server action. [Identity and tenant policies](../supabase/migrations/20261211121627_core_identity_tenancy.sql) · [Secure invitations](../supabase/migrations/20261212130001_secure_project_invitations.sql) · [Bulk routing](../supabase/migrations/20261212130014_bulk_routing_allocations.sql)

## Evidence and confirmation

- Keep passwords, recovery codes and invitation credentials in their dedicated Auth and invitation forms. Audit records use action IDs, actors and entity references.
- For a normal Gate arrival, confirm the manually entered registration and vehicle photo. Equipment movements also need the relevant identification evidence. An incomplete record needs a reason and remains flagged for review.
- Check the current allocation revision, approved destination, distribution mode and available quantity. Sequential plans require the eligible next destination. Flexible plans can use any approved destination with balance.
- Confirm the entity and consequence before approval, role change, invitation revocation or subscription request. A revoked assignment must lose project access even when the account still has an active Auth session.
- Reconcile ordered, accepted, invoiced and paid amounts separately. Base each figure on a permitted record and distinguish missing evidence from a recorded zero.
- Keep the owner’s company, lead and subscription context separate from project operations. Keep personal visitor details in the dedicated authorised register.

## Errors and audit

| Situation | Response |
| --- | --- |
| Missing field or evidence | Ask for the exact field or evidence required before moving to confirmation. |
| Ambiguous reference | Offer only the authorised matches and ask the user to select one. |
| Rejected role or scope | Return a generic permission or availability result and keep unrelated records private. |
| Stale version, balance or status | Re-read the authoritative record, show the changed details and obtain a new confirmation where needed. |
| Failed attachment | Retake or replace the photo, or use the explicit evidence exception when permitted. |
| Unsupported operation or metric | Identify what is unavailable and show any useful authorised source data already present. |

The underlying server mutations record their own audit events. A read, draft or blocked action creates no operational record. Gate photo previews in the fictional review use browser memory. The session retains visit metadata and evidence counts so the demonstration can continue after a reload. [Required Gate evidence](../supabase/migrations/20261212130013_required_gate_evidence.sql) · [Company billing](../supabase/migrations/20261212104000_company_billing_workspace.sql)
