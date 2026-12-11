import { Badge, Card, DetailList, PageTitle } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";

export default async function ProjectOverview({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { client, project } = await requireProject(projectId);
  const { data: active } = await client.rpc("can_write_project", { p_project_id: projectId });
  return <>
    <PageTitle title="Overview" subtitle={project.name} />
    <Card title="Project details">
      <DetailList label="Project details" items={[
        { label: "Project", value: project.name },
        { label: "Location", value: project.location },
        { label: "Subscription", value: <Badge tone={active ? "positive" : "warning"}>{active ? "Active" : "Historical access"}</Badge> },
      ]} />
    </Card>
  </>;
}
