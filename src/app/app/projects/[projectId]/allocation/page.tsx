import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, DetailList, EmptyState, Notice, PageTitle } from "@/components/ui";
import { AllocationEditor } from "@/features/saas-bulk-allocation/editor";
import { publishAllocation } from "@/features/saas-bulk-allocation/actions";
import { allocationResult, type AllocationWorkspace } from "@/features/saas-bulk-allocation/model";
import { requireProject } from "@/lib/saas/access";

export const metadata = { title: "Bulk routing allocations" };

const errors: Record<string, string> = {
  stale: "The allocation plan changed. Review the current version before publishing.",
  forbidden: "Routing approval is unavailable for this account or project.",
  invalid: "Check quantities, routing fields, and sequence before publishing.",
};

export default async function BulkAllocationPage({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const { client, role } = await requireProject(projectId);
  if (!["company_admin", "site_manager", "supervisor"].includes(role)) notFound();
  const { data, error } = await client.rpc("bulk_routing_workspace", { p_project_id: projectId });
  const back = <Link className="button button-secondary" href={`/app/projects/${projectId}/site-management`}>Site Management</Link>;
  if (error) return <><PageTitle title="Bulk routing allocations" action={back} /><Notice title="Routing is temporarily unavailable." tone="negative" /></>;
  if (!data) notFound();
  const workspace = data as AllocationWorkspace;
  const eligible = workspace.schedules.filter(load => !load.separate_routing_at);
  const reminders = [
    { label: "Missing allocation", value: workspace.reminders.missing },
    { label: "Partially allocated", value: workspace.reminders.partial },
    { label: "Missing tomorrow", value: workspace.reminders.tomorrow_missing },
    { label: "Excess observed", value: workspace.reminders.excess },
    { label: "Revisions published", value: workspace.reminders.revised },
    { label: "Actuals without allocation", value: workspace.reminders.unallocated_actuals },
  ];
  return <>
    <PageTitle title="Bulk routing allocations" action={back} />
    {query.error && errors[query.error] && <Notice title={errors[query.error]} tone="negative" />}
    {query.saved === "1" && <Notice title="Allocation published." tone="positive" />}
    <Card title="Allocation overview"><DetailList label="Allocation overview" items={reminders} /></Card>
    {workspace.can_publish && <Card title="Allocation planner" action={<Badge>Version {workspace.version}</Badge>}>
      {eligible.length || workspace.portions.length ? <AllocationEditor schedules={eligible}
        portions={workspace.portions} version={workspace.version} action={publishAllocation.bind(null, projectId)} />
        : <EmptyState title="No scheduled lines to allocate" />}
    </Card>}
    <Card title="Published allocations">
      {!workspace.portions.length ? <EmptyState title="No bulk allocations published" /> : <div className="stack">
        {workspace.portions.map(portion => <details key={portion.id}>
          <summary>{portion.reference} · {portion.location} · {portion.remaining} {portion.unit} remaining</summary>
          <DetailList label={portion.reference + " published allocation"} items={[
            { label: "Allocated", value: `${portion.quantity} ${portion.unit}` },
            { label: "Entry gate", value: portion.gate },
            { label: "Instructions for Traffic Marshal", value: portion.instructions },
            { label: "Site contact", value: portion.site_contact },
            { label: "Mode", value: portion.mode === "sequential" ? "Sequence " + portion.priority : "Confirmed alternatives" },
            { label: "Published", value: `Version ${portion.version} · ${portion.published_by}` },
          ]} />
        </details>)}
      </div>}
    </Card>
    <Card title="Gate observations">
      {!workspace.observations.length ? <EmptyState title="No allocation observations recorded" /> : <div className="stack">
        {workspace.observations.map(event => <details key={event.id}>
          <summary>{[event.actual_location || event.planned_location, allocationResult[event.result] ?? event.result].filter(Boolean).join(" · ")}</summary>
          <DetailList label="Gate observation" items={[
            { label: "Actual quantity", value: event.observed_quantity === null ? "—" : `${event.observed_quantity} ${event.observed_unit}` },
            { label: "Approved location", value: event.planned_location },
            { label: "Actual location", value: event.actual_location },
            { label: "Applied to allocation", value: event.consumed_quantity },
          ]} />
        </details>)}
      </div>}
    </Card>
  </>;
}
