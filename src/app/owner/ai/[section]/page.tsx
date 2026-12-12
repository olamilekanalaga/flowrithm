import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Metrics, Notice, PageTitle } from "@/components/ui";
import { ownerBillingFilter } from "@/features/saas/owner-ai-billing-data";
import { OwnerAiWalletBilling } from "@/features/saas/owner-ai-billing";
import { OwnerAiNavigation, ownerAiSections } from "@/features/saas/owner-ai-navigation";
import { requireOwner } from "@/lib/saas/access";
import { dateLabel, Panel, Records, titleLabel } from "../../_ui";

type PlatformUsage = {
  enabled_companies: number; enabled_projects: number; active_users: number; messages: number;
  provider_requests: number; input_tokens: number; output_tokens: number; image_units: number; completed_actions: number;
};

type Diagnostic = {
  id: string;
  occurred_at: string;
  company_id: string | null;
  project_id: string | null;
  event_kind: string;
  reason_code: string;
};

type Section = keyof typeof ownerAiSections;

function Usage({ data }: { data: PlatformUsage }) {
  return <Metrics items={[
    { label: "AI-enabled companies", value: data.enabled_companies },
    { label: "AI-enabled projects", value: data.enabled_projects },
    { label: "Active AI users", value: data.active_users },
    { label: "Employee messages", value: data.messages },
    { label: "Provider requests", value: data.provider_requests },
    { label: "Input tokens", value: data.input_tokens },
    { label: "Output tokens", value: data.output_tokens },
    { label: "Image usage units", value: data.image_units },
    { label: "Completed actions", value: data.completed_actions },
  ]} />;
}

const initialStatus: Record<Section, { title: string; detail: string }> = {
  usage: { title: "Usage records unavailable", detail: "Platform AI usage appears here when metering is available." },
  billing: { title: "Wallet records unavailable", detail: "Recorded billing data appears here when the wallet database is available." },
  questions: { title: "No live question telemetry", detail: "Product reporting uses structured intent and outcome data." },
  infrastructure: { title: "No provider connected", detail: "A verified account and reconciled billing data are needed to show costs, balances and forecasts." },
  security: { title: "No live AI diagnostics", detail: "Any approved conversation investigation uses strong authentication, defined scope and a separate audit trail." },
  ask: { title: "Ask Flowgrithm is inactive", detail: "Platform operations remain available through the manual workspace." },
};

export default async function PlatformAiPage({ params, searchParams }: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ company?: string | string[]; from?: string | string[]; to?: string | string[]; result?: string | string[] }>;
}) {
  const { section } = await params;
  if (!Object.hasOwn(ownerAiSections, section)) notFound();
  const selected = section as Section;
  const { client } = await requireOwner();
  const now = new Date();
  const query = await searchParams;
  const filter = ownerBillingFilter(query, now);
  const billing = selected === "billing" ? await Promise.all([
    client.rpc("platform_ai_wallet_summary", { p_company_id: filter.companyId, p_from: filter.from, p_to: filter.to }),
    client.rpc("ai_wallet_rate_history"),
    client.from("companies").select("id,name").order("name"),
    client.rpc("owner_ai_metering_registry"),
  ]) : null;
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const usage = selected === "usage" ? await client.rpc("platform_ai_usage", {
    p_from: from.toISOString(), p_to: now.toISOString(),
  }) : null;
  const diagnostics = selected === "security" ? await client.rpc("platform_ai_diagnostics", { p_limit: 100 }) : null;
  const events = Array.isArray(diagnostics?.data) ? diagnostics.data as Diagnostic[] : null;
  const status = initialStatus[selected];
  return <main className="site-container stack">
    <PageTitle title={ownerAiSections[selected]} action={<Link className="button button-secondary" href="/owner">Overview</Link>} />
    <OwnerAiNavigation current={selected} />
    {billing ? <OwnerAiWalletBilling filter={filter} companies={billing[2].data ?? []}
      data={billing[0].data} rates={billing[1].data} registry={billing[3].data} result={query.result}
      asOf={now.toISOString()} promotionKey={randomUUID()} />
      : usage?.data ? <Usage data={usage.data as PlatformUsage} />
      : events ? <Panel title="Recent security events"><Records caption="AI diagnostics"
        columns={["Date", "Event", "Reason", "Company", "Project"]}
        rows={events.map(event => ({ id: event.id, cells: [dateLabel(event.occurred_at), titleLabel(event.event_kind),
          titleLabel(event.reason_code), event.company_id ?? "—", event.project_id ?? "—"] }))} />
      </Panel>
      : <Notice title={status.title}>{status.detail}</Notice>}
  </main>;
}
