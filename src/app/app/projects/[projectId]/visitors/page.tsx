import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { Card, Field, Notice, PageTitle } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";
import { saveVisitor } from "./actions";
import { VisitorSubmit } from "./submit";
import { VisitorRecords } from "./visitor-records";

export const metadata = { title: "Visitor register" };

const columns = "id, full_name, organisation, purpose, person_visiting, vehicle_registration, arrived_at, departed_at";
const errors: Record<string, string> = {
  invalid: "Check the visitor details and try again.",
  permission: "Your project role or subscription no longer permits this change.",
  unavailable: "The visitor record could not be saved. Try again.",
};

export default async function VisitorsPage({ params, searchParams }: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const { client, project, role } = await requireProject(projectId);
  if (!["company_admin", "site_manager", "supervisor", "traffic_marshal"].includes(role)) notFound();
  const [open, completed, permission] = await Promise.all([
    client.from("project_visitor_visits").select(columns).eq("project_id", projectId)
      .is("departed_at", null).order("arrived_at", { ascending: false }),
    client.from("project_visitor_visits").select(columns).eq("project_id", projectId)
      .not("departed_at", "is", null).order("departed_at", { ascending: false }).limit(50),
    role === "traffic_marshal" ? client.rpc("can_write_project", {
      p_project_id: projectId, p_allowed_roles: ["traffic_marshal"],
    }) : Promise.resolve({ data: false }),
  ]);
  const writable = permission.data === true;
  const error = query.error && Object.hasOwn(errors, query.error) ? errors[query.error] : "";
  const saved = query.saved === "arrival" ? "Visitor arrival recorded"
    : query.saved === "departure" ? "Visitor departure recorded" : "";

  return <div className="stack">
    <PageTitle title="Visitor register" subtitle={project.name}
      action={writable ? <a className="button button-secondary" href="#visitor-arrival">Log visitor</a> : undefined} />
    {error && <Notice title={error} tone="negative" />}
    {saved && <Notice title={saved} tone="positive" />}
    <VisitorRecords current={open.data} completed={completed.data} projectId={projectId} writable={writable} />
    {writable && <section id="visitor-arrival"><Card title="Record visitor arrival">
      <form action={saveVisitor.bind(null, projectId, "arrival")} className="stack">
        <input type="hidden" name="visit_id" value={randomUUID()} />
        <div className="form-grid">
          <Field label="Full name"><input name="name" maxLength={120} required /></Field>
          <Field label="Organisation (optional)"><input name="organisation" maxLength={120} /></Field>
          <Field label="Purpose"><input name="purpose" maxLength={200} required /></Field>
          <Field label="Person visiting (optional)"><input name="person_visiting" maxLength={120} /></Field>
          <Field label="Vehicle registration (optional)"><input name="vehicle_registration" maxLength={16} autoCapitalize="characters" /></Field>
        </div>
        <div className="actions"><VisitorSubmit label="Record arrival" /></div>
      </form>
    </Card></section>}
  </div>;
}
