"use client";

import { useState } from "react";
import { Badge, Card, Field } from "@/components/ui";
import { demoProjectName, defaultAiProject } from "./ai-commercial-data";
import { enableReviewWalletPayg, exhaustReviewWallet, topUpReviewWallet, useReviewWallet } from "./ai-wallet-review-data";
import { reviewRoles } from "./review-navigation";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";

const amount = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const num = new Intl.NumberFormat("en-GB");
const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

export function ReviewCompanyAiWallet() {
  const wallet = useReviewWallet();
  const [flow, setFlow] = useState<"package" | "payg" | null>(null);
  const [consent, setConsent] = useState(false);
  const [limit, setLimit] = useState("25");
  const [site, setSite] = useState("");
  const scopes = [...new Set(wallet.transactions.flatMap(entry => entry.scope ? [entry.scope] : []))];
  const filtered = wallet.transactions.filter(entry => !site || entry.scope === site);
  const remaining = wallet.purchasedCredits > 0 ? Math.floor(wallet.availableCredits * 100 / wallet.purchasedCredits) : 0;
  const status = wallet.mode === "payg" ? wallet.paygLimitMinor <= wallet.paygSpentMinor
    ? ["Spending limit reached", "negative"] as const : ["Pay-as-you-go active", "positive"] as const
    : remaining <= 0 ? ["Exhausted", "negative"] as const : remaining <= 5 ? ["Critical balance", "negative"] as const
      : remaining <= 20 ? ["Low balance", "warning"] as const : ["Active", "positive"] as const;

  return <div className="stack">
    <Card title="Company AI wallet" action={<Badge>Fictional review</Badge>}>
      <ReviewFactTable label="Wallet balance and billing mode" rows={[
        { label: "Status", value: <Badge tone={status[1]}>{status[0]}</Badge> },
        { label: "Available credits", value: num.format(wallet.availableCredits) },
        { label: "GBP equivalent", value: amount.format(wallet.availableCredits / 100) },
        { label: "Purchased credits", value: num.format(wallet.purchasedCredits) },
        { label: "Consumed credits", value: num.format(wallet.consumedCredits) },
        { label: "Remaining", value: remaining + "%" },
        { label: "Billing mode", value: wallet.mode === "prepaid" ? "Prepaid" : "Pay-as-you-go" },
        { label: "Last top-up", value: time.format(new Date(wallet.transactions.findLast(entry => entry.kind === "package")?.at ?? "2026-12-14")) },
        ...(wallet.mode === "payg" ? [{ label: "Period spend / limit", value: amount.format(wallet.paygSpentMinor / 100) + " / " + amount.format(wallet.paygLimitMinor / 100) }] : []),
      ]} />
      <div className="actions">
        <button type="button" className="button button-primary" onClick={() => { setFlow("package"); setConsent(false); }}>Buy £25 AI package</button>
        <button type="button" className="button button-secondary" onClick={() => { setFlow("payg"); setConsent(false); }}>Enable pay-as-you-go</button>
        <button type="button" className="button button-secondary" onClick={exhaustReviewWallet}>Simulate exhaustion</button>
      </div>
      {flow && <form className="stack" onSubmit={event => {
        event.preventDefault();
        if (!consent) return;
        if (flow === "package") topUpReviewWallet();
        else enableReviewWalletPayg(Math.round(Number(limit) * 100));
        setFlow(null);
      }}>
        <ReviewFactTable label="Confirm fictional funding" rows={flow === "package" ? [
          { label: "One-time payment", value: "£25.00" }, { label: "Credit package", value: "2,500 credits" },
        ] : [
          { label: "Period", value: "Current monthly review cycle" },
          { label: "Billing limit", value: <Field label="Monthly limit in GBP"><input type="number" min="1" max="1000" step="0.01" value={limit} onChange={event => setLimit(event.target.value)} required /></Field> },
          { label: "Payment method", value: "Fictional test card" },
        ]} />
        <label className="actions"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />Confirm simulated funding</label>
        <div className="actions">
          <button type="submit" className="button button-primary" disabled={!consent || flow === "payg" && Number(limit) * 100 <= wallet.paygSpentMinor}>Confirm</button>
          <button type="button" className="button button-secondary" onClick={() => setFlow(null)}>Cancel</button>
        </div>
      </form>}
    </Card>
    <Card title="AI access requests">
      <ReviewMatrix label="AI access requests" columns={["Employee", "Department", "Site", "Requested", "Status"]}
        rows={wallet.requests.map(item => [
          reviewRoles[item.role].actor, reviewRoles[item.role].label, demoProjectName(item.scope || defaultAiProject), time.format(new Date(item.at)),
          <Badge key={item.id} tone={item.status === "restored" ? "positive" : "warning"}>{item.status === "restored" ? "Restored" : "Awaiting approval"}</Badge>,
        ])} empty="No requests" />
    </Card>
    <Card title="Transaction history">
      <Field label="Filter by site"><select value={site} onChange={event => setSite(event.target.value)}>
        <option value="">All sites</option>
        {scopes.map(scope => <option key={scope} value={scope}>{demoProjectName(scope)}</option>)}
      </select></Field>
      <ReviewMatrix label="Wallet transactions" columns={["Date", "Transaction", "Employee", "Site", "Credits", "Amount"]}
        rows={filtered.slice().reverse().map(entry => [
          time.format(new Date(entry.at)), entry.kind === "package" ? "Credit purchase" : entry.kind === "usage" ? "AI consumption" : "Exhaustion simulation",
          entry.role ? reviewRoles[entry.role].actor : "—", entry.scope ? demoProjectName(entry.scope) : "Company",
          num.format(entry.credits), amount.format(entry.minor / 100),
        ])} />
    </Card>
  </div>;
}
