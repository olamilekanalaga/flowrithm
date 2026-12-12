import { notFound, redirect } from "next/navigation";
import { Card, EmptyState, Notice, PageTitle } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";
import { roleLabel } from "@/lib/saas/forms";

type Assignment = {
  membership_id: string;
  full_name: string;
  job_role: string;
  publish_instructions: boolean;
  approve_receipts: boolean;
};

async function savePermissions(projectId: string, memberId: string, form: FormData) {
  "use server";
  const { client, companyAdmin } = await requireProject(projectId);
  if (!companyAdmin) notFound();

  const { error } = await client.rpc("set_site_management_permissions", {
    target_project_id: projectId,
    target_membership_id: memberId,
    allow_instructions: form.has("publish_instructions"),
    allow_receipts: form.has("approve_receipts"),
  });
  redirect(`/app/projects/${projectId}/permissions?${error ? "error" : "saved"}=1`);
}

export default async function SitePermissions({
  params, searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { projectId } = await params;
  const { client, project, companyAdmin } = await requireProject(projectId);
  if (!companyAdmin) notFound();
  const [team, feedback] = await Promise.all([
    client.rpc("site_management_team", { target_project_id: projectId }),
    searchParams,
  ]);
  const members = (team.data ?? []) as Assignment[];

  return <>
    <PageTitle title="Site permissions" subtitle={project.name} />
    {feedback.saved && <Notice tone="positive" title="Permissions saved." />}
    {feedback.error && <Notice tone="negative" title="Permissions could not be saved." />}
    <Card title="Site Management assignments">
      {team.error ? <Notice tone="negative" title="Assignments could not be loaded." /> : members.length ? (
        <div className="table-scroll" role="region" aria-label="Site Management assignments table" tabIndex={0}>
          <table aria-label="Site Management assignments">
            <thead><tr><th scope="col">Employee</th><th scope="col">Role</th><th scope="col">Permissions</th></tr></thead>
            <tbody>{members.map(({ membership_id, full_name, job_role, publish_instructions, approve_receipts }) => (
              <tr key={membership_id}>
                <th scope="row" style={{ whiteSpace: "normal", minWidth: "9rem" }}>{full_name}</th>
                <td>{roleLabel(job_role)}</td>
                <td>
                  <form className="stack" action={savePermissions.bind(null, projectId, membership_id)}
                    aria-label={`Permissions for ${full_name}`}>
                    <div className="actions">
                      <label><input type="checkbox" name="publish_instructions" defaultChecked={publish_instructions} /> Publish instructions</label>
                      <label><input type="checkbox" name="approve_receipts" defaultChecked={approve_receipts} /> Approve receipts</label>
                    </div>
                    <div className="actions"><button className="button button-secondary">Save permissions</button></div>
                  </form>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <EmptyState title="No Site Management assignments" />}
    </Card>
  </>;
}
