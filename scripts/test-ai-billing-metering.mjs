import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { boundAiProviderCalls, boundAiProviderCost, calculateAiRequestBill, priceAiProviderUsage, serializeMetering } from "../src/lib/saas/ai-billing-metering.ts";

// The production adapter remains server-only. Inert Node fixtures exercise the same parser without a provider transport.
const adapter = new URL("../src/lib/saas/ai-provider-usage.ts", import.meta.url).href;
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL === adapter && specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
  if (context.parentURL === adapter && specifier === "./ai-billing-metering") return next(specifier + ".ts", context);
  return next(specifier, context);
} });
const { normalizeTrustedOpenAiUsage, walletProviderUsageArgs } = await import(adapter);
hooks.deregister();

const price = { inputUsdMicrosPerMillion: 1_000_000n, cachedInputUsdMicrosPerMillion: 250_000n,
  outputUsdMicrosPerMillion: 2_000_000n, reasoningUsdMicrosPerMillion: null, toolRates: { web_search_call: { usdMicros: 10_000_000n, perUnits: 1_000 } } };
const fx = 800_000_000n;
const policy = { markupBps: 10_000n, creditsPerGbp: 100n };
const zeroOutput = { outputTokens: 0n, reasoningOutputTokens: 0n, cachedInputTokens: 0n, tools: {} };
const simpleCost = count => priceAiProviderUsage({ ...zeroOutput, inputTokens: count }, price, fx);
for (const [tokens, charge] of [[12_500n, 2n], [62_500n, 10n], [125_000n, 20n], [625_000n, 100n], [1_250_000n, 200n]]) {
  const settled = calculateAiRequestBill([simpleCost(tokens)], policy);
  assert.equal(settled.chargedCreditMicros, charge * 1_000_000n);
  assert.equal(settled.chargedGbpMicros, charge * 10_000n);
  assert.equal(settled.grossContributionGbpMicros, settled.providerGbpMicros);
}

const response = { id: "resp_fixture", model: "test-model", service_tier: "default",
  input: "private prompt", output: [{ type: "web_search_call", content: "private tool result" }],
  usage: { input_tokens: 1_000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 500,
    output_tokens_details: { reasoning_tokens: 200 }, total_tokens: 1_500 } };
const observation = normalizeTrustedOpenAiUsage({ family: "responses", response, providerRequestId: "req_fixture", billableTools: { web_search_call: 1 } });
assert.deepEqual(observation.quantities,
  { inputTokens: 1_000n, cachedInputTokens: 400n, outputTokens: 500n, reasoningOutputTokens: 200n, tools: { web_search_call: 1n } });
assert.equal(priceAiProviderUsage(observation.quantities, price, fx).providerUsdMicros, 11_700n);
assert.equal(priceAiProviderUsage(observation.quantities, { ...price, reasoningUsdMicrosPerMillion: 3_000_000n }, fx).providerUsdMicros, 11_900n);
assert.equal(priceAiProviderUsage(observation.quantities, price, fx).providerGbpMicros, 9_360n);
const payload = walletProviderUsageArgs("fixture-call", observation, "default", "success", 35);
assert.equal(payload.p_cached_input_tokens, "400");
assert.equal(payload.p_reasoning_output_tokens, "200");
assert.equal(payload.p_tool_units.web_search_call, "1");
assert.ok(!JSON.stringify(payload).includes("private prompt"));
assert.ok(!JSON.stringify(payload).includes("private tool result"));
assert.throws(() => walletProviderUsageArgs("fixture-call", observation, "priority"), { code: "invalid_usage" });
assert.throws(() => normalizeTrustedOpenAiUsage({ family: "responses", response, providerRequestId: "req_fixture" }), { code: "missing_usage" });
assert.throws(() => normalizeTrustedOpenAiUsage({ family: "responses", response: { ...response, usage: { ...response.usage, total_tokens: 1_701 } },
  providerRequestId: "req_fixture", billableTools: { web_search_call: 1 } }), { code: "invalid_usage" });
assert.throws(() => normalizeTrustedOpenAiUsage({ family: "responses", response: { ...response,
  usage: { ...response.usage, input_tokens_details: { cached_tokens: 400, image_tokens: 100 } } },
  providerRequestId: "req_fixture", billableTools: { web_search_call: 1 } }), { code: "missing_rate" });
assert.throws(() => priceAiProviderUsage({ ...observation.quantities, cachedInputTokens: null }, price, fx), { code: "missing_usage" });
assert.throws(() => priceAiProviderUsage(observation.quantities, { ...price, toolRates: {} }, fx), { code: "missing_rate" });

const chat = normalizeTrustedOpenAiUsage({ family: "chat_completions", providerRequestId: "req_chat_fixture",
  response: { id: "chatcmpl_fixture", model: "test-model",
    usage: { prompt_tokens: 123, prompt_tokens_details: { cached_tokens: 0 },
      completion_tokens: 456, completion_tokens_details: { reasoning_tokens: 100 }, total_tokens: 579 } } });
assert.equal(chat.quantities.cachedInputTokens, 0n);
assert.equal(chat.quantities.reasoningOutputTokens, 100n);
assert.equal(walletProviderUsageArgs("chat-call", chat, "default").p_service_tier, "default");

const tiny = simpleCost(1n);
assert.equal(tiny.providerGbpMicros, 1n);
assert.equal(serializeMetering(tiny).providerGbpZeptos, "800000000000000");
const together = calculateAiRequestBill([tiny, tiny], policy);
assert.equal(together.chargedGbpMicros, 4n);
assert.equal(together.chargedCreditMicros, 400n);
assert.equal(calculateAiRequestBill([simpleCost(12_501n)], policy).chargedCreditMicros, 2_000_200n);
assert.equal(calculateAiRequestBill([], policy).chargedCreditMicros, 0n);

const premiumReasoning = { ...price, reasoningUsdMicrosPerMillion: 3_000_000n };
const budgets = [{ usage: { inputTokens: 1_000n, outputTokens: 500n, tools: { web_search_call: 1n } }, price: premiumReasoning, gbpPerUsdNanos: fx },
  { usage: { inputTokens: 125n, outputTokens: 0n, tools: {} }, price, gbpPerUsdNanos: fx }];
const bounds = boundAiProviderCalls(budgets);
assert.equal(bounds.callBounds[0].maximumProviderGbpMicros, 10_000n);
assert.equal(bounds.maximumProviderGbpMicros, 10_100n);
assert.equal(boundAiProviderCost({ inputTokens: 1n, outputTokens: 0n, tools: {} }, price, fx).maximumProviderGbpMicros, 1n);
assert.throws(() => boundAiProviderCalls(Array.from({ length: 21 }, () => budgets[0])), { code: "cost_limit" });
console.log("PASS exact pricing, FX, fractional credits, cached/reasoning usage, tool tariffs and pinned-rate reservation bounds");
