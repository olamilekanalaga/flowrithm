import "server-only";

import { AiMeteringError, type AiUsageQuantities } from "./ai-billing-metering";

export type OpenAiUsageFamily = "responses" | "chat_completions";
type ProviderUsageEnvelope = {
  family: OpenAiUsageFamily;
  response: unknown;
  /** The HTTP response request identifier captured by the application transport. */
  providerRequestId: string;
  /** Separately billable units from verified transport events, when applicable. */
  billableTools?: Readonly<Record<string, unknown>>;
};
export type TrustedProviderObservation = {
  provider: "openai";
  family: OpenAiUsageFamily;
  model: string;
  providerRequestId: string;
  responseId: string;
  serviceTier: string | null;
  quantities: AiUsageQuantities;
};

function object(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AiMeteringError("missing_usage", label + " is unavailable.");
  }
  return value as Record<string, unknown>;
}

function quantity(value: unknown, label: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000) {
    throw new AiMeteringError("invalid_usage", label + " is outside the supported range.");
  }
  return BigInt(value);
}

function detailUsage(container: unknown, key: string) {
  if (container === undefined || container === null) return null;
  const details = object(container, "Usage details");
  return details[key] === undefined || details[key] === null ? null : quantity(details[key], key);
}

const providerIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/;
const modelPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/;
const toolKeyPattern = /^[a-z][a-z0-9_]{0,63}$/;
const separatelyBillableEvents = new Set(["web_search_call", "file_search_call", "code_interpreter_call", "image_generation_call"]);

function identity(value: unknown, pattern: RegExp, label: string) {
  if (typeof value !== "string" || !pattern.test(value)) throw new AiMeteringError("invalid_usage", label + " is invalid.");
  return value;
}

/** The return value excludes prompt, provider payload, and tool input/output. */
export function normalizeTrustedOpenAiUsage({ family, response, providerRequestId, billableTools }: ProviderUsageEnvelope): TrustedProviderObservation {
  if (family !== "responses" && family !== "chat_completions") {
    throw new AiMeteringError("invalid_usage", "The provider response family is unsupported.");
  }
  const body = object(response, "Provider response");
  const usage = object(body.usage, "Provider usage");
  const isResponses = family === "responses";
  const inputTokens = quantity(usage[isResponses ? "input_tokens" : "prompt_tokens"], "Input tokens");
  const outputTokens = quantity(usage[isResponses ? "output_tokens" : "completion_tokens"], "Output tokens");
  const inputDetails = usage[isResponses ? "input_tokens_details" : "prompt_tokens_details"];
  const outputDetails = usage[isResponses ? "output_tokens_details" : "completion_tokens_details"];
  const cachedInputTokens = detailUsage(inputDetails, "cached_tokens");
  const reasoningOutputTokens = detailUsage(outputDetails, "reasoning_tokens");
  for (const details of [inputDetails, outputDetails]) {
    if (["audio_tokens", "image_tokens"].some(key => (detailUsage(details, key) ?? BigInt(0)) > BigInt(0))) {
      throw new AiMeteringError("missing_rate", "Modalities with their own token rates require a configured billing adapter.");
    }
  }
  if ((cachedInputTokens !== null && cachedInputTokens > inputTokens)
    || (reasoningOutputTokens !== null && reasoningOutputTokens > outputTokens)) {
    throw new AiMeteringError("invalid_usage", "A token detail exceeds the total that includes it.");
  }
  if (usage.total_tokens !== undefined && quantity(usage.total_tokens, "Total tokens") !== inputTokens + outputTokens) {
    throw new AiMeteringError("invalid_usage", "The response token totals do not agree.");
  }

  const units = Object.entries(billableTools ?? {});
  if (units.length > 32) throw new AiMeteringError("invalid_usage", "Too many separately billable dimensions.");
  const tools = Object.fromEntries(units.map(([key, value]) => {
    if (!toolKeyPattern.test(key)) throw new AiMeteringError("invalid_usage", "The billable tool name is invalid.");
    return [key, quantity(value, key)];
  }));
  if (isResponses && Array.isArray(body.output)) {
    for (const event of body.output) {
      if (event && typeof event === "object" && typeof event.type === "string" && separatelyBillableEvents.has(event.type)
        && !Object.hasOwn(tools, event.type)) {
        throw new AiMeteringError("missing_usage", "Separately billable transport units must be verified.");
      }
    }
  }

  return {
    provider: "openai",
    family,
    model: identity(body.model, modelPattern, "Returned model"),
    providerRequestId: identity(providerRequestId, providerIdPattern, "Provider request identifier"),
    responseId: identity(body.id, providerIdPattern, "Provider response identifier"),
    serviceTier: body.service_tier == null ? null : identity(body.service_tier, /^[a-z][a-z0-9_-]{0,31}$/, "Service tier"),
    quantities: { inputTokens, cachedInputTokens, outputTokens, reasoningOutputTokens, tools },
  };
}

type ProviderOutcome = "success" | "timeout" | "rate_limited" | "provider_error" | "invalid_response" | "abandoned";

export function walletProviderUsageArgs(callId: string, observed: TrustedProviderObservation,
  requestedTier: string, outcome: ProviderOutcome = "success", latencyMs?: number) {
  const { quantities, family, model, providerRequestId, responseId, serviceTier } = observed;
  const tier = identity(requestedTier, /^[a-z][a-z0-9_-]{0,31}$/, "Requested service tier");
  if (serviceTier !== null && serviceTier !== tier) throw new AiMeteringError("invalid_usage", "The provider returned a different billing tier.");
  if (latencyMs !== undefined && (!Number.isSafeInteger(latencyMs) || latencyMs < 0 || latencyMs > 86_400_000)) {
    throw new AiMeteringError("invalid_usage", "Transport latency is outside the supported range.");
  }
  return {
    p_call_id: callId,
    p_provider_request_id: providerRequestId,
    p_response_id: responseId,
    p_returned_model: model,
    p_api_family: family,
    p_service_tier: serviceTier ?? tier,
    p_input_tokens: quantities.inputTokens.toString(),
    p_output_tokens: quantities.outputTokens.toString(),
    p_cached_input_tokens: quantities.cachedInputTokens?.toString() ?? null,
    p_reasoning_output_tokens: quantities.reasoningOutputTokens?.toString() ?? null,
    p_tool_units: Object.fromEntries(Object.entries(quantities.tools).map(([key, value]) => [key, value.toString()])),
    p_outcome: outcome,
    p_latency_ms: latencyMs ?? null,
  };
}
