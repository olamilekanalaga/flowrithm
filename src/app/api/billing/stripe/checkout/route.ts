import { sessionUser } from "@/lib/saas/access";
import { appOrigin } from "@/lib/saas/config";
import { createStripeTestSession, stripeTestBilling } from "@/lib/saas/stripe-test";
import { isStripeBillingUuid, stripeObject, type StripeCheckoutIntent } from "@/lib/saas/stripe-test-protocol";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const noStore = { "Cache-Control": "no-store" };
  const respond = (body: Record<string, string>, status: number) => Response.json(body, { status, headers: noStore });

  const billing = stripeTestBilling();
  if (!billing) return respond({ error: "Test checkout is unavailable." }, 503);
  if (request.headers.get("origin") !== appOrigin()) return respond({ error: "Invalid checkout request." }, 403);
  const session = await sessionUser();
  if (!session) return respond({ error: "Sign in before starting checkout." }, 401);

  let body: Record<string, unknown>;
  try {
    body = stripeObject(await request.json());
  } catch {
    return respond({ error: "Invalid checkout request." }, 400);
  }
  const { companyId, projectId, requestId, kind } = body;
  if (!isStripeBillingUuid(companyId) || !isStripeBillingUuid(requestId) ||
    (kind !== "core" && kind !== "ai_package") ||
    (kind === "core" ? !isStripeBillingUuid(projectId) : projectId != null)) {
    return respond({ error: "Invalid checkout request." }, 400);
  }

  const priceId = kind === "core" ? billing.config.corePrice : billing.config.packagePrice;
  const { data, error } = await session.client.rpc("prepare_stripe_test_checkout", {
    p_company_id: companyId, p_project_id: projectId ?? null, p_kind: kind, p_request_id: requestId, p_price_id: priceId,
  });
  if (error || !data) {
    if (error?.code === "42501") return respond({ error: "Company administrator access is required." }, 403);
    return respond({ error: "A test checkout could not be started." }, 409);
  }
  const intent = data as StripeCheckoutIntent;
  if (!isStripeBillingUuid(intent.id) || intent.company_id !== companyId || intent.kind !== kind || intent.price_id !== priceId ||
    intent.currency !== "gbp" || !Number.isSafeInteger(intent.amount_minor) || intent.amount_minor <= 0) {
    return respond({ error: "The checkout quote is unavailable." }, 409);
  }

  try {
    const checkout = await createStripeTestSession(billing.config, intent);
    const binding = await billing.client.rpc("bind_stripe_test_checkout", {
      p_intent_id: intent.id, p_session_id: checkout.id,
    });
    if (binding.error || binding.data !== true) return respond({ error: "A test checkout could not be started." }, 503);
    return respond({ url: checkout.url }, 200);
  } catch {
    return respond({ error: "Stripe test checkout is temporarily unavailable." }, 503);
  }
}
