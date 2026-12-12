export type BillableBasis = 1 | 1_000 | 1_000_000;
export type ToolRate = Readonly<{ usdMicros: bigint; perUnits: BillableBasis }>;

export type AiModelPrice = Readonly<{
  inputUsdMicrosPerMillion: bigint;
  cachedInputUsdMicrosPerMillion: bigint | null;
  outputUsdMicrosPerMillion: bigint;
  reasoningUsdMicrosPerMillion: bigint | null;
  toolRates: Readonly<Record<string, ToolRate>>;
}>;

export type AiUsageQuantities = Readonly<{
  inputTokens: bigint;
  cachedInputTokens: bigint | null;
  outputTokens: bigint;
  reasoningOutputTokens: bigint | null;
  tools: Readonly<Record<string, bigint>>;
}>;

export type AiUsageUpperBound = Readonly<{
  inputTokens: bigint;
  outputTokens: bigint;
  tools: Readonly<Record<string, bigint>>;
}>;

export type AiWalletPricing = Readonly<{
  markupBps: bigint;
  creditsPerGbp: bigint;
}>;

export type AiProviderEconomicCost = Readonly<{
  providerUsdPicos: bigint;
  providerGbpZeptos: bigint;
  providerUsdMicros: bigint;
  providerGbpMicros: bigint;
}>;

export type AiRequestBill = AiProviderEconomicCost & Readonly<{
  markedUpGbpMicros: bigint;
  chargedCreditMicros: bigint;
  chargedGbpMicros: bigint;
  grossContributionGbpMicros: bigint;
}>;

const tokensPerRate = BigInt(1_000_000);
const picosPerMicrousd = BigInt(1_000_000);
const nanosPerGbp = BigInt(1_000_000_000);
const zeptosPerGbp = BigInt("1000000000000000000000");
const zeptosPerMicrogbp = zeptosPerGbp / tokensPerRate;
const basisPoints = BigInt(10_000);
const maximumValue = BigInt(1_000_000_000_000);
const maximumQuantity = BigInt(1_000_000_000);
const maximumModelCallUsdPicos = maximumValue * picosPerMicrousd;
const maximumModelCallGbpZeptos = maximumValue * zeptosPerMicrogbp;
const toolKeyPattern = /^[a-z][a-z0-9_]{0,63}$/;

type MeteringErrorCode = "invalid_usage" | "missing_usage" | "missing_rate" | "invalid_rate" | "cost_limit";

export class AiMeteringError extends Error {
  readonly code: MeteringErrorCode;

  constructor(code: MeteringErrorCode, message: string) {
    super(message);
    this.name = "AiMeteringError";
    this.code = code;
  }
}

function integer(value: bigint, maximum: bigint, code: "invalid_usage" | "invalid_rate", name: string, minimum = BigInt(0)) {
  if (typeof value !== "bigint" || value < minimum || value > maximum) {
    throw new AiMeteringError(code, name + " is outside the supported range.");
  }
}

function inclusiveSubset(value: bigint | null, total: bigint, tiered: boolean, label: string) {
  if (value === null) {
    if (tiered && total > BigInt(0)) throw new AiMeteringError("missing_usage", label + " needs a reported quantity.");
    return BigInt(0);
  }
  integer(value, total, "invalid_usage", label);
  return value;
}

function halfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < BigInt(0)) return -halfUp(-numerator, denominator);
  return (BigInt(2) * numerator + denominator) / (BigInt(2) * denominator);
}

function ceilPositive(numerator: bigint, denominator: bigint) {
  return (numerator + denominator - BigInt(1)) / denominator;
}

/**
 * USD tariff components are integer microdollars per decimal unit basis.
 * USD picounits and GBP zeptounits retain the entire product through USD/GBP conversion.
 */
export function priceAiProviderUsage(usage: AiUsageQuantities, price: AiModelPrice, gbpPerUsdNanos: bigint): AiProviderEconomicCost {
  integer(usage.inputTokens, maximumQuantity, "invalid_usage", "Input token total");
  integer(usage.outputTokens, maximumQuantity, "invalid_usage", "Output token total");
  integer(price.inputUsdMicrosPerMillion, maximumValue, "invalid_rate", "Input tariff");
  integer(price.outputUsdMicrosPerMillion, maximumValue, "invalid_rate", "Output tariff");
  if (price.cachedInputUsdMicrosPerMillion !== null) integer(price.cachedInputUsdMicrosPerMillion, maximumValue, "invalid_rate", "Cached input tariff");
  if (price.reasoningUsdMicrosPerMillion !== null) integer(price.reasoningUsdMicrosPerMillion, maximumValue, "invalid_rate", "Reasoning output tariff");
  integer(gbpPerUsdNanos, nanosPerGbp * BigInt(100), "invalid_rate", "GBP per USD", BigInt(1));

  const cached = inclusiveSubset(usage.cachedInputTokens, usage.inputTokens, price.cachedInputUsdMicrosPerMillion !== null, "Cached input tokens");
  const reasoning = inclusiveSubset(usage.reasoningOutputTokens, usage.outputTokens, price.reasoningUsdMicrosPerMillion !== null, "Reasoning output tokens");
  if (cached > BigInt(0) && price.cachedInputUsdMicrosPerMillion === null) {
    throw new AiMeteringError("missing_rate", "Cached input has no configured tariff.");
  }

  let providerUsdPicos = (usage.inputTokens - cached) * price.inputUsdMicrosPerMillion
    + cached * (price.cachedInputUsdMicrosPerMillion ?? BigInt(0))
    + (usage.outputTokens - reasoning) * price.outputUsdMicrosPerMillion
    + reasoning * (price.reasoningUsdMicrosPerMillion ?? price.outputUsdMicrosPerMillion);

  for (const [tool, units] of Object.entries(usage.tools)) {
    if (!toolKeyPattern.test(tool)) throw new AiMeteringError("invalid_usage", "Unrecognised billable tool name.");
    integer(units, maximumQuantity, "invalid_usage", "Tool units");
    if (units === BigInt(0)) continue;
    const component = Object.hasOwn(price.toolRates, tool) ? price.toolRates[tool] : undefined;
    if (!component) throw new AiMeteringError("missing_rate", "A billable tool has no configured tariff.");
    integer(component.usdMicros, maximumValue, "invalid_rate", "Tool tariff");
    if (![1, 1_000, 1_000_000].includes(component.perUnits)) throw new AiMeteringError("invalid_rate", "Unsupported tool unit basis.");
    providerUsdPicos += units * component.usdMicros * (picosPerMicrousd / BigInt(component.perUnits));
  }
  if (providerUsdPicos > maximumModelCallUsdPicos) throw new AiMeteringError("cost_limit", "Provider cost exceeds the supported per-call limit.");

  const providerGbpZeptos = providerUsdPicos * gbpPerUsdNanos;
  if (providerGbpZeptos > maximumModelCallGbpZeptos) throw new AiMeteringError("cost_limit", "GBP provider cost exceeds the supported per-call limit.");
  return {
    providerUsdPicos,
    providerGbpZeptos,
    providerUsdMicros: halfUp(providerUsdPicos, picosPerMicrousd),
    providerGbpMicros: halfUp(providerGbpZeptos, zeptosPerMicrogbp),
  };
}

