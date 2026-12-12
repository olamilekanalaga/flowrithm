import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sessionUser } from "@/lib/saas/access";
import { appOrigin } from "@/lib/saas/config";
import { assessAiPrompt } from "@/lib/saas/ai-runtime";
import { boundAiProviderCost } from "@/lib/saas/ai-billing-metering";
import { walletAskTestEnabled } from "@/lib/saas/wallet-ask-mode";

export const runtime = "nodejs";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const provider = "openai";
const model = "test-model";
const apiFamily = "responses";
const serviceTier = "default";
const fixtureQuoteKey = randomBytes(32);
const quoteLifetimeMs = 5 * 60_000;

function quoteSignature(context: string, expires: string) {
  return createHmac("sha256", fixtureQuoteKey).update(context + ":" + expires).digest();
}

function signQuote(context: string) {
  const expires = String(Date.now() + quoteLifetimeMs);
  return expires + "." + quoteSignature(context, expires).toString("hex");
}

function matchesQuote(token: unknown, context: string) {
  if (typeof token !== "string" || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const [expires, signature] = token.split(".");
  return Number(expires) >= Date.now() && timingSafeEqual(Buffer.from(signature, "hex"), quoteSignature(context, expires));
}

function blocked(reason: string, text = "Ask AI is unavailable for this request.", status = 200) {
  return Response.json({ kind: "blocked", reason, text }, { status });
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function micros(value: unknown) {
  if ((typeof value === "string" && /^\d+$/.test(value))
    || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)) return BigInt(value);
  throw new Error("The test billing price or amount is unavailable.");
}

function decimal(value: unknown, minimumDecimals = 0) {
  const quantity = micros(value);
  const fraction = (quantity % BigInt(1_000_000)).toString().padStart(6, "0").replace(/0+$/, "").padEnd(minimumDecimals, "0");
  return (quantity / BigInt(1_000_000)).toString() + (fraction ? "." + fraction : "");
}

export async function POST(request: Request) {
  if (!walletAskTestEnabled()) return blocked("configuration_unavailable", "The test Ask AI runner is unavailable.", 503);
  if (request.headers.get("origin") !== appOrigin()) return blocked("scope_unavailable", "Invalid request origin.", 403);
  const session = await sessionUser();
  if (!session) return blocked("scope_unavailable", "Sign in to continue.", 401);

  let input: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return blocked("invalid_request", "Enter a shorter request.", 400);
    input = object(JSON.parse(raw));
  } catch {
    return blocked("invalid_request", "Enter a valid request.", 400);
  }
  const { projectId, requestId, prompt, confirmed } = input;
  if (typeof projectId !== "string" || typeof requestId !== "string" || !uuid.test(projectId) || !uuid.test(requestId)
    || typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) {
    return blocked("invalid_request", "Enter a valid request.", 400);
  }

  const project = await session.client.from("projects").select("id, company_id").eq("id", projectId).maybeSingle();
  if (project.error || !project.data) return blocked("scope_unavailable", "This site is not available to your account.", 403);
  const companyId = project.data.company_id;
  const walletArgs = { p_company_id: companyId, p_project_id: projectId };
  const wallet = await session.client.rpc("my_ai_wallet", walletArgs);
  if (wallet.error || !wallet.data) return blocked("scope_unavailable", "Ask AI access is unavailable for this site.", 403);
  const status = object(wallet.data).access_status;
  if (status === "scope_unavailable" || status === "restricted" || status === "disabled" || status === "access_disabled") {
    return blocked("scope_unavailable", "Ask AI access is unavailable for this site.", 403);
  }

  const assessment = assessAiPrompt(prompt);
  if (assessment.status !== "domain") return Response.json({
    kind: "answer",
    text: assessment.message ?? "Enter a Flowgrithm operations question.",
    chargeCredits: "0",
    chargeGbp: "0.00",
    remainingCredits: decimal(object(wallet.data).available_credit_micros ?? 0),
  });

  // The fixture never sends prompts or company data to any provider.
  const expensive = prompt.trim().length > 300;
  const fixtureInput = expensive ? 125_000 : 12_500;
  const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  let messageId: string | null = null;
  let callId: string | null = null;
  try {
    const lookup = await service.rpc("ai_wallet_metering_rates", {
      p_provider: provider, p_model: model, p_api_family: apiFamily, p_service_tier: serviceTier,
    });
    if (lookup.error || !lookup.data) return blocked("configuration_unavailable", "Configure model and exchange rate fixtures to test Ask AI.", 503);
    const rate = object(object(lookup.data).model_rate);
    const fx = object(object(lookup.data).fx_rate);
    if (typeof rate.id !== "string" || typeof fx.id !== "string") throw new Error("Missing fixture version.");
    const bound = boundAiProviderCost({ inputTokens: BigInt(fixtureInput), outputTokens: BigInt(0), tools: {} }, {
      inputUsdMicrosPerMillion: micros(rate.input_usd_micros_per_million),
      cachedInputUsdMicrosPerMillion: rate.cached_input_usd_micros_per_million == null ? null : micros(rate.cached_input_usd_micros_per_million),
      outputUsdMicrosPerMillion: micros(rate.output_usd_micros_per_million),
      reasoningUsdMicrosPerMillion: rate.reasoning_usd_micros_per_million == null ? null : micros(rate.reasoning_usd_micros_per_million),
      toolRates: {},
    }, micros(fx.gbp_per_usd_nanos)).maximumProviderGbpMicros.toString();

    const quote = await service.rpc("quote_ai_wallet_request", { p_maximum_provider_gbp_micros: bound });
    if (quote.error || !quote.data) throw new Error("Pricing quote unavailable.");
    const pricing = object(quote.data);
    const quoteContext = JSON.stringify([session.user.id, companyId, projectId, requestId,
      createHash("sha256").update(prompt).digest("hex"), rate.id, fx.id, pricing.rate_id, bound]);
    if (expensive && (confirmed !== true || !matchesQuote(input.quoteToken, quoteContext))) return Response.json({
      kind: "confirm", text: "Review the estimated charge before running this test request.",
      estimateCredits: decimal(pricing.credit_micros), estimateGbp: decimal(pricing.charge_gbp_micros, 2),
      quoteToken: signQuote(quoteContext),
    });

    const reserve = await service.rpc("reserve_ai_wallet_request", {
      ...walletArgs, p_actor_id: session.user.id, p_idempotency_key: requestId, p_intent_category: "billing_test",
      p_models: [model], p_maximum_provider_gbp_micros: bound, p_expected_rate_id: pricing.rate_id,
    });
    if (reserve.error) throw new Error("Wallet reservation failed.");
    const reservation = object(reserve.data);
    if (!reservation.allowed) return blocked(typeof reservation.reason === "string" ? reservation.reason : "scope_unavailable");
    if (reservation.created !== true || typeof reservation.message_id !== "string") {
      return blocked("duplicate_request", "This request has already been submitted.");
    }
    messageId = reservation.message_id;
    const claimed = await service.rpc("claim_ai_wallet_provider_call", {
      p_message_id: messageId, p_idempotency_key: requestId, p_provider: provider, p_model: model,
      p_purpose: "response", p_maximum_provider_gbp_micros: bound,
    });
    const call = object(claimed.data);
    const claimedId = call.call_id ?? call.provider_call_id;
    if (claimed.error || call.claimed !== true || typeof claimedId !== "string") throw new Error("Test fixture claim failed.");
    callId = claimedId;
    const pin = await service.rpc("pin_ai_wallet_provider_pricing", { p_call_id: callId, p_model_rate_id: rate.id, p_fx_rate_id: fx.id });
    if (pin.error) throw new Error("Test pricing version could not be pinned.");
    const metered = await service.rpc("record_ai_wallet_provider_usage", {
      p_call_id: callId, p_provider_request_id: "fixture-" + callId, p_response_id: "fixture-response-" + callId,
      p_returned_model: model, p_api_family: apiFamily, p_service_tier: serviceTier,
      p_input_tokens: fixtureInput, p_output_tokens: 0, p_cached_input_tokens: 0, p_reasoning_output_tokens: 0,
      p_tool_units: {}, p_outcome: "success",
    });
    if (metered.error) throw new Error("Test usage could not be metered.");
    const settled = await service.rpc("settle_ai_wallet_request", { p_message_id: messageId, p_outcome: "answered" });
    if (settled.error || object(settled.data).settled !== true) throw new Error("Test usage could not be settled.");
    messageId = null;
    const receipt = object(settled.data);

    return Response.json({
      kind: "answer", text: "Simulated Ask AI response. Test usage was settled against your site’s company wallet.",
      chargeCredits: decimal(receipt.charged_credit_micros ?? receipt.credit_micros),
      chargeGbp: decimal(receipt.charged_gbp_micros ?? receipt.charge_gbp_micros, 2),
      remainingCredits: decimal(receipt.remaining_credit_micros),
    });
  } catch {
    if (messageId) {
      if (callId) await service.rpc("abandon_ai_wallet_provider_call", { p_call_id: callId });
      await service.rpc("settle_ai_wallet_request", { p_message_id: messageId, p_outcome: "failed" });
    }
    return blocked("configuration_unavailable", "The test request could not complete. Review its wallet ledger before retrying.", 503);
  }
}
