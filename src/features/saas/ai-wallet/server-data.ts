import "server-only";
import type { requireProject } from "@/lib/saas/access";
import { walletStatuses, type EmployeeAccessRequest, type EmployeeWallet } from "./model";

type Client = Awaited<ReturnType<typeof requireProject>>["client"];

export async function getEmployeeWallet(client: Client, companyId: string, projectId: string): Promise<EmployeeWallet | null> {
  const { data, error } = await client.rpc("my_ai_wallet", { p_company_id: companyId, p_project_id: projectId });
  if (error || !data || data.company_id !== companyId || !Object.hasOwn(walletStatuses, data.access_status)) return null;
  const wallet = data as EmployeeWallet;
  if (wallet.access_status !== "access_disabled") return wallet;
  return {
    company_id: companyId, billing_mode: "prepaid", access_status: "access_disabled", available_credit_micros: null,
    available_gbp_micros: null, purchased_credit_micros: null, consumed_credit_micros: null, remaining_percent: null, last_top_up_at: null,
    personal_consumed_credit_micros: wallet.personal_consumed_credit_micros, personal_charge_gbp_micros: wallet.personal_charge_gbp_micros,
  };
}

export async function getEmployeeAccessRequest(client: Client, companyId: string, projectId: string): Promise<EmployeeAccessRequest | null> {
  const { data, error } = await client.rpc("my_ai_wallet_access_request", { p_company_id: companyId, p_project_id: projectId });
  if (error || !data || (data.status !== "pending" && data.status !== "restored")) return null;
  return data as EmployeeAccessRequest;
}

export async function getProjectWalletTeamUsage(client: Client, companyId: string, projectId: string) {
  const { data, error } = await client.rpc("project_ai_wallet_team_usage", { p_company_id: companyId, p_project_id: projectId });
  if (error || !data || data.visible !== true || data.project_id !== projectId
    || typeof data.from !== "string" || typeof data.to !== "string"
    || !Number.isSafeInteger(data.request_count) || data.request_count < 0
    || typeof data.consumed_credit_micros !== "string" || typeof data.charge_gbp_micros !== "string") return null;
  return { from: data.from, to: data.to, requestCount: data.request_count as number,
    consumedCredits: data.consumed_credit_micros, chargeGbp: data.charge_gbp_micros };
}
