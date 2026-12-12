type JsonRecord = Record<string, unknown>;

export function asRecord(value: unknown): JsonRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonRecord : null;
}

export function recordRows(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(row => {
    const record = asRecord(row);
    return record ? [record] : [];
  });
}

export function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function integer(value: unknown): bigint | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^-?\d{1,40}$/.test(value)) return BigInt(value);
  return null;
}

export function scaled(value: unknown, places: number, minDigits = 0): string {
  const amount = integer(value);
  if (amount === null) return "Unavailable";
  const magnitude = amount < 0 ? -amount : amount;
  const scale = BigInt(10 ** places);
  const whole = (magnitude / scale).toLocaleString("en-GB");
  const fraction = (magnitude % scale).toString().padStart(places, "0").replace(/0+$/, "").padEnd(minDigits, "0");
  return (amount < 0 ? "-" : "") + whole + (fraction ? "." + fraction : "");
}

export function money(value: unknown, currency = "GBP", places = 6): string {
  const rendered = scaled(value, places, 2);
  if (rendered === "Unavailable") return rendered;
  const symbol = currency.toUpperCase() === "GBP" ? "£" : currency.toUpperCase() + " ";
  return rendered.startsWith("-") ? "-" + symbol + rendered.slice(1) : symbol + rendered;
}

export function percent(value: unknown): string {
  const rendered = scaled(value, 2);
  return rendered === "Unavailable" ? rendered : rendered + "%";
}

export function parseFixedDecimal(value: string, places: number, maximum: bigint): string | null {
  const match = /^(\d{1,12})(?:\.(\d{1,9}))?$/.exec(value.trim());
  if (!match || (match[2]?.length ?? 0) > places) return null;
  const number = BigInt(match[1] + (match[2] ?? "").padEnd(places, "0"));
  return number <= maximum ? number.toString() : null;
}

export function exactDay(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00.000Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? value : null;
}

const dayMs = 86_400_000;

function addDays(day: string, count: number): string {
  return new Date(Date.parse(day + "T00:00:00.000Z") + count * dayMs).toISOString().slice(0, 10);
}

export function validCompany(value: unknown): string | null {
  return typeof value === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value) ? value : null;
}

export type OwnerBillingFilter = {
  companyId: string | null;
  from: string;
  to: string;
  today: string;
};

export function ownerBillingFilter(input: { company?: unknown; from?: unknown; to?: unknown }, now = new Date()): OwnerBillingFilter {
  const today = now.toISOString().slice(0, 10);
  const month = today.slice(0, 8) + "01";
  const from = exactDay(input.from) ?? month;
  const requestedTo = exactDay(input.to) ?? today;
  const to = requestedTo > today ? today : requestedTo;
  return {
    companyId: validCompany(input.company),
    from: from <= to ? from : month,
    to: from <= to ? to : today,
    today,
  };
}

export type WalletForecast =
  | { status: "unavailable"; reason: string }
  | {
      status: "estimated";
      days: number;
      from: string;
      through: string;
      averageChargeMicros: string;
      projectedThirtyDayChargeMicros: string;
      projectedThirtyDayCreditMicros: string;
      projectedCreditShortfallMicros: string;
      estimatedDepletion: string | null;
    };

export type WalletForecastData = {
  balanceCreditMicros: unknown;
  billingMode: unknown;
  today: string;
  daily: JsonRecord[];
};

const minimumForecastDays = 14;

export function forecastOwnerWallet(data: WalletForecastData): WalletForecast {
  if (data.billingMode !== "prepaid") {
    return { status: "unavailable", reason: "Select a company with an active prepaid wallet." };
  }
  const today = exactDay(data.today);
  const balance = integer(data.balanceCreditMicros);
  if (!today || balance === null || balance < 0) {
    return { status: "unavailable", reason: "The current wallet balance is unavailable." };
  }
  const from = addDays(today, -minimumForecastDays);
  const through = addDays(today, -1);
  const days = new Map<string, { charge: bigint; credits: bigint }>();
  for (const item of data.daily) {
    const day = exactDay(item.day);
    if (!day || day < from || day > through || item.complete !== true) continue;
    const charge = integer(item.customer_charge_micros);
    const credits = integer(item.prepaid_credit_micros);
    if (charge === null || charge < 0 || credits === null || credits < 0 || days.has(day)) {
      return { status: "unavailable", reason: "Complete, uniquely recorded daily usage is required." };
    }
    days.set(day, { charge, credits });
  }
  if (days.size < minimumForecastDays) {
    return { status: "unavailable", reason: "A forecast needs 14 complete days of wallet usage ending yesterday." };
  }
  const consumption = [...days.values()].reduce((sum, day) => sum + day.credits, BigInt(0));
  if (consumption === BigInt(0)) {
    return { status: "unavailable", reason: "There is no measured prepaid credit use in the last 14 complete days." };
  }
  const earned = [...days.values()].reduce((sum, day) => sum + day.charge, BigInt(0));
  const window = BigInt(minimumForecastDays);
  const expectedDays = (balance * window + consumption - BigInt(1)) / consumption;
  const projectedCredits = consumption * BigInt(30) / window;
  // Extreme estimates are unsuitable for a reviewable operational date.
  const estimatedDepletion = expectedDays <= BigInt(365) ? addDays(today, Number(expectedDays)) : null;
  return {
    status: "estimated",
    days: minimumForecastDays,
    from,
    through,
    averageChargeMicros: (earned / window).toString(),
    projectedThirtyDayChargeMicros: (earned * BigInt(30) / window).toString(),
    projectedThirtyDayCreditMicros: projectedCredits.toString(),
    projectedCreditShortfallMicros: (projectedCredits > balance ? projectedCredits - balance : BigInt(0)).toString(),
    estimatedDepletion,
  };
}
