"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exactDay, parseFixedDecimal, validCompany } from "@/features/saas/owner-ai-billing-data";
import { requireOwner } from "@/lib/saas/access";
import { formText } from "../../_inputs";

const path = "/owner/ai/billing";

function finish(result: string, companyId?: string) {
  if (result.endsWith("-saved")) revalidatePath(path);
  const query = new URLSearchParams({ result });
  if (companyId) query.set("company", companyId);
  redirect(path + "?" + query);
}

function numberInput(form: FormData, key: string, decimals: number, maximum: number): number | null {
  const raw = formText(form, key, 32);
  const value = raw === null ? null : parseFixedDecimal(raw, decimals, BigInt(maximum));
  return value === null ? null : Number(value);
}

function effectiveAt(form: FormData): string | null {
  const raw = formText(form, "effective_at", 28);
  if (!raw || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) || !exactDay(raw.slice(0, 10))) return null;
  const hours = Number(raw.slice(11, 13));
  const minutes = Number(raw.slice(14, 16));
  return hours <= 23 && minutes <= 59 ? raw + ":00.000Z" : null;
}

export async function saveOwnerWalletRate(form: FormData) {
  const { client } = await requireOwner();
  const starts = effectiveAt(form);
  const credits = numberInput(form, "credits_per_gbp", 0, 10_000);
  const packageMinor = numberInput(form, "package_gbp", 2, 1_000_000);
  const markup = numberInput(form, "markup_percent", 2, 100_000);
  const low = numberInput(form, "low_percent", 2, 10_000);
  const critical = numberInput(form, "critical_percent", 2, 10_000);
  if (!starts || credits === null || credits < 1 || packageMinor === null || packageMinor < 1
    || markup === null || low === null || critical === null || critical < 1 || critical >= low) return finish("invalid");
  const { error } = await client.rpc("save_ai_wallet_rate", {
    p_effective_at: starts,
    p_credits_per_gbp: credits,
    p_package_minor: packageMinor,
    p_markup_bps: markup,
    p_low_balance_bps: low,
    p_critical_balance_bps: critical,
  });
  return finish(error ? "rate-failed" : "rate-saved");
}

export async function grantOwnerWalletPromotion(form: FormData) {
  const { client } = await requireOwner();
  const companyId = validCompany(form.get("company_id"));
  const key = validCompany(form.get("request_key"));
  const rawCredits = formText(form, "credits", 24);
  const credits = rawCredits === null ? null : parseFixedDecimal(rawCredits, 6, BigInt("10000000000000"));
  const reason = formText(form, "reason", 500);
  if (!companyId || !key || !credits || BigInt(credits) <= 0 || !reason) return finish("invalid");
  const { error } = await client.rpc("grant_ai_wallet_promotion", {
    p_company_id: companyId,
    p_credit_micros: credits,
    p_idempotency_key: key,
    p_reason: reason,
  });
  return finish(error ? "promotion-failed" : "promotion-saved", companyId);
}

function optionalRate(form: FormData, key: string, places: number, max: bigint, required = false) {
  const raw = formText(form, key, 32);
  if (raw === null || (required && !raw)) return undefined;
  if (!raw) return null;
  return parseFixedDecimal(raw, places, max) ?? undefined;
}

function startsAt(form: FormData) {
  const raw = formText(form, "effective_at", 28);
  return raw === "" ? null : effectiveAt(form) ?? undefined;
}

function toolTariffs(form: FormData) {
  const raw = formText(form, "tool_rates", 2000);
  if (raw === null) return null;
  const rows = raw ? raw.split(/\r?\n/).map(row => row.trim()).filter(Boolean) : [];
  if (rows.length > 32) return null;
  const rates: Record<string, { usd_micros: string; per_units: number }> = Object.create(null);
  for (const row of rows) {
    const [tool, price, units, extra] = row.split(",").map(part => part.trim());
    if (extra !== undefined || !tool || !price || !units || !/^[a-z][a-z0-9_]{0,63}$/.test(tool)
      || Object.hasOwn(rates, tool) || !["1", "1000", "1000000"].includes(units)) return null;
    const amount = parseFixedDecimal(price, 6, BigInt("1000000000000"));
    if (amount === null) return null;
    rates[tool] = { usd_micros: amount, per_units: Number(units) };
  }
  return rates;
}

export async function publishOwnerModelRate(form: FormData) {
  const { client } = await requireOwner();
  const provider = formText(form, "provider", 48);
  const model = formText(form, "model", 120);
  const family = formText(form, "api_family", 32);
  const tier = formText(form, "service_tier", 32);
  const source = formText(form, "source", 1000);
  const activeFrom = startsAt(form);
  const max = BigInt("1000000000000");
  const input = optionalRate(form, "input_rate", 6, max, true);
  const output = optionalRate(form, "output_rate", 6, max, true);
  const cached = optionalRate(form, "cached_input_rate", 6, max);
  const reasoning = optionalRate(form, "reasoning_rate", 6, max);
  const tools = toolTariffs(form);
  if (!provider || !/^[a-z][a-z0-9_-]{0,47}$/.test(provider)
    || !model || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(model)
    || (family !== "responses" && family !== "chat_completions")
    || !tier || !/^[a-z][a-z0-9_-]{0,31}$/.test(tier)
    || !source || activeFrom === undefined || input === undefined || output === undefined
    || cached === undefined || reasoning === undefined || !tools) return finish("invalid");
  const { error } = await client.rpc("owner_publish_ai_model_rate", {
    p_provider: provider, p_model: model, p_api_family: family, p_service_tier: tier,
    p_input_usd_micros_per_million: input, p_output_usd_micros_per_million: output,
    p_cached_input_usd_micros_per_million: cached, p_reasoning_usd_micros_per_million: reasoning,
    p_tool_rates: tools, p_source: source, p_effective_at: activeFrom,
  });
  return finish(error ? "model-failed" : "model-saved");
}

export async function publishOwnerFxRate(form: FormData) {
  const { client } = await requireOwner();
  const value = optionalRate(form, "gbp_per_usd", 9, BigInt("100000000000"), true);
  const source = formText(form, "source", 1000);
  const activeFrom = startsAt(form);
  if (!value || BigInt(value) <= 0 || !source || activeFrom === undefined) return finish("invalid");
  const { error } = await client.rpc("owner_publish_ai_fx_rate", {
    p_gbp_per_usd_nanos: value,
    p_source: source,
    p_effective_at: activeFrom,
  });
  return finish(error ? "fx-failed" : "fx-saved");
}
