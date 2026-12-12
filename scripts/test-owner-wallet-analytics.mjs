import assert from "node:assert/strict";
import {
  forecastOwnerWallet, money, ownerBillingFilter, parseFixedDecimal, percent, recordRows,
} from "../src/features/saas/owner-ai-billing-data.ts";

const today = "2026-12-15";
const daily = Array.from({ length: 14 }, (_, index) => ({
  day: "2026-12-" + String(index + 1).padStart(2, "0"),
  complete: true,
  customer_charge_micros: "20000",
  prepaid_credit_micros: "2000000",
}));
const forecastData = { billingMode: "prepaid", balanceCreditMicros: "14000000", today, daily };
assert.deepEqual(forecastOwnerWallet(forecastData), {
  status: "estimated", days: 14, from: "2026-12-01", through: "2026-12-14",
  averageChargeMicros: "20000", projectedThirtyDayChargeMicros: "600000",
  projectedThirtyDayCreditMicros: "60000000", projectedCreditShortfallMicros: "46000000",
  estimatedDepletion: "2026-12-22",
});

for (const incomplete of [
  { daily: daily.slice(1) },
  { daily: [{ ...daily[0], complete: false }, ...daily.slice(1)] },
  { daily: [...daily, daily[0]] },
  { daily: daily.map(day => ({ ...day, prepaid_credit_micros: "0" })) },
  { billingMode: "payg" },
  { balanceCreditMicros: null },
]) {
  assert.equal(forecastOwnerWallet({ ...forecastData, ...incomplete }).status, "unavailable");
}

assert.equal(money("20000"), "£0.02");
assert.equal(money("9007199254740993"), "£9,007,199,254.740993");
assert.equal(money("-1"), "-£0.000001");
assert.equal(money(null), "Unavailable");
assert.equal(percent("5000"), "50%");
assert.equal(parseFixedDecimal("0.000001", 6, BigInt("1000000000000")), "1");
assert.equal(parseFixedDecimal("0.0000001", 6, BigInt("1000000000000")), null);
assert.deepEqual(recordRows(["not a record", null, { day: today }]), [{ day: today }]);
assert.deepEqual(ownerBillingFilter({ from: "2026-12-99", to: "2027-01-01" }, new Date(today + "T17:00:00Z")), {
  companyId: null, from: "2026-12-01", to: today, today,
});
console.log("Owner wallet analytics: exact financial values and limited forecasts passed.");
