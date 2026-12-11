import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, DetailList, Field, Notice, PageTitle } from "@/components/ui";
import { SiteHeader } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";
import { signOut } from "@/lib/saas/auth-actions";
import { employmentRequirements } from "@/lib/saas/employment";
import { formText, roleLabel } from "@/lib/saas/forms";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });

async function saveProfile(form: FormData) {
  "use server";
  const { client, user } = await requireUser();
  const names = {
    full_name: formText(form, "full_name"),
    first_name: formText(form, "first_name") || null,
    middle_name: formText(form, "middle_name") || null,
    last_name: formText(form, "last_name") || null,
  };
  if (!names.full_name || names.full_name.length > 120 || Object.values(names).slice(1).some(value => (value?.length ?? 0) > 80)) {
    redirect("/profile?error=1");
  }
  const { data, error } = await client.from("profiles").update(names).eq("id", user.id).select("id").maybeSingle();
  redirect(error || !data ? "/profile?error=1" : "/profile?saved=1");
}

export default async function Profile({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { client, user } = await requireUser();
  const [profile, owner, companyMemberships, projectMemberships, applications, activity, values] = await Promise.all([
    client.from("profiles").select("full_name, first_name, middle_name, last_name, email, phone, created_at").eq("id", user.id).maybeSingle(),
    client.rpc("is_platform_owner"),
    client.from("company_memberships").select("company_id, role, status, approved_at").eq("user_id", user.id),
    client.from("project_memberships").select("project_id, role, status, approved_at").eq("user_id", user.id),
    client.from("employee_applications").select("id, requested_role, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    client.from("audit_logs").select("id, action, created_at").eq("actor_user_id", user.id).order("created_at", { ascending: false }).limit(20),
    searchParams,
  ]);

  const projects = (projectMemberships.data ?? []).map(entry => entry.project_id);
  const assigned = projects.length ? await client.from("projects").select("id, company_id, name").in("id", projects) : { data: [] };
  const companyIds = [...new Set([...(companyMemberships.data ?? []).map(entry => entry.company_id), ...(assigned.data ?? []).map(entry => entry.company_id)])];
  const [companies, requirements] = companyIds.length ? await Promise.all([
    client.from("companies").select("id, name").in("id", companyIds),
    client.from("employment_requirements").select("company_id, kind, required").in("company_id", companyIds).eq("required", true),
  ]) : [{ data: [] }, { data: [] }];
  const subscriptions = [
    ...(companyMemberships.data ?? []).map(entry => ({
      id: "company-" + entry.company_id, company: companies.data?.find(company => company.id === entry.company_id)?.name ?? "—",
      project: "—", role: roleLabel(entry.role), status: entry.status, approved: entry.approved_at,
    })),
    ...(projectMemberships.data ?? []).map(entry => {
      const project = assigned.data?.find(project => project.id === entry.project_id);
      return { id: "project-" + entry.project_id, project: project?.name ?? "—",
        company: companies.data?.find(company => company.id === project?.company_id)?.name ?? "—",
        role: roleLabel(entry.role), status: entry.status, approved: entry.approved_at };
    }),
  ];

  return <><SiteHeader signedIn /><main className="site-container">
    <PageTitle title="Profile" />
    {values.saved && <Notice title="Profile saved." tone="positive" />}
    {values.error && <Notice title="Profile could not be saved." tone="negative" />}
    <div className="detail-grid">
      <Card title="Personal information">
        {profile.data ? <form action={saveProfile} className="stack">
          <Field label="Full name"><input name="full_name" defaultValue={profile.data.full_name} maxLength={120} required /></Field>
          <div className="form-grid">
            <Field label="First name"><input name="first_name" defaultValue={profile.data.first_name ?? ""} maxLength={80} /></Field>
            <Field label="Middle name"><input name="middle_name" defaultValue={profile.data.middle_name ?? ""} maxLength={80} /></Field>
            <Field label="Last name"><input name="last_name" defaultValue={profile.data.last_name ?? ""} maxLength={80} /></Field>
          </div>
          <DetailList label="Personal details" items={[
            { label: "Email", value: user.email },
            { label: "Profile photo", value: "—" },
            { label: "Date of birth", value: "—" },
            { label: "Residential address", value: "—" },
            { label: "Postcode", value: "—" },
            { label: "Phone", value: profile.data.phone },
            { label: "Registered", value: date.format(new Date(profile.data.created_at)) },
          ]} />
          <div className="actions"><button className="button button-primary">Save profile</button></div>
        </form> : <Notice title="Profile details are unavailable." tone="warning" />}
      </Card>
      <div className="stack">
        <Card title="Employment">
          {owner.data === true ? <DetailList label="Platform access" items={[{ label: "Approved role", value: "Platform Owner" }]} /> :
            <div className="table-scroll" role="region" aria-label="Employment table" tabIndex={0}><table aria-label="Employment">
              <thead><tr><th scope="col">Company</th><th scope="col">Project</th><th scope="col">Approved role</th><th scope="col">Status</th></tr></thead>
              <tbody>{subscriptions.length ? subscriptions.map(row => <tr key={row.id}>
                <td>{row.company}</td><td>{row.project}</td><td>{row.status === "approved" ? row.role : "—"}</td><td><Badge>{row.status}</Badge></td>
              </tr>) : <tr><td className="table-empty" colSpan={4}>No approved assignments.</td></tr>}</tbody>
            </table></div>}
        </Card>
        <Card title="Documents">
          <DetailList label="Document requirements" items={Object.entries(employmentRequirements)
            .filter(([kind]) => ["passport", "right_to_work", "cscs_card", "qualification", "training_certificate"].includes(kind))
            .map(([kind, label]) => ({ label, value: requirements.data?.some(row => row.kind === kind) ? "Company requirement recorded" : "—" }))} />
          <Notice title="Document collection disabled" />
        </Card>
      </div>
    </div>
    <div className="detail-grid">
      <Card title="My records"><div className="table-scroll" role="region" aria-label="My applications table" tabIndex={0}><table aria-label="My applications">
        <thead><tr><th scope="col">Requested role</th><th scope="col">Status</th><th scope="col">Submitted</th></tr></thead>
        <tbody>{applications.data?.length ? applications.data.map(row => <tr key={row.id}>
          <td>{roleLabel(row.requested_role)}</td><td>{row.status}</td><td>{date.format(new Date(row.created_at))}</td>
        </tr>) : <tr><td className="table-empty" colSpan={3}>No applications.</td></tr>}</tbody>
      </table></div></Card>
      <Card title="Activity"><div className="table-scroll" role="region" aria-label="My activity table" tabIndex={0}><table aria-label="My activity">
        <thead><tr><th scope="col">Activity</th><th scope="col">Date</th></tr></thead>
        <tbody>{activity.data?.length ? activity.data.map(row => <tr key={row.id}>
          <td>{row.action.replaceAll(/[._]/g, " ")}</td><td>{date.format(new Date(row.created_at))}</td>
        </tr>) : <tr><td className="table-empty" colSpan={2}>No recorded activity.</td></tr>}</tbody>
      </table></div></Card>
    </div>
    <Card title="Security"><div className="actions">
      <Link className="button button-secondary" href="/reset-password">Change password</Link>
      <form action={signOut}><button className="button button-ghost">Sign out</button></form>
    </div></Card>
  </main></>;
}
