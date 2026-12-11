import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, DetailList, Field, Notice, PageTitle } from "@/components/ui";
import { requireUser } from "@/lib/saas/access";
import { resendApplication, signOut } from "@/lib/saas/auth-actions";
import { employeeRoles, roleLabel } from "@/lib/saas/forms";
import { projectResources } from "@/lib/saas/project-nav";

const statuses: Record<string, string> = {
  pending: "Awaiting approval", action_required: "Action required", rejected: "Rejected", revoked: "Access revoked", approved: "Approved",
};

export default async function WorkspaceEntry({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { client, user } = await requireUser();
  const [owner, companies, memberships] = await Promise.all([
    client.rpc("is_platform_owner"),
    client.from("company_memberships").select("company_id").eq("user_id", user.id).eq("status", "approved").eq("role", "company_admin").limit(1),
    client.from("project_memberships").select("project_id, role").eq("user_id", user.id).eq("status", "approved"),
  ]);
  if (owner.data === true) redirect("/owner");
  if (companies.data?.length) redirect("/app/projects");

  const projectIds = (memberships.data ?? []).map(membership => membership.project_id as string);
  if (projectIds.length) {
    const { data: projects } = await client.from("projects").select("id, name, location").in("id", projectIds).order("name");
    if (projects?.length === 1) {
      const project = projects[0];
      const role = memberships.data?.find(row => row.project_id === project.id)?.role ?? "";
      const first = role !== "site_manager" && projectResources(role)[0];
      redirect("/app/projects/" + project.id + (first ? "/" + first.id : ""));
    }
    if (projects?.length) return <main className="site-container">
      <PageTitle title="Projects" />
      <Card>
        <div className="table-scroll" role="region" aria-label="Assigned projects table" tabIndex={0}>
          <table aria-label="Assigned projects">
            <thead><tr><th scope="col">Project</th><th scope="col">Location</th><th scope="col">Workspace</th></tr></thead>
            <tbody>{projects.map(project => <tr key={project.id}><td>{project.name}</td><td>{project.location}</td>
              <td><Link className="button button-ghost" href={"/app/projects/" + project.id}>Open project</Link></td>
            </tr>)}</tbody>
          </table>
        </div>
      </Card>
    </main>;
  }

  const [companyApplications, employeeApplications, values] = await Promise.all([
    client.from("company_applications").select("id, status, decision_note").eq("applicant_user_id", user.id).order("created_at", { ascending: false }),
    client.from("employee_applications").select("id, status, decision_note, requested_role").eq("user_id", user.id).order("created_at", { ascending: false }),
    searchParams,
  ]);

  return <main className="access-content">
    <PageTitle title="Access status" />
    {[owner.error, companies.error, memberships.error, companyApplications.error, employeeApplications.error].some(Boolean) &&
      <Notice title="Workspace status could not be loaded." tone="negative" />}
    {values.error === "application" && <Notice title="Application could not be resubmitted." tone="negative" />}
    {companyApplications.data?.map(application => <Card key={application.id} title="Company registration">
      <DetailList label="Company registration" items={[
        { label: "Status", value: <Badge>{statuses[application.status] ?? application.status}</Badge> },
        { label: "Review note", value: application.decision_note },
      ]} />
    </Card>)}
    {employeeApplications.data?.map(application => <Card key={application.id} title="Project access">
      <DetailList label="Project application" items={[
        { label: "Requested role", value: roleLabel(application.requested_role) },
        { label: "Status", value: <Badge>{statuses[application.status] ?? application.status}</Badge> },
        { label: "Review note", value: application.decision_note },
      ]} />
      {application.status === "action_required" && <form className="stack" action={resendApplication.bind(null, application.id)}>
        <Field label="Requested role"><select name="requested_role" defaultValue={application.requested_role} required>
          {Object.entries(employeeRoles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></Field>
        <button className="button button-primary">Resubmit application</button>
      </form>}
    </Card>)}
    {!companyApplications.data?.length && !employeeApplications.data?.length &&
      <Card title="No assigned workspace">Open your project invitation or register your company.</Card>}
    <div className="actions">
      {!companyApplications.data?.length && <Link className="button button-secondary" href="/register">Register company</Link>}
      <form action={signOut}><button className="button button-ghost">Sign out</button></form>
    </div>
  </main>;
}
