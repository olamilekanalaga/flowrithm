# Flowgrithm development verification

The review build runs on the isolated Cloud computer with fictional data. The database used for end-to-end checks was PostgreSQL 17.12 with Supabase Auth, PostgREST and Mailpit.

| Check | Result |
| --- | --- |
| TypeScript, ESLint and Next.js production build | Passed |
| Database migrations | Four applied to the isolated review database |
| Database access and workflow regression suite | 44 assertions passed. Fixtures rolled back. |
| Owner setup | A fictional invitation arrived in Mailpit. The recipient verified and set a password. The database operator then assigned the first-owner permission. |
| Authentication | Verified company signup, pending status, persistent sessions, sign-out and password recovery passed in Chromium. |
| Onboarding | Owner approval, project creation, development billing, scoped employee invitation, corrected role, revocation and restoration passed in Chromium. |
| Mobile operations | Gate and receiving workspaces fit the 390px viewport. The authorised menu and direct-route denial were verified. |
| Operational trace | Purchase order, load approval, vehicle arrival and departure, receipt of 18 tonnes and the supplier’s invoice for 20 tonnes produced a £50 discrepancy. The SQL suite also verified a linked £50 supplier credit. |
| Reports and expiry | Project and company reports loaded. The company report showed the £50 exception. Ending the development subscription preserved the invoice and CSV export and removed the new-invoice action. |

The SaaS review app and the original public demo are independently served. Vercel returned a project-creation permission error for the separate review deployment. Hosted Supabase setup and the real Platform Owner invitation are pending the confirmed organisation and recipient details.

## Reproduction

Use the commands in [Local Flowgrithm development](local-supabase.md) to prepare the isolated database, email sandbox and application. Run the SQL suite and the browser suite against fictional test users.

- SQL suite: `scripts/test-access-control.sql`
- Browser suite: `npm run test:browser` with fictional, verified owner credentials supplied through `SITEFLOW_TEST_OWNER_EMAIL` and `SITEFLOW_TEST_OWNER_PASSWORD`. Browser binaries can use the Playwright installation or a local Chromium path via `SITEFLOW_TEST_CHROMIUM`.

The browser suite checks company and employee email links through Mailpit. It creates fictional records in the local database and restricts the app and email endpoints to loopback addresses.
