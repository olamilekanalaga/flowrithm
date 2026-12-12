import { createHmac, timingSafeEqual } from "node:crypto";

type Row = Record<string, unknown>;
export type StripeCheckoutKind = "core" | "ai_package";
export type StripeCheckoutIntent = {
  id: string;
  company_id: string;
  kind: StripeCheckoutKind;
  amount_minor: number;
  currency: "gbp";
  price_id: string;
};
type PaymentEvent = {
  kind: "checkout_expired" | "package_paid" | "core_paid" | "core_failed" | "core_cancelled";
  intent_id: string;
  event_id: string;
  occurred_at: string;
  session_id?: string;
  payment_id?: string;
  subscription_id?: string;
  customer_id?: string;
  invoice_id?: string;
  price_id?: string;
  currency?: string;
  amount_minor?: number;
  period_start?: string;
  period_end?: string;
};

export const isStripeBillingUuid = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

export function stripeObject(value: unknown): Row {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
}

export function stripeReference(value: unknown, prefix: string) {
  const id = typeof value === "string" ? value : stripeObject(value).id;
  return typeof id === "string" && id.startsWith(prefix) && /^[A-Za-z0-9_]{8,220}$/.test(id)
    ? id
    : null;
}

function stripeTimestamp(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 4_102_444_800
    ? new Date(value * 1_000).toISOString()
    : null;
}

function amount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
}

// Stripe signs the exact bytes of the request with the timestamp from Stripe-Signature.
export function verifyStripeTestEvent(body: Uint8Array, header: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  const fields = header.split(",").map(part => part.trim().split("=", 2));
  const timestamps = fields.filter(([name]) => name === "t");
  const timestamp = timestamps[0]?.[1];
  if (timestamps.length !== 1 || !timestamp || !/^[0-9]{1,12}$/.test(timestamp)
    || Math.abs(nowSeconds - Number(timestamp)) > 300) return null;
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(body).digest();
  const valid = fields.some(([name, digest]) =>
    name === "v1" && /^[a-f0-9]{64}$/i.test(digest ?? "") && timingSafeEqual(expected, Buffer.from(digest, "hex"))
  );
  if (!valid) return null;

  try {
    const event = stripeObject(JSON.parse(Buffer.from(body).toString("utf8")));
    return event.livemode === false ? event : null;
  } catch {
    return null;
  }
}

export function normalizeStripeTestEvent(event: Row): PaymentEvent | null {
  const eventId = stripeReference(event.id, "evt_");
  const occurredAt = stripeTimestamp(event.created);
  const object = stripeObject(stripeObject(event.data).object);
  if (!eventId || !occurredAt || object.livemode !== false) return null;

  if (event.type === "checkout.session.expired" || event.type === "checkout.session.completed"
    || event.type === "checkout.session.async_payment_succeeded") {
    const intentId = stripeObject(object.metadata).flowgrithm_intent;
    const sessionId = stripeReference(object.id, "cs_test_");
    if (!isStripeBillingUuid(intentId) || !sessionId) return null;
    const common = { intent_id: intentId, event_id: eventId, occurred_at: occurredAt, session_id: sessionId };
    if (event.type === "checkout.session.expired") return { ...common, kind: "checkout_expired" };
    const paymentId = stripeReference(object.payment_intent, "pi_");
    const amountMinor = amount(object.amount_total);
    if (object.mode !== "payment" || object.payment_status !== "paid" || object.currency !== "gbp"
      || !paymentId || !amountMinor) return null;
    return { ...common, kind: "package_paid", payment_id: paymentId, amount_minor: amountMinor, currency: "gbp" };
  }

  if (event.type === "customer.subscription.deleted") {
    const intentId = stripeObject(object.metadata).flowgrithm_intent;
    const subscriptionId = stripeReference(object.id, "sub_");
    const customerId = stripeReference(object.customer, "cus_");
    if (!isStripeBillingUuid(intentId) || !subscriptionId || !customerId || object.status !== "canceled") return null;
    return { kind: "core_cancelled", intent_id: intentId, event_id: eventId, occurred_at: occurredAt,
      subscription_id: subscriptionId, customer_id: customerId };
  }

  if (event.type !== "invoice.payment_succeeded" && event.type !== "invoice.payment_failed") return null;
  if (object.billing_reason !== "subscription_create" && object.billing_reason !== "subscription_cycle") return null;

  // Read Stripe's current invoice shape and its previous webhook schema.
  const subscription = stripeObject(stripeObject(object.parent).subscription_details ?? object.subscription_details);
  const intentId = stripeObject(subscription.metadata).flowgrithm_intent;
  const subscriptionId = stripeReference(subscription.subscription ?? object.subscription, "sub_");
  const invoiceId = stripeReference(object.id, "in_");
  const customerId = stripeReference(object.customer, "cus_");
  const lines = stripeObject(object.lines);
  const line = stripeObject(Array.isArray(lines.data) && lines.data.length === 1 ? lines.data[0] : null);
  const priceId = stripeReference(stripeObject(stripeObject(line.pricing).price_details).price ?? line.price, "price_");
  const period = stripeObject(line.period);
  const periodStart = stripeTimestamp(period.start);
  const periodEnd = stripeTimestamp(period.end);
  const paid = event.type === "invoice.payment_succeeded";
  const amountMinor = amount(paid ? object.amount_paid : object.amount_due);
  if (!isStripeBillingUuid(intentId) || !subscriptionId || !invoiceId || !customerId || !priceId
    || lines.has_more !== false || line.quantity !== 1 || !periodStart || !periodEnd || periodEnd <= periodStart
    || !amountMinor || object.currency !== "gbp" || (paid && (object.status !== "paid" || object.paid_out_of_band === true))) return null;
  return {
    kind: paid ? "core_paid" : "core_failed", intent_id: intentId, event_id: eventId, occurred_at: occurredAt,
    subscription_id: subscriptionId, invoice_id: invoiceId, customer_id: customerId,
    price_id: priceId, amount_minor: amountMinor, currency: "gbp", period_start: periodStart, period_end: periodEnd,
  };
}

