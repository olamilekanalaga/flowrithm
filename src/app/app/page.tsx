import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, Notice, PageTitle } from "@/components/ui";
import { Records } from "@/app/owner/_ui";
import { requireUser } from "@/lib/saas/access";
import { signOut } from "@/lib/saas/auth-actions";
import { roleLabel } from "@/lib/saas/forms";
import { projectResources } from "@/lib/saas/project-nav";

const statuses: Record<string, string> = {
  pending: "Awaiting approval", action_required: "Action required", rejected: "Rejected", revoked: "Access revoked", approved: "Approved",
};

export default async function WorkspaceEntry() {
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
      const first = projectResources(role)[0];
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

  const [companyApplications, employeeApplications] = await Promise.all([
    client.from("company_applications").select("id, status, decision_note").eq("applicant_user_id", user.id).order("created_at", { ascending: false }),
    client.from("employee_applications").select("id, status, decision_note, requested_role").eq("user_id", user.id).order("created_at", { ascending: false }),
  ]);
  const applications = [
    ...(companyApplications.data ?? []).map(application => ({
      id: `company-${application.id}`,
      cells: ["Company registration", "—", <Badge key="status">{statuses[application.status] ?? application.status}</Badge>,
        application.decision_note ?? "—"],
    })),
    ...(employeeApplications.data ?? []).map(application => ({
      id: `project-${application.id}`,
      cells: ["Project access", roleLabel(application.requested_role), <Badge key="status">{statuses[application.status] ?? application.status}</Badge>,
        application.decision_note ?? "—"],
    })),
  ];

  return <main className="access-content">
    <PageTitle title="Access status" />
    {[owner.error, companies.error, memberships.error, companyApplications.error, employeeApplications.error].some(Boolean) &&
      <Notice title="Workspace status could not be loaded." tone="negative" />}
    {applications.length > 0 ? <Card title="Applications">
      <Records caption="Applications" columns={["Application", "Requested role", "Status", "Review note"]} rows={applications} />
    </Card> : <Card title="No assigned workspace">Open your project invitation or register your company.</Card>}
    <div className="actions">
      <Link className="button button-secondary" href="/join">Use an invitation</Link>
      {!companyApplications.data?.length && <Link className="button button-secondary" href="/register">Register company</Link>}
      <form action={signOut}><button className="button button-ghost">Sign out</button></form>
    </div>
  </main>;
}
