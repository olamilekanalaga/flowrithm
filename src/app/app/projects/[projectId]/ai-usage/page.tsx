import Link from "next/link";
import { Card, Metrics, Notice, PageTitle } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";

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
  const response = await client.rpc("my_ai_usage", { p_company_id: project.company_id, p_project_id: projectId });
  const data = response.error ? null : response.data as PersonalUsage | null;
  const remaining = data?.employee_messages_remaining ?? data?.allowance?.remaining_messages ?? null;
  return <div className="stack">
    <PageTitle title="My AI usage" subtitle={project.name} action={<Link className="button button-secondary" href={`/app/projects/${projectId}`}>Project overview</Link>} />
    {!data?.enabled && <Notice title={response.error ? "AI usage is unavailable" : "Ask Flowgrithm is inactive"}>
      Continue in your authorised manual workspace.
    </Notice>}
    {data && <Card title="Activity">
      <Metrics items={[
        { label: "Messages today", value: data.messages_today }, { label: "Messages this week", value: data.messages_week },
        { label: "Messages this month", value: data.messages_month }, { label: "Questions answered this month", value: data.questions_answered_month },
        { label: "Completed actions this month", value: data.actions_completed_month },
        { label: "Remaining allowance", value: remaining ?? "—" },
      ]} />
    </Card>}
  </div>;
}
