"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { uuid } from "@/app/owner/_inputs";
import { requireCompanyAdmin } from "@/lib/saas/access";
import { authPath, employeeRoles, formText } from "@/lib/saas/forms";

function poundsToMicros(value: string) {
  if (!value) return null;
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return false;
  const micros = BigInt(match[1]) * BigInt(1_000_000) + BigInt((match[2] ?? "").padEnd(2, "0")) * BigInt(10_000);
  return micros >= BigInt(10_000) && micros <= BigInt(1_000_000_000_000) ? micros.toString() : false;
}

export async function saveWalletControls(companyId: string, form: FormData) {
  if (!uuid(companyId)) notFound();
  const { client } = await requireCompanyAdmin(companyId);
  const target = formText(form, "target");
  const role = target.startsWith("role:") ? target.slice(5) : null;
  const employeeId = target.startsWith("employee:") ? uuid(target.slice(9)) : null;
  const legal = target === "company" || role === "company_admin" || (role !== null && Object.hasOwn(employeeRoles, role)) || employeeId !== null;
  const daily = poundsToMicros(formText(form, "daily"));
  const monthly = poundsToMicros(formText(form, "monthly"));
  const perRequest = poundsToMicros(formText(form, "perRequest"));
  const allowedModels = [...new Set(formText(form, "models").split(/[\n,]/).map(item => item.trim()).filter(Boolean))];
  const resultPath = (result: string) => authPath("/app/billing/ai", { company: companyId, control: target, result }) + "#controls";

  if (!legal || daily === false || monthly === false || perRequest === false || allowedModels.length > 20
    || allowedModels.some(model => !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(model))) redirect(resultPath("invalid"));

  const { error, data } = await client.rpc("set_ai_wallet_controls", {
    p_company_id: companyId, p_role: role, p_user_id: employeeId, p_enabled: form.has("enabled"),
    p_daily_limit_gbp_micros: daily, p_monthly_limit_gbp_micros: monthly, p_request_limit_gbp_micros: perRequest,
    p_allowed_models: allowedModels.length ? allowedModels : null,
  });
  if (error || data !== true) redirect(resultPath(error?.code === "22023" || error?.code === "42501" ? "invalid" : "failed"));
  revalidatePath("/app/billing/ai");
  redirect(resultPath("saved"));
}

export async function saveWalletTeamVisibility(companyId: string, form: FormData) {
  if (!uuid(companyId)) notFound();
  const { client } = await requireCompanyAdmin(companyId);
  const { error } = await client.rpc("set_ai_wallet_team_visibility", {
    p_company_id: companyId, p_enabled: form.has("shareSiteUsage"),
  });
  revalidatePath("/app/billing/ai");
  revalidatePath("/app/projects/[projectId]/ai-usage", "page");
  redirect(authPath("/app/billing/ai", { company: companyId, result: error ? "failed" : "visibility-saved" }) + "#controls");
}
