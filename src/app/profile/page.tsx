import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Badge, Card, DetailList, Field, Notice } from "@/components/ui";
import { SiteHeader } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";
import { signOut } from "@/lib/saas/auth-actions";
import { authPath, formText, roleLabel } from "@/lib/saas/forms";
import { profileAvatarChangesConfigured, profileAvatarUrl } from "@/lib/saas/profile-avatar";
import { ProfilePhotoEditor } from "./profile-photo";
import styles from "./profile.module.css";

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });

const profileRows = [
  { view: "photo", label: "Change profile photo", icon: "M4 7h3l2-3h6l2 3h3v13H4zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0" },
  { view: "personal", label: "Personal information", icon: "M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0" },
  { view: "security", label: "Account & security", icon: "M12 22s7-3.5 7-10V6l-7-3-7 3v6c0 6.5 7 10 7 10zm-3-10 2 2 4-4" },
  { view: "activity", label: "My activity & AI usage", icon: "M4 4v16h16M7 14l4-4 3 3 5-6" },
] as const;

const assignmentStatuses = {
  pending: { tone: "warning", label: "Awaiting approval" },
  action_required: { tone: "warning", label: "Action required" },
  approved: { tone: "positive", label: "Approved" },
  rejected: { tone: "negative", label: "Rejected" },
  revoked: { tone: "negative", label: "Revoked" },
} as const;

type ProfileQuery = { view?: string | string[]; project?: string | string[]; saved?: string; error?: string };

function formattedDate(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? date.format(parsed) : "—";
}

function AssignmentStatus({ value }: { value: string }) {
  const status = assignmentStatuses[value as keyof typeof assignmentStatuses];
  return <Badge tone={status?.tone}>{status?.label ?? value}</Badge>;
}

async function saveProfile(projectId: string | null, form: FormData) {
  "use server";
  const { client, user } = await requireUser();
  const names = {
    full_name: formText(form, "full_name"),
    first_name: formText(form, "first_name") || null,
    middle_name: formText(form, "middle_name") || null,
    last_name: formText(form, "last_name") || null,
  };
  const phone = formText(form, "phone") || null;
  const resultPath = (result: "error" | "saved") => authPath("/profile", {
    view: "personal", ...(projectId ? { project: projectId } : {}), [result]: "1",
  });

  if (!names.full_name || names.full_name.length > 120 || (phone?.length ?? 0) > 40
    || Object.values(names).slice(1).some(value => (value?.length ?? 0) > 80)) redirect(resultPath("error"));

  const { data, error } = await client.from("profiles").update({ ...names, phone }).eq("id", user.id).select("id").maybeSingle();
  if (error || !data) redirect(resultPath("error"));
  revalidatePath("/profile");
  redirect(resultPath("saved"));
}

