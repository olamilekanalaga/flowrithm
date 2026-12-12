import { stripeTestBilling, verifyStripeTestPaygPaymentMethod } from "@/lib/saas/stripe-test";
import { normalizeStripeTestEvent, normalizeStripeTestPaygEvent, verifyStripeTestEvent } from "@/lib/saas/stripe-test-protocol";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const billing = stripeTestBilling();
  if (!billing) return new Response(null, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  const sizeLimit = 1024 * 1024;
  if (!signature || signature.length > 4096) return new Response(null, { status: 400 });
  if (Number(request.headers.get("content-length")) > sizeLimit) return new Response(null, { status: 413 });

  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > sizeLimit) return new Response(null, { status: 413 });
  const event = verifyStripeTestEvent(raw, signature, billing.config.webhookSecret);
  if (!event) return new Response(null, { status: 400 });

  const setup = normalizeStripeTestPaygEvent(event);
  if (setup) {
    const status = await billing.client.rpc("stripe_test_payg_setup_status", {
      p_id: setup.id, p_session_id: setup.session_id, p_customer_id: setup.customer_id,
    });
    if (status.error) return new Response(null, { status: 503 });
    if (status.data !== "pending") return new Response(null, { status: status.data ? 204 : 400 });

    let paymentMethod: string | null = null;
    if (setup.kind === "completed") {
      try {
        paymentMethod = await verifyStripeTestPaygPaymentMethod(billing.config, setup);
      } catch {
        return new Response(null, { status: 503 });
      }
      if (!paymentMethod) return new Response(null, { status: 400 });
    }
    const result = await billing.client.rpc("apply_stripe_test_payg_setup", {
      p_event: { ...setup, payment_method_id: paymentMethod },
    });
    if (result.error) return new Response(null, {
      status: result.error.code === "22023" || result.error.code === "42501" ? 400 : 503,
    });
    return new Response(null, { status: 204 });
  }

  const payment = normalizeStripeTestEvent(event);
  if (!payment) return new Response(null, { status: 204 });
  const { error } = await billing.client.rpc("apply_stripe_test_billing_event", { p_event: payment });
  if (error) return new Response(null, { status: error.code === "22023" || error.code === "42501" ? 400 : 503 });
  return new Response(null, { status: 204 });
}