export function stripeTestPriceMatches(value: unknown, intent: StripeCheckoutIntent) {
  const price = stripeObject(value);
  const recurring = stripeObject(price.recurring);
  return price.id === intent.price_id && price.active === true && price.livemode === false &&
    price.currency === intent.currency && price.unit_amount === intent.amount_minor &&
    (intent.kind === "core"
      ? price.type === "recurring" && recurring.interval === "month" && recurring.interval_count === 1 && recurring.usage_type === "licensed"
      : price.type === "one_time");
}

export type StripeTestPaygQuote = {
  id: string;
  company_id: string;
  limit_minor: number;
  period_days: 30;
};

export type StripeTestPaygEvent = {
  id: string;
  event_id: string;
  session_id: string;
  customer_id: string;
  occurred_at: string;
} & ({ kind: "expired" } | { kind: "completed"; setup_intent_id: string });

export function normalizeStripeTestPaygEvent(event: Row): StripeTestPaygEvent | null {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.expired") return null;
  const object = stripeObject(stripeObject(event.data).object);
  const id = stripeObject(object.metadata).flowgrithm_payg_intent;
  const eventId = stripeReference(event.id, "evt_");
  const sessionId = stripeReference(object.id, "cs_test_");
  const customerId = stripeReference(object.customer, "cus_");
  const occurredAt = stripeTimestamp(event.created);
  if (!isStripeBillingUuid(id) || !eventId || !sessionId || !customerId || !occurredAt
    || object.mode !== "setup" || object.livemode !== false) return null;

  const shared = { id, event_id: eventId, session_id: sessionId, customer_id: customerId, occurred_at: occurredAt };
  if (event.type === "checkout.session.expired" && object.status === "expired") return { ...shared, kind: "expired" };
  const setupIntentId = stripeReference(object.setup_intent, "seti_");
  return event.type === "checkout.session.completed" && object.status === "complete" && setupIntentId
    ? { ...shared, kind: "completed", setup_intent_id: setupIntentId }
    : null;
}

export function stripeTestPaygPaymentMethod(value: unknown, event: Extract<StripeTestPaygEvent, { kind: "completed" }>, now = new Date()) {
  const setup = stripeObject(value);
  const method = stripeObject(setup.payment_method);
  const methodId = stripeReference(method.id, "pm_");
  const card = stripeObject(method.card);
  if (setup.id !== event.setup_intent_id || setup.livemode !== false || setup.status !== "succeeded"
    || setup.usage !== "off_session" || stripeReference(setup.customer, "cus_") !== event.customer_id
    || stripeObject(setup.metadata).flowgrithm_payg_intent !== event.id || !methodId
    || method.livemode !== false || method.type !== "card" || stripeReference(method.customer, "cus_") !== event.customer_id
    || typeof card.exp_month !== "number" || !Number.isInteger(card.exp_month) || card.exp_month < 1 || card.exp_month > 12
    || typeof card.exp_year !== "number" || !Number.isInteger(card.exp_year) || card.exp_year < now.getUTCFullYear()
    || (card.exp_year === now.getUTCFullYear() && card.exp_month < now.getUTCMonth() + 1)) return null;
  return methodId;
}
