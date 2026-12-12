import Link from "next/link";
import { Badge, Card, DetailList, Metrics, PageTitle } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";
import { canOpenProjectResource } from "@/lib/saas/project-nav";
import { getProjectReminderCounts } from "@/lib/saas/project-signals";

const projectDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", dateStyle: "short" });

export default async function ProjectOverview({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { client, project, role } = await requireProject(projectId);
  const base = `/app/projects/${projectId}`;
  const gate = canOpenProjectResource(role, "gate");
  const visitors = canOpenProjectResource(role, "visitors");
  const routing = canOpenProjectResource(role, "site-management");
  const today = projectDate.format(new Date());
  const [entitlement, reminders, expected, onSite, departed, visitorCount, routingCount] = await Promise.all([
    client.rpc("can_write_project", { p_project_id: projectId }),
    getProjectReminderCounts(client, projectId),
    gate ? client.from("op_loads").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("scheduled_date", today) : null,
    gate ? client.from("op_visits").select("id", { count: "exact", head: true }).eq("project_id", projectId).is("departed_at", null) : null,
    gate ? client.from("op_visits").select("id", { count: "exact", head: true }).eq("project_id", projectId).not("departed_at", "is", null) : null,
    visitors ? client.from("project_visitor_visits").select("id", { count: "exact", head: true })
      .eq("project_id", projectId).is("departed_at", null) : null,
    routing ? client.from("op_loads").select("id", { count: "exact", head: true })
      .eq("project_id", projectId).is("approved_at", null) : null,
  ]);
  const stats = [
    ...(routingCount ? [{ label: "Activities requiring instructions", value: routingCount.count ?? "—" }] : []),
    ...(expected ? [{ label: role === "traffic_marshal" ? "Published activities today" : "Expected today", value: expected.count ?? "—" }] : []),
    ...(onSite ? [{ label: "Vehicles on site", value: onSite.count ?? "—" }] : []),
    ...(departed ? [{ label: "Recorded departures", value: departed.count ?? "—" }] : []),
    ...(visitorCount ? [{ label: "Visitors on site", value: visitorCount.count ?? "—" }] : []),
  ];

  return <>
    <PageTitle title="Overview" subtitle={project.name} />
    {stats.length > 0 && <Metrics items={stats} />}
    <Card title="Project details">
      <DetailList label="Project details" items={[
        { label: "Location", value: project.location },
        { label: "Subscription", value: <Badge tone={entitlement.data ? "positive" : "warning"}>{entitlement.data ? "Active" : "Historical access"}</Badge> },
      ]} />
      {reminders?.some(item => item.total > 0) && <div className="actions">
        <Link className="button button-secondary" href={base + "/notifications"}>Review notifications</Link>
      </div>}
    </Card>
  </>;
}
