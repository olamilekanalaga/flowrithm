import "server-only";

import { createClient } from "@supabase/supabase-js";
import { appOrigin, supabaseConfig } from "./config";
import {
  stripeObject, stripeReference, stripeTestPaygPaymentMethod, stripeTestPriceMatches,
  type StripeCheckoutIntent, type StripeTestPaygEvent, type StripeTestPaygQuote,
} from "./stripe-test-protocol";

function stripeTestBillingConfig() {
  if (process.env.STRIPE_TEST_ENABLED !== "true" || process.env.VERCEL_ENV === "production") return null;
  const secret = process.env.STRIPE_TEST_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET;
  const corePrice = process.env.STRIPE_TEST_CORE_PRICE_ID;
  const packagePrice = process.env.STRIPE_TEST_AI_PACKAGE_PRICE_ID;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const database = supabaseConfig();
  if (!secret || !/^(sk|rk)_test_[A-Za-z0-9]+$/.test(secret) || !webhookSecret?.startsWith("whsec_")
    || !corePrice || !stripeReference(corePrice, "price_") || !packagePrice || !stripeReference(packagePrice, "price_")
    || !serviceKey || !database || database.url.replace(/\/$/, "") !== process.env.STRIPE_TEST_ISOLATED_SUPABASE_URL?.replace(/\/$/, "")) {
    return null;
  }
  return { secret, webhookSecret, corePrice, packagePrice, serviceKey, url: database.url };
}

export function stripeTestBillingConfigured() {
  return stripeTestBillingConfig() !== null;
}

export function stripeTestBilling() {
  const config = stripeTestBillingConfig();
  if (!config) return null;
  return {
    config,
    client: createClient(config.url, config.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}

type StripeTestConfig = NonNullable<ReturnType<typeof stripeTestBillingConfig>>;

async function stripeTestRequest(config: StripeTestConfig, path: string, options: RequestInit = {}) {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + config.secret,
      "Stripe-Version": "2025-03-31.basil",
      ...options.headers,
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Stripe test request failed.");
  return stripeObject(await response.json());
}

export async function createStripeTestSession(config: StripeTestConfig, intent: StripeCheckoutIntent) {
  const price = await stripeTestRequest(config, "prices/" + encodeURIComponent(intent.price_id));
  if (!stripeTestPriceMatches(price, intent)) throw new Error("Stripe test price does not match the quote.");

  const returnPath = intent.kind === "core" ? "/app/billing" : "/app/billing/ai";
  const returnUrl = new URL(returnPath, appOrigin());
  returnUrl.searchParams.set("company", intent.company_id);
  returnUrl.searchParams.set("checkout", "pending");
  const successUrl = returnUrl.toString();
  returnUrl.searchParams.set("checkout", "cancelled");
  const parameters = new URLSearchParams({
    mode: intent.kind === "core" ? "subscription" : "payment",
    success_url: successUrl,
    cancel_url: returnUrl.toString(),
    client_reference_id: intent.id,
    "metadata[flowgrithm_intent]": intent.id,
    "line_items[0][price]": intent.price_id,
    "line_items[0][quantity]": "1",
  });
  if (intent.kind === "core") parameters.set("subscription_data[metadata][flowgrithm_intent]", intent.id);
  const session = await stripeTestRequest(config, "checkout/sessions", {
    method: "POST",
    body: parameters,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": "flowgrithm-test-checkout:" + intent.id,
    },
  });
  const id = stripeReference(session.id, "cs_test_");
  const url = typeof session.url === "string" ? new URL(session.url) : null;
  if (!id || !url || url.origin !== "https://checkout.stripe.com" || url.username || url.password
    || session.livemode !== false || session.currency !== intent.currency || session.amount_total !== intent.amount_minor) {
    throw new Error("Stripe test session did not match the quote.");
  }
  return { id, url: url.toString() };
}

export async function createStripeTestPaygSession(
  config: StripeTestConfig, intent: StripeTestPaygQuote, existingCustomer: string | null,
) {
  let customerId = existingCustomer;
  if (!customerId) {
    const customer = await stripeTestRequest(config, "customers", {
      method: "POST",
      body: new URLSearchParams({ "metadata[flowgrithm_company]": intent.company_id }),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": "flowgrithm-test-payg-customer:" + intent.company_id,
      },
    });
    customerId = stripeReference(customer.id, "cus_");
    if (!customerId || customer.livemode !== false || stripeObject(customer.metadata).flowgrithm_company !== intent.company_id) {
      throw new Error("Stripe test customer is unavailable.");
    }
  }

  const returnUrl = new URL("/app/billing/ai", appOrigin());
  returnUrl.searchParams.set("company", intent.company_id);
  returnUrl.searchParams.set("payg", "pending");
  const successUrl = returnUrl.toString();
  returnUrl.searchParams.set("payg", "cancelled");
  const checkout = await stripeTestRequest(config, "checkout/sessions", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": "flowgrithm-test-payg-checkout:" + intent.id,
    },
    body: new URLSearchParams({
      mode: "setup",
      currency: "gbp",
      customer: customerId,
      "payment_method_types[0]": "card",
      "metadata[flowgrithm_payg_intent]": intent.id,
      "setup_intent_data[metadata][flowgrithm_payg_intent]": intent.id,
      client_reference_id: intent.id,
      success_url: successUrl,
      cancel_url: returnUrl.toString(),
    }),
  });
  const id = stripeReference(checkout.id, "cs_test_");
  const url = typeof checkout.url === "string" ? new URL(checkout.url) : null;
  if (!id || !url || url.origin !== "https://checkout.stripe.com" || url.username || url.password
    || checkout.livemode !== false || checkout.mode !== "setup" || stripeReference(checkout.customer, "cus_") !== customerId) {
    throw new Error("Stripe test setup does not match the consent.");
  }
  return { id, customerId, url: url.toString() };
}

export async function verifyStripeTestPaygPaymentMethod(
  config: StripeTestConfig, event: Extract<StripeTestPaygEvent, { kind: "completed" }>,
) {
  const query = new URLSearchParams({ "expand[]": "payment_method" });
  const setup = await stripeTestRequest(config, "setup_intents/" + encodeURIComponent(event.setup_intent_id) + "?" + query);
  return stripeTestPaygPaymentMethod(setup, event);
}
