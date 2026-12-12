import { Badge, DetailList } from "@/components/ui";
import { formatWalletMicros, walletStatuses, type EmployeeWallet } from "./model";

export function EmployeeWalletSummary({ wallet }: { wallet: EmployeeWallet }) {
  const status = walletStatuses[wallet.access_status];
  return <DetailList label="My AI wallet" items={[
    { label: "Status", value: <Badge tone={status.tone}>{status.label}</Badge> },
    { label: "Billing mode", value: wallet.billing_mode === "payg" ? "Pay-as-you-go" : "Prepaid" },
    { label: "Available company credits", value: formatWalletMicros(wallet.available_credit_micros) },
    { label: "Balance in GBP", value: formatWalletMicros(wallet.available_gbp_micros, true) },
    ...(wallet.billing_mode === "payg" ? [{
      label: "Available approved spend", value: formatWalletMicros(wallet.payg_available_gbp_micros ?? null, true),
    }] : []),
    { label: "My credits used", value: formatWalletMicros(wallet.personal_consumed_credit_micros) },
    { label: "My AI charges", value: formatWalletMicros(wallet.personal_charge_gbp_micros, true) },
  ]} />;
}