export default async function Profile({ searchParams }: { searchParams: Promise<ProfileQuery> }) {
  const [{ client, user }, values] = await Promise.all([requireUser(), searchParams]);
  const view = profileRows.find(row => row.view === values.view)?.view;
  const [profile, owner, companyMemberships, projectMemberships] = await Promise.all([
    client.from("profiles").select("full_name, first_name, middle_name, last_name, phone, created_at, avatar_url").eq("id", user.id).maybeSingle(),
    client.rpc("is_platform_owner"),
    client.from("company_memberships").select("company_id, role, status").eq("user_id", user.id),
    client.from("project_memberships").select("project_id, role, status").eq("user_id", user.id),
  ]);

  const memberships = projectMemberships.data ?? [];
  const projectIds = memberships.map(entry => entry.project_id);
  const assigned = projectIds.length ? await client.from("projects").select("id, company_id, name").in("id", projectIds).order("name") : { data: [] };
  const projects = assigned.data ?? [];
  const companyIds = [...new Set([
    ...(companyMemberships.data ?? []).map(entry => entry.company_id),
    ...projects.map(entry => entry.company_id),
  ])];
  const companies = companyIds.length ? await client.from("companies").select("id, name").in("id", companyIds) : { data: [] };
  const companyNames = new Map((companies.data ?? []).map(entry => [entry.id, entry.name]));
  const approvedCompanies = (companyMemberships.data ?? []).filter(entry => entry.status === "approved");
  const currentAssignments = projects.flatMap(project => {
    const membership = memberships.find(entry => entry.project_id === project.id && entry.status === "approved");
    return membership ? [{ ...project, role: membership.role }] : [];
  });
  const requestedAssignment = currentAssignments.find(project => project.id === values.project);
  const primaryAssignment = requestedAssignment ?? (currentAssignments.length === 1 ? currentAssignments[0] : undefined);
  const activeRoles = [...new Set(currentAssignments.map(project => roleLabel(project.role)))];
  const activeCompanies = [...new Set([
    ...approvedCompanies.map(entry => entry.company_id),
    ...currentAssignments.map(project => project.company_id),
  ])];
  const isOwner = owner.data === true;
  const displayName = profile.data?.full_name?.trim() || "Your profile";
  const avatarUrl = profileAvatarUrl(user.id, profile.data?.avatar_url);
  const displayRole = isOwner ? "Platform Owner" : requestedAssignment ? roleLabel(requestedAssignment.role)
    : approvedCompanies.length ? roleLabel(approvedCompanies[0].role)
      : activeRoles.length === 1 ? activeRoles[0] : activeRoles.length ? "Multiple project roles" : "No approved assignment";
  const companyName = primaryAssignment ? companyNames.get(primaryAssignment.company_id)
    : activeCompanies.length === 1 ? companyNames.get(activeCompanies[0]) : activeCompanies.length ? "Multiple companies" : undefined;
  const siteName = primaryAssignment?.name ?? (currentAssignments.length > 1 ? currentAssignments.length + " assigned sites" : undefined);
  const assignment = isOwner ? "Flowgrithm SaaS" : [companyName, siteName].filter(Boolean).join(" · ");
  const scopedProject = requestedAssignment?.id ?? null;

  const [applications, activity, sitePermissions] = await Promise.all([
    view === "activity" ? client.from("employee_applications").select("id, requested_role, status, created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(20) : null,
    view === "activity" ? client.from("audit_logs").select("id, action, created_at")
      .eq("actor_user_id", user.id).order("created_at", { ascending: false }).limit(20) : null,
    view === "personal" ? client.rpc("my_site_management_permissions") : null,
  ]);
  const configuredPermissions = new Map(
    ((sitePermissions?.data ?? []) as { project_id: string; publish_instructions: boolean; approve_receipts: boolean }[])
      .map(row => [row.project_id, row]),
  );
  const employment = [
    ...(companyMemberships.data ?? []).map(entry => ({
      id: "company-" + entry.company_id, company: companyNames.get(entry.company_id) ?? "—",
      project: "—", role: roleLabel(entry.role), status: entry.status, permissions: "Company management",
    })),
    ...memberships.map(entry => {
      const project = projects.find(item => item.id === entry.project_id);
      const capabilities = configuredPermissions.get(entry.project_id);
      const permissions = [
        capabilities?.publish_instructions ? "Publish instructions" : "",
        capabilities?.approve_receipts ? "Approve receipts" : "",
      ].filter(Boolean).join(", ");
      return { id: "project-" + entry.project_id, project: project?.name ?? "—",
        company: project ? companyNames.get(project.company_id) ?? "—" : "—",
        role: roleLabel(entry.role), status: entry.status, permissions };
    }),
  ];

  return <><SiteHeader signedIn profile={{ name: displayName, photo: avatarUrl }} /><main className={styles.page}>
    <section className={styles.profileCard} aria-label="Profile">
      <div className={styles.identity}>
        <ProfileAvatar name={displayName} src={avatarUrl} size={96} className={styles.avatar} />
        <div className={styles.identityText}>
          <h1>{displayName}</h1>
          <p className={styles.role}>{displayRole}</p>
          {assignment && <p className={styles.assignment}>{assignment}</p>}
        </div>
      </div>
      <nav className={styles.menu} aria-label="Profile settings">
        {profileRows.map(row => <Link key={row.view} className={styles.row} aria-current={row.view === view ? "page" : undefined}
          href={authPath("/profile", { view: row.view, ...(scopedProject ? { project: scopedProject } : {}) })}>
          <span className={styles.rowIcon}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
              strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={row.icon} /></svg>
          </span>
          <span className={styles.rowTitle}>{row.label}</span>
          <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </Link>)}
      </nav>
    </section>

    {view === "photo" && <Card title="Photo">
      <ProfilePhotoEditor displayName={displayName} avatarUrl={avatarUrl} enabled={profileAvatarChangesConfigured()} />
    </Card>}
    {view === "personal" && <>
      {values.saved === "1" && <div role="status"><Notice title="Profile saved." tone="positive" /></div>}
      {values.error === "1" && <Notice title="Profile could not be saved." tone="negative" />}
      <Card title="Personal information">
        {profile.data ? <form action={saveProfile.bind(null, scopedProject)} className="stack">
          <Field label="Full name"><input name="full_name" autoComplete="name" defaultValue={profile.data.full_name} maxLength={120} required /></Field>
          <div className="form-grid">
            <Field label="First name"><input name="first_name" autoComplete="given-name" defaultValue={profile.data.first_name ?? ""} maxLength={80} /></Field>
            <Field label="Middle name"><input name="middle_name" autoComplete="additional-name" defaultValue={profile.data.middle_name ?? ""} maxLength={80} /></Field>
            <Field label="Last name"><input name="last_name" autoComplete="family-name" defaultValue={profile.data.last_name ?? ""} maxLength={80} /></Field>
            <Field label="Phone"><input name="phone" type="tel" autoComplete="tel" defaultValue={profile.data.phone ?? ""} maxLength={40} /></Field>
          </div>
          <DetailList label="Personal details" items={[
            { label: "Email", value: user.email },
            { label: "Registered", value: formattedDate(profile.data.created_at) },
          ]} />
          <div className="actions"><button className="button button-primary">Save profile</button></div>
        </form> : <Notice title="Profile details are unavailable." tone="warning" />}
      </Card>
      <Card title="Employment">
        {isOwner ? <DetailList label="Platform access" items={[{ label: "Approved role", value: "Platform Owner" }]} /> :
          <div className="table-scroll" role="region" aria-label="Employment table" tabIndex={0}><table aria-label="Employment">
            <thead><tr><th scope="col">Company</th><th scope="col">Site</th><th scope="col">Job title</th><th scope="col">Status</th><th scope="col">Site Management permissions</th></tr></thead>
            <tbody>{employment.length ? employment.map(row => <tr key={row.id}>
              <td>{row.company}</td><td>{row.project}</td><td>{row.status === "approved" ? row.role : "—"}</td>
              <td><AssignmentStatus value={row.status} /></td><td>{row.status === "approved" ? row.permissions || "—" : "—"}</td>
            </tr>) : <tr><td className="table-empty" colSpan={5}>No approved assignments.</td></tr>}</tbody>
          </table></div>}
      </Card>
    </>}
    {view === "security" && <Card title="Account & security">
      <DetailList label="Account details" items={[{ label: "Email", value: user.email }]} />
      <div className="actions">
        <Link className="button button-secondary" href="/reset-password">Change password</Link>
        <form action={signOut}><button className="button button-ghost">Sign out</button></form>
      </div>
    </Card>}
    {view === "activity" && <>
      <Card title="My activity & AI usage">
        {isOwner ? <div className="actions">
          <Link className="button button-secondary" href="/owner/daily-intelligence">Platform daily intelligence</Link>
          <Link className="button button-secondary" href="/owner/ai/usage">Platform AI usage</Link>
        </div> : currentAssignments.length ? <div className="table-scroll" role="region" aria-label="Site activity links table" tabIndex={0}>
          <table aria-label="Site activity links">
            <thead><tr><th scope="col">Site</th><th scope="col">Activity</th><th scope="col">AI usage</th></tr></thead>
            <tbody>{currentAssignments.map(project => <tr key={project.id}>
              <th scope="row">{project.name}</th>
              <td><Link href={`/app/projects/${project.id}/daily-intelligence?scope=personal`} className={styles.actionLink}>My activity</Link></td>
              <td><Link href={`/app/projects/${project.id}/ai-usage`} className={styles.actionLink}>My AI usage</Link></td>
            </tr>)}</tbody>
          </table>
        </div> : approvedCompanies.length ? <div className="actions">
          <Link className="button button-secondary" href={authPath("/app/projects/daily-intelligence", { company: approvedCompanies[0].company_id })}>Company daily intelligence</Link>
          <Link className="button button-secondary" href={authPath("/app/billing/ai", { company: approvedCompanies[0].company_id })}>Company AI wallet</Link>
        </div> : <p className="subtle">No site activity is available.</p>}
      </Card>
      <Card title="My applications">
        <div className="table-scroll" role="region" aria-label="My applications table" tabIndex={0}><table aria-label="My applications">
          <thead><tr><th scope="col">Requested role</th><th scope="col">Status</th><th scope="col">Submitted</th></tr></thead>
          <tbody>{applications?.data?.length ? applications.data.map(row => <tr key={row.id}>
            <td>{roleLabel(row.requested_role)}</td><td><AssignmentStatus value={row.status} /></td><td>{formattedDate(row.created_at)}</td>
          </tr>) : <tr><td className="table-empty" colSpan={3}>No applications.</td></tr>}</tbody>
        </table></div>
      </Card>
      <Card title="Recent account activity">
        <div className="table-scroll" role="region" aria-label="My activity table" tabIndex={0}><table aria-label="My activity">
          <thead><tr><th scope="col">Activity</th><th scope="col">Date</th></tr></thead>
          <tbody>{activity?.data?.length ? activity.data.map(row => <tr key={row.id}>
            <td>{row.action.replaceAll(/[._]/g, " ")}</td><td>{formattedDate(row.created_at)}</td>
          </tr>) : <tr><td className="table-empty" colSpan={2}>No recorded activity.</td></tr>}</tbody>
        </table></div>
      </Card>
    </>}
  </main></>;
}
