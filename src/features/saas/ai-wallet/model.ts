export type WalletAccessStatus = "active" | "low_balance" | "critical_balance" | "exhausted"
  | "spending_limit_reached" | "access_disabled";

export type EmployeeWallet = {
  company_id: string;
  billing_mode: "prepaid" | "payg";
  available_credit_micros: string | null;
  available_gbp_micros: string | null;
  purchased_credit_micros: string | null;
  consumed_credit_micros: string | null;
  remaining_percent: number | string | null;
  payg_available_gbp_micros?: string | null;
  last_top_up_at: string | null;
  access_status: WalletAccessStatus;
  personal_consumed_credit_micros: string | null;
  personal_charge_gbp_micros: string | null;
};

export type EmployeeAccessRequest = {
  id: string;
  status: "pending" | "restored";
  requested_at: string;
  restored_at: string | null;
};

export type EmployeeAccessActionState = {
  request?: EmployeeAccessRequest;
  error?: string;
};

export const walletStatuses: Record<WalletAccessStatus, { label: string; tone: "positive" | "warning" | "neutral" }> = {
  active: { label: "Active", tone: "positive" },
  low_balance: { label: "Low balance", tone: "warning" },
  critical_balance: { label: "Critical balance", tone: "warning" },
  exhausted: { label: "Exhausted", tone: "warning" },
  spending_limit_reached: { label: "Spending limit reached", tone: "warning" },
  access_disabled: { label: "Access disabled", tone: "neutral" },
};

export function requiresWalletApproval(status: WalletAccessStatus) {
  return status === "exhausted" || status === "spending_limit_reached";
}

export function canUseEmployeeWallet(status: WalletAccessStatus) {
  return status === "active" || status === "low_balance" || status === "critical_balance";
}

const integer = new Intl.NumberFormat("en-GB");

export function formatWalletDecimal(value: string | null, currency = false) {
  const parts = value?.match(/^(\d+)(?:\.(\d{1,6}))?$/);
  if (!parts) return "—";
  const fraction = (parts[2] ?? "").replace(/0+$/, "").padEnd(currency ? 2 : 0, "0");
  return (currency ? "£" : "") + integer.format(BigInt(parts[1])) + (fraction ? "." + fraction : "");
}

export function walletDecimalFromMicros(value: string | null) {
  if (value === null || !/^\d+$/.test(value)) return null;
  const micros = BigInt(value);
  const whole = micros / BigInt(1_000_000);
  const fraction = String(micros % BigInt(1_000_000)).padStart(6, "0").replace(/0+$/, "");
  return String(whole) + (fraction ? "." + fraction : "");
}

export function formatWalletMicros(value: string | null, currency = false) {
  return formatWalletDecimal(walletDecimalFromMicros(value), currency);
}
