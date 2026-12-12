import { sessionUser } from "@/lib/saas/access";
import { appOrigin } from "@/lib/saas/config";
import { createStripeTestPaygSession, stripeTestBilling } from "@/lib/saas/stripe-test";
import { isStripeBillingUuid, stripeObject, stripeReference, type StripeTestPaygQuote } from "@/lib/saas/stripe-test-protocol";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const respond = (body: Record<string, string>, status: number) => Response.json(body, { status, headers });

  const billing = stripeTestBilling();
  if (!billing) return respond({ error: "Test pay-as-you-go setup is unavailable." }, 503);
  if (request.headers.get("origin") !== appOrigin()) return respond({ error: "Invalid setup request." }, 403);
  const session = await sessionUser();
  if (!session) return respond({ error: "Sign in before starting setup." }, 401);

  let body: Record<string, unknown>;
  try {
    body = stripeObject(await request.json());
  } catch {
    return respond({ error: "Invalid setup request." }, 400);
  }
  const { companyId, requestId, consent, limitMinor, periodDays } = body;
  if (!isStripeBillingUuid(companyId) || !isStripeBillingUuid(requestId) || consent !== true || periodDays !== 30
    || typeof limitMinor !== "number" || !Number.isInteger(limitMinor) || limitMinor < 100 || limitMinor > 100000) {
    return respond({ error: "Confirm consent, a GBP limit and the 30-day test period." }, 400);
  }

  const quote = await session.client.rpc("prepare_stripe_test_payg", {
    p_company_id: companyId, p_request_id: requestId, p_limit_minor: limitMinor, p_period_days: periodDays, p_consent: consent,
  });
  if (quote.error || !quote.data) {
    if (quote.error?.code === "42501") return respond({ error: "Company administrator access is required." }, 403);
    return respond({ error: "A test setup or billing period may already be active." }, 409);
  }
  const intent = quote.data as StripeTestPaygQuote;
  if (!isStripeBillingUuid(intent.id) || intent.company_id !== companyId || intent.limit_minor !== limitMinor
    || intent.period_days !== periodDays) return respond({ error: "The setup quote is unavailable." }, 409);

  try {
    const lookup = await billing.client.rpc("stripe_test_payg_customer", { p_id: intent.id });
    if (lookup.error || (lookup.data !== null && !stripeReference(lookup.data, "cus_"))) {
      return respond({ error: "The test billing account is unavailable." }, 503);
    }
    const checkout = await createStripeTestPaygSession(billing.config, intent, lookup.data as string | null);
    const binding = await billing.client.rpc("bind_stripe_test_payg_setup", {
      p_id: intent.id, p_customer_id: checkout.customerId, p_session_id: checkout.id,
    });
    if (binding.error || binding.data !== true) return respond({ error: "Test setup could not be started." }, 503);
    return respond({ url: checkout.url }, 200);
  } catch {
    return respond({ error: "Stripe test setup is temporarily unavailable." }, 503);
  }
}
