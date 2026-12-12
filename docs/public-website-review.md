# Flowgrithm public website review

The public site, customer operations and private owner workspace share one Next.js application and the existing authentication architecture.

## Page inventory

| Area | Page | Route |
| --- | --- | --- |
| Public | Home | `/` |
| Public | Features | `/features` |
| Public | Interactive project intelligence example | `/report-preview` |
| Public | How it works | `/how-it-works` |
| Public | Pricing and project cost calculator | `/pricing` |
| Public | About | `/about` |
| Public | Contact | `/contact` |
| Public | Book a demo | `/book-demo` |
| Public | Register a company | `/register` |
| Public | Sign in | `/login` |
| Public | Join a project | `/join` |
| Public | Privacy draft | `/privacy` |
| Public | Terms draft | `/terms` |
| Public | Cookie policy draft | `/cookies` |
| Customer | Operations workspace | `/app` |
| Company admin | Subscription billing | `/app/billing` |
| Platform owner | Overview, company approval and subscriptions | `/owner` |
| Platform owner | Leads and enquiries | `/owner/leads` |
| Platform owner | Public pricing settings | `/owner/pricing` |

Project invitations continue through `/join/[token]`. The public report calculates delivery, supplier and reconciliation figures from fictional purchase orders. Its project, week and supplier filters update the charts, totals and exception records together.

## Preview and data

The Vercel Preview uses the existing Hobby project with production Supabase variables excluded. It shows the UI with enquiry submission disabled. Functional tests use the isolated local Supabase stack. The live release retains its current routing until the preview is approved.

Public prices remain unpublished until the owner sets and publishes a monthly project rate. The calculator’s illustration rates are estimates. Changing the public price does not change an existing project subscription.

Enquiries create platform notifications and enter the private leads pipeline. An owner can record demo completion and later conversion stages. Company billing reads authorised subscription, payment and invoice records. Renewal and cancellation controls submit requests for platform review. Existing entitlements change only through the subscription workflow.

## Review and deployment

1. Review the [public website designs in the existing Figma master](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df?node-id=53-46).
2. Approve the public copy, introductory price or unpublished pricing, trial terms, business contact details, legal policies and cancellation terms.
3. Apply the website and company billing migrations to the intended hosted database before the approved production release. Validate permissions with the [website SQL suite](../scripts/test-public-website.sql) and [existing access-control suite](../scripts/test-access-control.sql) in development.
4. When a payment provider is approved, use it to record actual subscription and payment events. Use verified provider records for invoice downloads.

## Prepared email delivery

The database queues platform email events for new demo requests, contact enquiries, company registrations, subscription activations and cancellations. The owner can see in-app notifications while email delivery is disabled.

Run `node scripts/send-website-notifications.mjs` for the default no-send check. After approval, an operator can run it with `--send` from a private environment. Set `FLOWGRITHM_NOTIFICATION_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `FLOWGRITHM_NOTIFICATION_FROM`, `FLOWGRITHM_NOTIFICATION_TO` and `SITEFLOW_URL`. The sender must be verified by Resend and the recipient must be the authorised owner inbox. Store the service key and Resend key in the operator environment. Each send uses the outbox ID as its idempotency key.
