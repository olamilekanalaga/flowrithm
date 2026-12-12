import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, DetailList, Field, Notice, PageTitle } from "@/components/ui";
import { SiteHeader } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";
import { signOut } from "@/lib/saas/auth-actions";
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
  const phone = formText(form, "phone") || null;
  if (!names.full_name || names.full_name.length > 120 || (phone?.length ?? 0) > 40
    || Object.values(names).slice(1).some(value => (value?.length ?? 0) > 80)) {
    redirect("/profile?error=1");
  }
  const { data, error } = await client.from("profiles").update({ ...names, phone }).eq("id", user.id).select("id").maybeSingle();
  redirect(error || !data ? "/profile?error=1" : "/profile?saved=1");
}

export default async function Profile({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { client, user } = await requireUser();
  const [profile, owner, companyMemberships, projectMemberships, applications, activity, sitePermissions, values] = await Promise.all([
    client.from("profiles").select("full_name, first_name, middle_name, last_name, email, phone, created_at").eq("id", user.id).maybeSingle(),
    client.rpc("is_platform_owner"),
    client.from("company_memberships").select("company_id, role, status, approved_at").eq("user_id", user.id),
    client.from("project_memberships").select("project_id, role, status, approved_at").eq("user_id", user.id),
    client.from("employee_applications").select("id, requested_role, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    client.from("audit_logs").select("id, action, created_at").eq("actor_user_id", user.id).order("created_at", { ascending: false }).limit(20),
    client.rpc("my_site_management_permissions"),
    searchParams,
  ]);

  const projects = (projectMemberships.data ?? []).map(entry => entry.project_id);
  const assigned = projects.length ? await client.from("projects").select("id, company_id, name").in("id", projects) : { data: [] };
  const companyIds = [...new Set([...(companyMemberships.data ?? []).map(entry => entry.company_id), ...(assigned.data ?? []).map(entry => entry.company_id)])];
  const companies = companyIds.length ? await client.from("companies").select("id, name").in("id", companyIds) : { data: [] };
  const configuredPermissions = new Map(
    ((sitePermissions.data ?? []) as { project_id: string; publish_instructions: boolean; approve_receipts: boolean }[])
      .map(row => [row.project_id, row]),
  );
  const subscriptions = [
    ...(companyMemberships.data ?? []).map(entry => ({
      id: "company-" + entry.company_id, company: companies.data?.find(company => company.id === entry.company_id)?.name ?? "—",
      project: "—", role: roleLabel(entry.role), status: entry.status, permissions: "Company management",
    })),
    ...(projectMemberships.data ?? []).map(entry => {
      const project = assigned.data?.find(project => project.id === entry.project_id);
      const capabilities = configuredPermissions.get(entry.project_id);
      const permissions = [
        capabilities?.publish_instructions ? "Publish instructions" : "",
        capabilities?.approve_receipts ? "Approve receipts" : "",
      ].filter(Boolean).join(", ");
      return { id: "project-" + entry.project_id, project: project?.name ?? "—",
        company: companies.data?.find(company => company.id === project?.company_id)?.name ?? "—",
        role: roleLabel(entry.role), status: entry.status, permissions };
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
          <Field label="Phone"><input name="phone" type="tel" autoComplete="tel" defaultValue={profile.data.phone ?? ""} maxLength={40} /></Field>
          <DetailList label="Personal details" items={[
            { label: "Email", value: user.email },
            { label: "Profile photo", value: "—" },
            { label: "Registered", value: date.format(new Date(profile.data.created_at)) },
          ]} />
          <div className="actions"><button className="button button-primary">Save profile</button></div>
        </form> : <Notice title="Profile details are unavailable." tone="warning" />}
      </Card>
      <div className="stack">
        <Card title="Employment">
          {owner.data === true ? <DetailList label="Platform access" items={[{ label: "Approved role", value: "Platform Owner" }]} /> :
            <div className="table-scroll" role="region" aria-label="Employment table" tabIndex={0}><table aria-label="Employment">
              <thead><tr><th scope="col">Company</th><th scope="col">Project</th><th scope="col">Job title</th><th scope="col">Status</th><th scope="col">Site Management permissions</th></tr></thead>
              <tbody>{subscriptions.length ? subscriptions.map(row => <tr key={row.id}>
                <td>{row.company}</td><td>{row.project}</td><td>{row.status === "approved" ? row.role : "—"}</td><td><Badge>{row.status}</Badge></td><td>{row.status === "approved" ? row.permissions || "—" : "—"}</td>
              </tr>) : <tr><td className="table-empty" colSpan={5}>No approved assignments.</td></tr>}</tbody>
            </table></div>}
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
