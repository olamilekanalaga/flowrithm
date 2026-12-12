import Link from "next/link";
import { Card, DetailList, Notice, PageTitle } from "@/components/ui";
import { EmployeeAccessStatus } from "@/features/saas/ai-wallet/access-status";
import { EmployeeWalletSummary } from "@/features/saas/ai-wallet/employee-wallet";
import { canUseEmployeeWallet, formatWalletMicros, requiresWalletApproval } from "@/features/saas/ai-wallet/model";
import { getEmployeeAccessRequest, getEmployeeWallet, getProjectWalletTeamUsage } from "@/features/saas/ai-wallet/server-data";
import { requireProject } from "@/lib/saas/access";
import { requestEmployeeWalletAccess } from "./actions";

const reportDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function displayDay(day: string) {
  const parsed = new Date(day + "T12:00:00Z");
  return Number.isFinite(parsed.getTime()) ? reportDate.format(parsed) : day;
}

type PersonalUsage = {
  enabled: boolean;
  messages_today: number;
  messages_week: number;
  messages_month: number;
  questions_answered_month: number;
  actions_completed_month: number;
  employee_messages_remaining: number | null;
  allowance: { remaining_messages: number; warning_threshold: number } | null;
};

export default async function ProjectAiUsagePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { project, client } = await requireProject(projectId);
  const [response, wallet, request] = await Promise.all([
    client.rpc("my_ai_usage", { p_company_id: project.company_id, p_project_id: projectId }),
    getEmployeeWallet(client, project.company_id, projectId),
    getEmployeeAccessRequest(client, project.company_id, projectId),
  ]);
  const data = response.error ? null : response.data as PersonalUsage | null;
  const remaining = data?.employee_messages_remaining ?? data?.allowance?.remaining_messages ?? null;
  const base = `/app/projects/${projectId}`;
  const askAvailable = wallet && wallet.access_status !== "access_disabled";
  const siteUsage = askAvailable ? await getProjectWalletTeamUsage(client, project.company_id, projectId) : null;

  return <div className="stack">
    <PageTitle title="My AI usage" subtitle={project.name} action={<div className="actions">
      {askAvailable && <Link className="button button-primary" href={base + "/ask"}>Ask Flowgrithm</Link>}
      <Link className="button button-secondary" href={base}>Project overview</Link>
    </div>} />
    {wallet ? <>
      {askAvailable && <Card title="AI wallet"><EmployeeWalletSummary wallet={wallet} /></Card>}
      {wallet.access_status === "access_disabled" && <Notice title="Ask Flowgrithm is inactive">Continue in your authorised manual workspace.</Notice>}
      <EmployeeAccessStatus request={request} requestAccess={requestEmployeeWalletAccess.bind(null, projectId)}
        approvalRequired={requiresWalletApproval(wallet.access_status)} restoredAccess={canUseEmployeeWallet(wallet.access_status)}
        spendingLimit={wallet.access_status === "spending_limit_reached"} />
    </> : !data?.enabled && <Notice title={response.error ? "AI usage is unavailable" : "Ask Flowgrithm is inactive"}>
      Continue in your authorised manual workspace.
    </Notice>}
    {siteUsage && <Card title="Site AI usage">
      <DetailList label="Site AI usage totals" items={[
        { label: "Period", value: displayDay(siteUsage.from) + " to " + displayDay(siteUsage.to) },
        { label: "AI requests", value: siteUsage.requestCount },
        { label: "Credits used", value: formatWalletMicros(siteUsage.consumedCredits) },
        { label: "AI charges", value: formatWalletMicros(siteUsage.chargeGbp, true) },
      ]} />
    </Card>}
    {data && <Card title="Activity">
      <DetailList label="My AI activity" items={[
        { label: "Messages today", value: data.messages_today }, { label: "Messages this week", value: data.messages_week },
        { label: "Messages this month", value: data.messages_month }, { label: "Questions answered this month", value: data.questions_answered_month },
        { label: "Completed actions this month", value: data.actions_completed_month },
        ...(!wallet ? [{ label: "Remaining message allowance", value: remaining ?? "—" }] : []),
      ]} />
    </Card>}
  </div>;
}
