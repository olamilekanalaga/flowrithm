import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, DetailList, Field, Notice, PageTitle } from "@/components/ui";
import { recordAllocationActual } from "@/features/saas-bulk-allocation/actions";
import { PublishButton } from "@/features/saas-bulk-allocation/editor";
import { allocationResult, type GateAllocation } from "@/features/saas-bulk-allocation/model";
import { requireProject } from "@/lib/saas/access";

export const metadata = { title: "Gate allocation observation" };

export default async function GateAllocationPage({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ visit?: string; result?: string; error?: string }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const { client, role } = await requireProject(projectId);
  if (role !== "traffic_marshal" || !query.visit || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(query.visit)) notFound();
  const [visit, allocations, writable] = await Promise.all([
    client.from("op_visits").select("id,reference,vehicle_plate,observed_quantity,observed_unit").eq("project_id", projectId)
      .eq("id", query.visit).maybeSingle(),
    client.rpc("gate_bulk_allocation_options", { p_project_id: projectId, p_visit_id: query.visit }),
    client.rpc("can_write_project", { p_project_id: projectId, p_allowed_roles: ["traffic_marshal"] }),
  ]);
  if (!visit.data) notFound();
  const back = <Link className="button button-secondary" href={`/app/projects/${projectId}/gate?visit=${query.visit}`}>Back to visit</Link>;
  if (allocations.error || writable.error) return <><PageTitle title="Allocation observation" action={back} /><Notice title="Allocation is temporarily unavailable." tone="negative" /></>;
  const options = (allocations.data ?? []) as GateAllocation[];
  return <>
    <PageTitle title="Allocation observation" subtitle={visit.data.reference + " · " + visit.data.vehicle_plate} action={back} />
    {query.error && <Notice title={query.error === "forbidden" ? "The project is read-only for this account." : "Check the quantity, unit, and vehicle count."} tone="negative" />}
    {query.result && allocationResult[query.result] && <Notice title={allocationResult[query.result]} tone={query.result === "applied" ? "positive" : "warning"} />}
    <Card title="Confirmed routing">
      {!options.length && <p>No eligible bulk allocation remaining</p>}
      <div className="stack">
        {options.map(route => <details key={route.portion_id}>
          <summary>{route.reference} · {route.location} · {route.remaining_quantity} {route.unit} remaining</summary>
          {!route.sequence_ready && <Badge tone="warning">Earlier allocation pending</Badge>}
          <DetailList label={route.reference + " approved route"} items={[
            { label: "Entry gate", value: route.gate },
            { label: "Instructions for Traffic Marshal", value: route.instructions },
            { label: "Site contact", value: route.site_contact },
          ]} />
        </details>)}
      </div>
    </Card>
    {writable.data === true && <Card title="Actual movement">
      <form className="stack" action={recordAllocationActual.bind(null, projectId, query.visit, randomUUID())}>
        <div className="form-grid">
          <Field label="Approved allocation"><select name="portion">
            <option value="">No confirmed allocation selected</option>
            {options.map(route => <option key={route.portion_id} value={route.portion_id} disabled={!route.sequence_ready}>
              {route.reference} · {route.location} · {route.remaining_quantity} {route.unit} remaining
            </option>)}
          </select></Field>
          <Field label="Actual unloading or activity location"><input name="actual_location" maxLength={250} /></Field>
          <Field label="Measured quantity"><input type="number" min=".001" max="9999999.999" step=".001" name="actual_quantity" /></Field>
          <Field label="Measured unit"><input name="actual_unit" maxLength={30} /></Field>
        </div>
        <label className="checkbox-row"><input type="checkbox" name="count_vehicle" value="yes" /> Count one vehicle when the scheduled unit is loads</label>
        <div className="actions"><PublishButton>Record actual movement</PublishButton></div>
      </form>
    </Card>}
  </>;
}
