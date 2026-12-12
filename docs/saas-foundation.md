# Flowgrithm SaaS foundation

This document records the original foundation. See the [architecture and implementation review](flowgrithm-architecture-review.md) for current routes, permissions and operational workflows.

The SaaS checkout uses Next.js, a separate Supabase database and Supabase Auth. The public demonstration can continue to use its original checkout and deployment. Flowgrithm review data is fictional.

## Database architecture

| Area | Relationships and responsibilities |
| --- | --- |
| Identity | Supabase Auth users own one profile. Email is synchronised from Auth. Company roles, project roles and the private Platform Owner assignment are stored in Postgres. |
| Companies | A verified applicant creates a company registration with its legal name and registration number. The Platform Owner records a decision. Approval and the first Company Admin grant occur in one transaction. |
| Projects | Each project belongs to a company. Company membership and project memberships are separate. An employee may have a different approved role on each assigned project. |
| Invitations | A project invitation stores a token hash, expiry, optional email and role, and its usage state. A verified employee submits a request. Review records the approved role and grants project access atomically. |
| Employment | Company requirements are recorded as settings. Address, date of birth and sensitive document uploads are disabled in the review app. |
| Operations | Suppliers, orders and order items link to scheduled loads, gate visits and goods receipts. Invoices link to purchase records and receipts. Reconciliation uses stored quantities and rates. Same-project foreign keys prevent records from referring to another project's identifiers. |
| Billing | A project has one current subscription record. Database entitlement uses the subscription window and state. Development activation, renewal and cancellation options require an operator-enabled setting. |
| Oversight | Platform notifications and billing metadata are separate from customer operations. Audit records capture actor, scope, action and timestamp. |
| Reporting | Approved company admins can compare their projects. Assigned management roles can open project-level totals and drill into the underlying records. Finance figures follow the report viewer’s permissions. |

### Access-control matrix

| Actor | Company and workforce | Operations while entitled | Historical and expired-project access |
| --- | --- | --- | --- |
| Platform Owner | Company verification, customer metadata, subscriptions and SaaS notifications | Separate owner scope | Company and subscription metadata only |
| Company Admin | Own company, projects, authorised project assignments and company billing | Own project oversight and authorised site management actions | Permitted history and CSV exports. Company administration, renewal and access revocation remain available. |
| Site Manager | Assigned project. Scoped invitation and ordinary employee application review. | Approved delivery routing and authorised project oversight | Permitted history and CSV exports |
| Procurement | Assigned project | Suppliers, orders and load scheduling | Permitted purchasing history and CSV exports |
| Traffic Marshal | Assigned project | Approved expected loads, operational arrivals and departures | Permitted gate history and CSV exports |
| Supervisor | Assigned project | Goods receipt, accepted quantity, shortages and exceptions | Permitted receiving history and CSV exports |
| Finance | Assigned project | Invoices and discrepancy resolution | Permitted invoice history and CSV exports |
| Commercial | Assigned project | Authorised purchasing and reconciliation views | Permitted history and CSV exports |
| Pending / rejected / revoked | Own application status and profile | No operational access | Membership revocation removes project access |

RLS scopes authenticated reads to approved memberships and table categories. Operational write RPCs check the actor, project and live subscription entitlement before changing records. Direct table writes are restricted. The Flowgrithm interface makes the same distinctions for navigation and controls.

Project expiry retains records and disables new orders, deliveries, receipts, invoices and operational approvals. Employment review and access revocation remain administrative actions. The eventual retention schedule is a launch decision. The development foundation does not apply automatic deletion.

## Migration and deployment plan

Automatic Vercel deployments from `main` are paused in `vercel.json` while hosted Supabase setup is pending. Re-enable `main` deployments after verifying company signup, approval and workspace routing on the hosted review build.

1. Apply the four checked-in migrations to a fresh development Supabase project in order. They introduce identity and tenancy, workflow RPCs, project operations, and employment requirements. Keep the original demo and any existing DJ Civils databases connected to their existing configuration.
2. Configure Supabase Auth email confirmation, invite and recovery templates. Set the allowed callback URLs to the review domain. The Next.js application uses the publishable key and verifies authenticated sessions with Supabase.
3. Invite the approved owner email through Supabase Auth. The local operator script is `scripts/invite-platform-owner.mjs`. It requires the exact isolated project URL, an operator-configured admin key and the approved owner email. After the recipient confirms their email and sets a password, the database operator runs `select private.provision_platform_owner('<verified-auth-user-id>'::uuid);`. This operation is restricted to the database administrator and permits only one initial owner.
4. Enable manual billing only on the isolated review database using `update private.siteflow_settings set manual_billing_enabled = true where id;`. Activation and renewal here are fictional. A future payment provider should set subscription state through a trusted integration.
5. Deploy a separate review build. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SITEFLOW_URL` for that build. Keep the admin key outside the application environment. Verify sign-in and email redirect on the deployed origin.
6. Run the access suite and the browser journey against fresh fictional tenants before making the build available to customers. Review retention, restricted document storage and a production email sender before enabling those services.

Local startup and email testing are described in [Local Flowgrithm development](local-supabase.md). The rollback-only SQL regression suite is [test-access-control.sql](../scripts/test-access-control.sql).

### Backend contract

The web forms are clients of Supabase Auth, project-scoped queries and checked database RPCs. Approval transactions, subscription entitlement, write permissions and the order-to-invoice reconciliation are database rules. A future mobile client can use the same authenticated data contract. The review implementation delivers browser layouts for desktop and phones.

See [verification results](saas-verification.md) for the exercised scope and deployment status.

## Current operating scope

Gate entry uses manual vehicle registration. Goods receiving stores an evidence reference. Finance can record and reconcile invoices, including supplier credit and variance acceptance. The review environment uses in-app business notifications and development subscription controls. Live payments, ANPR, confidential file handling and customer onboarding are deferred to their respective integrations and production controls.