/** Maximum metered quantities must come from request options enforced by the transport. */
export function boundAiProviderCost(usage: AiUsageUpperBound, price: AiModelPrice, gbpPerUsdNanos: bigint) {
  const conservativePrice = {
    ...price,
    inputUsdMicrosPerMillion: price.cachedInputUsdMicrosPerMillion !== null
      && price.cachedInputUsdMicrosPerMillion > price.inputUsdMicrosPerMillion ? price.cachedInputUsdMicrosPerMillion : price.inputUsdMicrosPerMillion,
  };
  const reasoning = price.reasoningUsdMicrosPerMillion !== null
    && price.reasoningUsdMicrosPerMillion > price.outputUsdMicrosPerMillion ? usage.outputTokens : BigInt(0);
  const cost = priceAiProviderUsage({
    ...usage, cachedInputTokens: BigInt(0), reasoningOutputTokens: reasoning,
  }, conservativePrice, gbpPerUsdNanos);

  return { ...cost, maximumProviderGbpMicros: ceilPositive(cost.providerGbpZeptos, zeptosPerMicrogbp) };
}

export function boundAiProviderCalls(calls: readonly { usage: AiUsageUpperBound; price: AiModelPrice; gbpPerUsdNanos: bigint }[]) {
  if (calls.length > 20) throw new AiMeteringError("cost_limit", "This request exceeds the supported provider call count.");
  const callBounds = calls.map(call => boundAiProviderCost(call.usage, call.price, call.gbpPerUsdNanos));
  // Individual claim ceilings are whole micropounds and must all fit the same reservation.
  const maximumProviderGbpMicros = callBounds.reduce((sum, bound) => sum + bound.maximumProviderGbpMicros, BigInt(0));
  if (maximumProviderGbpMicros > maximumValue) throw new AiMeteringError("cost_limit", "This request exceeds the supported provider budget.");
  return { callBounds, maximumProviderGbpMicros };
}

/** Round up once at the settled micropound. One credit contains one million ledger microcredits. */
export function calculateAiRequestBill(calls: readonly AiProviderEconomicCost[], pricing: AiWalletPricing): AiRequestBill {
  integer(pricing.markupBps, BigInt(100_000), "invalid_rate", "Markup");
  integer(pricing.creditsPerGbp, BigInt(10_000), "invalid_rate", "Credits per GBP", BigInt(1));
  let providerUsdPicos = BigInt(0);
  let providerGbpZeptos = BigInt(0);
  for (const call of calls) {
    integer(call.providerUsdPicos, maximumModelCallUsdPicos, "invalid_usage", "Provider USD cost");
    integer(call.providerGbpZeptos, maximumModelCallGbpZeptos, "invalid_usage", "Provider GBP cost");
    providerUsdPicos += call.providerUsdPicos;
    providerGbpZeptos += call.providerGbpZeptos;
  }

  const providerGbpMicros = ceilPositive(providerGbpZeptos, zeptosPerMicrogbp);
  const markedUpGbpMicros = ceilPositive(providerGbpZeptos * (basisPoints + pricing.markupBps), basisPoints * zeptosPerMicrogbp);

  return {
    providerUsdPicos,
    providerGbpZeptos,
    providerUsdMicros: halfUp(providerUsdPicos, picosPerMicrousd),
    providerGbpMicros,
    markedUpGbpMicros,
    chargedCreditMicros: markedUpGbpMicros * pricing.creditsPerGbp,
    chargedGbpMicros: markedUpGbpMicros,
    grossContributionGbpMicros: markedUpGbpMicros - providerGbpMicros,
  };
}

export function serializeMetering<T extends AiProviderEconomicCost>(cost: T): { [K in keyof T]: string } {
  return Object.fromEntries(Object.entries(cost).map(([key, value]) => [key, value.toString()])) as { [K in keyof T]: string };
}
