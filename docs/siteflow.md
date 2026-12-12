# Flowgrithm Phase 1 archive

The early Flowgrithm prototype was an independent interactive frontend demonstration built with Next.js, TypeScript, Tailwind CSS and Recharts. The app uses synthetic construction and billing records. Role selection is a reviewer feature. The browser repository persists changes on the current device, and there is no production authentication, database, billing or email integration.

## Run locally

Use Node.js 20.9 or newer.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. No environment variables are required.

```sh
npm run typecheck
npm run lint
npm run build
```

## Review the workflows

- For the completed scenario, open **Reconciliation** on the workspace chooser. Compare PO-1042, load L-01, receipt GR-0291 and invoice INV-2081. The invoice charges for 20 t at £25/t and the receipt accepts 18 t. The open variance is £50 before VAT.
- For the live replay, choose **Replay workflow**. Create PO-1042 for Fenwick Aggregates, enter 100 t of 6F5 at £25/t, schedule a 20 t load, approve its unloading instructions as Site Manager, then record the visit, accept 18 t, record departure and raise the 20 t invoice. The related screens use the same browser records.
- For onboarding, use **Register company**, create a project, activate its demo subscription, copy the project registration link and submit a role request. Return to **Employee approvals** as the Main Manager to approve or correct the requested role.
- Open **Private Platform Owner** separately to review company accounts, project subscriptions, payments, cancellations and notifications. Billing and notification actions have local effects only.

Use **Reset demo** on the workspace chooser to restore the seeded review scenario in the current browser.

## Profiles and registration

Open the account icon in any workspace. The profile shows the signed-in fixture, assigned role, project access and that person’s own activity. Demo sign-in restricts the available routes to the approved role; the workspace chooser is available for role previews when signed out.

In the company workspace, use **Settings** to choose applicable document kinds. A project invitation sets the company and project. Applicants submit only fictional contact details and placeholder document metadata. In **Approvals**, a manager can correct the requested role, verify applicable placeholders, approve, decline or request changes. No identity files or actual right-to-work codes are collected.

## Source of truth

- [Approved Figma master](https://www.figma.com/design/su45nQZ0wCWStVqH0KL9Df)
- [Figma implementation register](figma-inventory.md)
- [Backend and permission plan](backend-plan.md)

The app reuses the master’s Inter typography, neutral palette, card and field treatments, sidebar, and mobile record cards. It adds a small demonstration badge, scenario controls, and functional search, sort and form feedback. Desktop and mobile share each screen implementation. Alternative Figma screens that model an empty, loading, error or success state are grouped into the corresponding working route where applicable.

Material inventory, consumption, estimating and predictive intelligence remain concepts. Number plate recognition uses a synthetic reading and manual fallback. Uploaded evidence is a local demonstration reference, not a cloud upload or document-management system.
