import type { WalletAccessStatus } from "@/features/saas/ai-wallet/model";

export type CompanyWallet = {
  company_id: string;
  billing_mode: "prepaid" | "payg";
  available_credit_micros: string;
  available_gbp_micros: string;
  purchased_credit_micros: string;
  consumed_credit_micros: string;
  remaining_percent: number | null;
  last_top_up_at: string | null;
  access_status: WalletAccessStatus;
  payg_limit_gbp_micros: string | null;
  payg_spent_gbp_micros: string | null;
  payg_available_gbp_micros: string | null;
  payg_period_ends_at: string | null;
};

export type TeamUsage = {
  employee_id: string | null;
  employee_name: string;
  avatar_path: string | null;
  role: string;
  department: string;
  project_id: string | null;
  site_name: string;
  requests: number;
  credit_micros: string;
  charge_gbp_micros: string;
  average_gbp_micros: string;
  expenditure_percent: number | null;
  last_activity: string;
};

export type UsageBreakdown = {
  kind: "day" | "site" | "department" | "employee"; label: string; requests: number; charge_gbp_micros: string;
};

export type WalletControl = {
  role: string | null; employee_id: string | null; employee_name: string | null; enabled: boolean;
  daily_limit_gbp_micros: string | null; monthly_limit_gbp_micros: string | null; request_limit_gbp_micros: string | null;
  allowed_models: string[] | null;
};

export type WalletLedgerEntry = {
  id: string; created_at: string; entry_type: string; site_name: string;
  balance_credit_micros: string; held_credit_micros: string; payg_held_gbp_micros: string; amount_gbp_micros: string;
};

export type WalletActivity = {
  requests: number; charge_gbp_micros: string; credit_micros: string; team_count: number;
  team: TeamUsage[]; staff: { id: string; full_name: string }[]; breakdowns: UsageBreakdown[];
  history: WalletLedgerEntry[]; controls: WalletControl[]; trailing_daily_credit_micros: string | null;
};

export type WalletPackage = { amount_minor: number; currency: string; credit_micros: string };
export type WalletAccessRequest = {
  id: string; employee_name: string; site_name: string; role: string;
  status: "pending" | "restored"; requested_at: string; restored_at: string | null;
};

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

export function walletDateTime(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : "—";
}
