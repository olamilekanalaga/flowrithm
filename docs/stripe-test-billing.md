# Stripe test billing

Core and Ask AI use separate hosted Checkout sessions. Core is a £25 monthly, quantity-one subscription for an authorised site. The AI package is a £25 one-time purchase at the current wallet quote. Under the initial conversion it adds 2,500 credits. The payment integration records Stripe test payments and invoices in the existing billing history. Core access begins on a verified successful invoice, and the wallet is credited via the ledger after a verified successful package payment.

## Configuration for an isolated test environment

- Set the application and database switches only for an isolated local or review database. Use the same isolated Supabase URL for `NEXT_PUBLIC_SUPABASE_URL` and `STRIPE_TEST_ISOLATED_SUPABASE_URL`.
- Configure `STRIPE_TEST_ENABLED=true`, `STRIPE_TEST_SECRET_KEY` with a Stripe test-mode secret or restricted key, `STRIPE_TEST_WEBHOOK_SECRET` from the Stripe test endpoint, and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Keep these values outside source control.
- Set `STRIPE_TEST_CORE_PRICE_ID` to a £25 GBP test recurring price with a one-month interval and `STRIPE_TEST_AI_PACKAGE_PRICE_ID` to a test one-time GBP price matching the package quote.
- Once the migrations are applied, the isolated database operator can execute `update private.siteflow_settings set stripe_test_billing_enabled = true where id;`. The default is false.
- Configure the Stripe test endpoint at `/api/billing/stripe/webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `invoice.payment_succeeded`, `invoice.payment_failed` and `customer.subscription.deleted`. Checkout requests pin API version `2025-03-31.basil`.
- Start checkout from an authenticated company administrator workspace. A return from Checkout displays the pending state until the server has recorded a signed event. Test Checkout does not collect real money.

The webhook checks the raw Stripe signature, timestamp and test mode before it sends a reduced event to a service-only transactional database function. The database checks the durable checkout and quote, including GBP, amount, product and fulfilment scope. Event, payment, session and subscription references prevent duplicate credit and entitlement changes. Pay-as-you-go supports test setup only. A company administrator consents to a GBP spending limit and a 30-day period. Hosted Checkout verifies a reusable test card for the company. The server validates the signed session, SetupIntent and attached payment method before applying the period. The test accumulates usage against the approved limit. It creates no provider invoice and collects no outstanding amount. Once a period starts, a new setup must wait until that period ends.

## Local verification

Run `node scripts/test-stripe-test-protocol.mjs` for offline signing and event tests. On a freshly migrated isolated PostgreSQL database, run `psql -X -v ON_ERROR_STOP=1 -f scripts/test-stripe-test-billing.sql` for the rollback-only checkout, subscription and ledger scenarios.
