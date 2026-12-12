import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  normalizeStripeTestEvent, normalizeStripeTestPaygEvent, stripeTestPaygPaymentMethod, stripeTestPriceMatches, verifyStripeTestEvent,
} from "../src/lib/saas/stripe-test-protocol.ts";

const now = 1_800_000_000;
const secret = "test_fixture_no_external_secret";
const intent = "bb000000-0000-4000-8000-000000000001";
const metadata = { flowgrithm_intent: intent };
const price = "price_testFixture";
const pkg = {
  id: "evt_testPackage",
  created: now,
  type: "checkout.session.completed",
  livemode: false,
  data: { object: {
    id: "cs_test_Fixture", livemode: false, metadata, mode: "payment", payment_status: "paid",
    payment_intent: "pi_testFixture", amount_total: 2500, currency: "gbp",
  } },
};
const sign = (event, at = now) => {
  const raw = Buffer.from(JSON.stringify(event));
  const signature = createHmac("sha256", secret).update(at + ".").update(raw).digest("hex");
  return { raw, signature: "t=" + at + ",v1=" + signature };
};

const signed = sign(pkg);
assert.deepEqual(verifyStripeTestEvent(signed.raw, signed.signature, secret, now), pkg);
assert.equal(verifyStripeTestEvent(signed.raw, signed.signature, "incorrect", now), null);
assert.equal(verifyStripeTestEvent(Buffer.concat([signed.raw, Buffer.from(" ")]), signed.signature, secret, now), null);
assert.equal(verifyStripeTestEvent(signed.raw, signed.signature, secret, now - 301), null);
assert.equal(verifyStripeTestEvent(signed.raw, signed.signature, secret, now + 301), null);
assert.equal(verifyStripeTestEvent(signed.raw, signed.signature + ",t=" + now, secret, now), null);
const live = sign({ ...pkg, livemode: true });
assert.equal(verifyStripeTestEvent(live.raw, live.signature, secret, now), null);
assert.equal(normalizeStripeTestEvent(pkg)?.kind, "package_paid");
assert.equal(normalizeStripeTestEvent(pkg)?.amount_minor, 2500);
const unpaid = structuredClone(pkg);
unpaid.data.object.payment_status = "unpaid";
assert.equal(normalizeStripeTestEvent(unpaid), null);
assert.equal(normalizeStripeTestEvent({ ...pkg, type: "checkout.session.expired" })?.kind, "checkout_expired");

const core = {
  id: "evt_testRenewal", created: now, livemode: false, type: "invoice.payment_succeeded",
  data: { object: {
    id: "in_testFixture", customer: "cus_testFixture", livemode: false, currency: "gbp",
    billing_reason: "subscription_cycle", status: "paid", amount_paid: 2500,
    parent: { subscription_details: { subscription: "sub_testFixture", metadata } },
    lines: { has_more: false, data: [{
      quantity: 1, pricing: { price_details: { price } }, period: { start: now, end: now + 2_592_000 },
    }] },
  } },
};
assert.equal(normalizeStripeTestEvent(core)?.kind, "core_paid");
assert.equal(normalizeStripeTestEvent(core)?.price_id, price);
const wrongSubscription = structuredClone(core);
wrongSubscription.data.object.lines.data[0].quantity = 2;
assert.equal(normalizeStripeTestEvent(wrongSubscription), null);
const outOfBand = structuredClone(core);
outOfBand.data.object.paid_out_of_band = true;
assert.equal(normalizeStripeTestEvent(outOfBand), null);
const failure = structuredClone(core);
failure.type = "invoice.payment_failed";
failure.data.object.status = "open";
failure.data.object.amount_due = 2500;
assert.equal(normalizeStripeTestEvent(failure)?.kind, "core_failed");

const quote = { id: intent, kind: "core", currency: "gbp", amount_minor: 2500, price_id: price };
const recurring = { interval: "month", interval_count: 1, usage_type: "licensed" };
const stripePrice = { id: price, active: true, livemode: false, currency: "gbp", unit_amount: 2500, type: "recurring", recurring };
assert.equal(stripeTestPriceMatches(stripePrice, quote), true);
assert.equal(stripeTestPriceMatches({ ...stripePrice, livemode: true }, quote), false);
assert.equal(stripeTestPriceMatches({ ...stripePrice, unit_amount: 5000 }, quote), false);
assert.equal(stripeTestPriceMatches({ ...stripePrice, recurring: { ...recurring, interval: "year" } }, quote), false);
assert.equal(stripeTestPriceMatches({ ...stripePrice, type: "one_time", recurring: null }, { ...quote, kind: "ai_package" }), true);
console.log("Stripe test signing, object validation and price checks passed.");

const setupCheckout = {
  id: "evt_testSetup", created: now, livemode: false, type: "checkout.session.completed",
  data: { object: {
    id: "cs_test_PaygSetup", customer: "cus_testCompany", setup_intent: "seti_testCompany",
    livemode: false, mode: "setup", status: "complete", metadata: { flowgrithm_payg_intent: intent },
  } },
};
const setupEvent = normalizeStripeTestPaygEvent(setupCheckout);
assert.equal(setupEvent?.kind, "completed");
assert.equal(normalizeStripeTestEvent(setupCheckout), null);
const setupIntent = {
  id: "seti_testCompany", customer: "cus_testCompany", livemode: false, status: "succeeded", usage: "off_session",
  metadata: { flowgrithm_payg_intent: intent },
  payment_method: { id: "pm_testCompany", customer: "cus_testCompany", livemode: false,
    type: "card", card: { exp_month: 12, exp_year: 2039 } },
};
const verifyBy = new Date(now * 1_000);
assert.equal(stripeTestPaygPaymentMethod(setupIntent, setupEvent, verifyBy), "pm_testCompany");
assert.equal(stripeTestPaygPaymentMethod({ ...setupIntent, status: "requires_payment_method" }, setupEvent, verifyBy), null);
assert.equal(stripeTestPaygPaymentMethod({ ...setupIntent, usage: "on_session" }, setupEvent, verifyBy), null);
assert.equal(stripeTestPaygPaymentMethod({ ...setupIntent, payment_method: "pm_testCompany" }, setupEvent, verifyBy), null);
assert.equal(stripeTestPaygPaymentMethod({
  ...setupIntent, payment_method: { ...setupIntent.payment_method, customer: "cus_anotherCompany" },
}, setupEvent, verifyBy), null);
assert.equal(stripeTestPaygPaymentMethod({
  ...setupIntent, payment_method: { ...setupIntent.payment_method, card: { exp_month: 1, exp_year: 2020 } },
}, setupEvent, verifyBy), null);
assert.equal(stripeTestPaygPaymentMethod({
  ...setupIntent, payment_method: { ...setupIntent.payment_method, livemode: true },
}, setupEvent, verifyBy), null);
console.log("Stripe test PAYG setup and reusable payment method checks passed.");
