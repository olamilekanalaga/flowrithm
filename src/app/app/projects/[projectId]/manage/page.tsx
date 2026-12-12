import Link from "next/link";
import { dateLabel, Details, Feedback, LinkButton, moneyLabel, Panel, Records, Status, titleLabel, Warning } from "@/app/owner/_ui";
import { uuid } from "@/app/owner/_inputs";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { allowedEmployeeRoles, requireProjectManagement } from "../../_access";
import { reviewEmployee, revokeInvitation, updateProjectAccess, updateProjectSubscription } from "../../actions";
import { GuidedProjectManage } from "./guided-manage";
import { InvitationForm } from "./invitation-form";

type Application = {
  id: string; user_id: string; invitation_id: string | null; requested_role: string; assigned_role: string | null;
  status: string; decision_note: string | null; reviewed_at: string | null; created_at: string;
};
type Person = { id: string; full_name: string | null; email: string | null };
type Membership = { id: string; user_id: string; role: string; status: string; approved_at: string | null; source_invitation_id: string | null };
type Invitation = {
  id: string; invited_email: string | null; requested_role: string | null; expires_at: string;
  revoked_at: string | null; used_at: string | null; created_at: string;
};
type Subscription = {
  status: string; provider: string; amount_minor: number; currency: string; current_period_end: string | null; cancel_at_period_end: boolean;
};

const results = {
  created: { text: "Project created." },
  "billing-saved": { text: "Development subscription updated." },
  "billing-invalid": { text: "The subscription details have changed. Refresh and try again.", error: true },
  "billing-failed": { text: "The subscription could not be updated. Check its current status and try again.", error: true },
  "billing-disabled": { text: "Development billing is disabled for this database.", error: true },
  "review-saved": { text: "Application decision saved." },
  "review-invalid": { text: "Choose an eligible role for approval or add a note for rejection or changes.", error: true },
  "review-failed": { text: "The decision was not saved. Check the current application and your review access.", error: true },
  "invite-revoked": { text: "Invitation and any project access it granted were revoked." },
  "invite-failed": { text: "The invitation could not be revoked. Check your project permissions.", error: true },
  "access-saved": { text: "Project access updated." },
  "access-new-invitation": { text: "Create a new invitation to restore this employee’s access.", error: true },
  "access-failed": { text: "Project access could not be updated. Check the current role and access state.", error: true },
};

function invitationStatus(invite: Invitation) {
  if (invite.revoked_at) return "revoked";
  if (invite.used_at) return "redeemed";
  if (!invite.requested_role) return "role required";
  return Date.parse(invite.expires_at) > Date.now() ? "active" : "expired";
}

function Billing({ projectId, subscription, enabled }: { projectId: string; subscription: Subscription | null; enabled: boolean }) {
  const development = !subscription || subscription.provider === "demo";
  const canActivate = !subscription || subscription.status === "incomplete";
  const canRenew = Boolean(subscription && ["active", "trialing", "past_due", "expired"].includes(subscription.status)
    && subscription.current_period_end && !subscription.cancel_at_period_end);
  const canCancel = Boolean(subscription && ["active", "trialing", "past_due"].includes(subscription.status) && !subscription.cancel_at_period_end);
  return (
    <Panel title="Project subscription" id="billing">
      {subscription ? <Details caption="Current subscription" items={[
        { label: "Status", value: <Status value={subscription.status} /> },
        { label: "Period charge", value: moneyLabel(subscription.amount_minor, subscription.currency) },
        { label: "Period ends", value: dateLabel(subscription.current_period_end) },
        { label: "Cancellation", value: subscription.cancel_at_period_end ? "At period end" : "—" },
      ]} /> : <p className="subtle">No project subscription</p>}
      {development && enabled && (canActivate || canRenew || canCancel) && (
        <form className="stack" action={updateProjectSubscription.bind(null, projectId)}>
          <p className="subtle">Development billing · No money is collected.</p>
          {subscription?.current_period_end && <input type="hidden" name="periodEnd" value={subscription.current_period_end} />}
          <div className="actions">
            {canActivate && <button className="button button-primary" name="operation" value="activate">Activate development subscription</button>}
            {canRenew && <button className="button button-primary" name="operation" value="renew">Renew development subscription</button>}
            {canCancel && <button className="button button-secondary" name="operation" value="schedule-cancellation">Cancel at period end</button>}
          </div>
        </form>
      )}
    </Panel>
  );
}

export default async function ProjectManage({ params, searchParams }: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ application?: string | string[]; result?: string | string[] }>;
}) {
  const { projectId } = await params;
  if (isRegistrationReview()) return <GuidedProjectManage projectId={projectId} />;
  const { client, user, project, companyAdmin } = await requireProjectManagement(projectId);
  const query = await searchParams;
  const selectedId = typeof query.application === "string" ? uuid(query.application) : null;
  const path = `/app/projects/${project.id}/manage`;
  const roles = allowedEmployeeRoles(companyAdmin);

  const [invitationResponse, employeeResponse, directoryResponse, billingResponse, membershipResponse] = await Promise.all([
    client.from("project_invitations").select("id,invited_email,requested_role,expires_at,revoked_at,used_at,created_at")
      .eq("project_id", project.id).order("created_at", { ascending: false }).limit(50),
    client.from("employee_applications").select("id,user_id,invitation_id,requested_role,assigned_role,status,decision_note,reviewed_at,created_at")
      .eq("project_id", project.id).order("status").order("created_at", { ascending: false }).limit(50),
    client.rpc("project_people_directory", { p_project_id: project.id }),
    companyAdmin
      ? client.from("subscriptions").select("status,provider,amount_minor,currency,current_period_end,cancel_at_period_end")
        .eq("project_id", project.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
      : { data: null, error: null },
    companyAdmin
      ? client.from("project_memberships").select("id,user_id,role,status,approved_at,source_invitation_id")
        .eq("project_id", project.id).in("status", ["approved", "revoked"]).order("updated_at", { ascending: false }).limit(100)
      : { data: [], error: null },
  ]);
  const invites: Invitation[] = invitationResponse.data ?? [];
  const applications: Application[] = employeeResponse.data ?? [];
  const memberships: Membership[] = membershipResponse.data ?? [];
  const directory: Person[] = directoryResponse.data ?? [];
  const peopleById = new Map(directory.map((person) => [person.id, person]));
  const invitationsById = new Map(invites.map((invite) => [invite.id, invite]));
  const selected = applications.find((application) => application.id === selectedId);
  const enabled = project.status === "active";
  const canReview = Boolean(enabled && selected?.status === "pending" && selected.user_id !== user.id);
  const selectedRole = selected?.assigned_role ?? selected?.requested_role ?? "";

  function applicantName(application: Application) {
    const person = peopleById.get(application.user_id);
    const invitedEmail = application.invitation_id ? invitationsById.get(application.invitation_id)?.invited_email : null;
    return person?.full_name || person?.email || invitedEmail || "Applicant account";
  }

  return (
    <div className="stack">
      <header className="page-heading">
        <div><p className="eyebrow">Project administration</p><h1>{project.name}</h1></div>
        <LinkButton href={`/app/projects/${project.id}`}>Open workspace</LinkButton>
      </header>
      <Feedback value={query.result} messages={results} />
      {companyAdmin && (billingResponse.error
        ? <Panel title="Project subscription" id="billing"><Warning /></Panel>
        : <Billing
          projectId={project.id}
          subscription={billingResponse.data as Subscription | null}
          enabled={enabled && process.env.NODE_ENV === "development"}
        />)}
      <Panel title="Invitations" id="invitations">
        {enabled && <InvitationForm projectId={project.id} roles={roles} />}
        {invitationResponse.error ? <Warning /> : <Records
          caption="Recent project invitations"
          columns={["Email restriction", "Assigned role", "Created", "Expires", "Status", "Action"]}
          rows={invites.map((invite) => {
            const status = invitationStatus(invite);
            return { id: invite.id, cells: [
              invite.invited_email ?? "Any verified employee",
              titleLabel(invite.requested_role),
              dateLabel(invite.created_at),
              dateLabel(invite.expires_at),
              <Status key="status" value={status} />,
              status !== "revoked" && (companyAdmin || invite.requested_role !== "site_manager") ? (
                <form key="revoke" action={revokeInvitation.bind(null, project.id)}>
                  <input name="invitationId" type="hidden" value={invite.id} />
                  <button className="button button-ghost">Revoke invitation</button>
                </form>
              ) : "—",
            ] };
          })}
          empty="No project invitations"
        />}
      </Panel>
      {(employeeResponse.error || applications.length > 0) && <Panel title="Previous employee applications" id="staff">
        {employeeResponse.error ? <Warning /> : <Records
          caption="Recent employee applications"
          columns={["Applicant", "Requested role", "Assigned role", "Submitted", "Status", "Review"]}
          rows={applications.map((application) => ({ id: application.id, cells: [
            applicantName(application), titleLabel(application.requested_role), titleLabel(application.assigned_role),
            dateLabel(application.created_at), <Status key="status" value={application.status} />,
            <Link key="review" href={`${path}?application=${application.id}#staff-review`}>Review application</Link>,
          ] }))}
          empty="No employee applications"
        />}
        {directoryResponse.error && !employeeResponse.error && applications.length > 0 && <Warning message="Applicant names could not be loaded." />}
      </Panel>}
      {selected && (
        <Panel title="Selected application" id="staff-review">
          <Details caption="Selected applicant details" items={[
            { label: "Applicant", value: applicantName(selected) },
            { label: "Work email", value: peopleById.get(selected.user_id)?.email },
            { label: "Requested role", value: titleLabel(selected.requested_role) },
            { label: "Assigned role", value: titleLabel(selected.assigned_role) },
            { label: "Status", value: <Status value={selected.status} /> },
            { label: "Reviewed", value: dateLabel(selected.reviewed_at) },
            { label: "Decision note", value: selected.decision_note },
          ]} />
          {canReview && (
            <form className="stack" action={reviewEmployee.bind(null, project.id)}>
              <input type="hidden" name="applicationId" value={selected.id} />
              <label className="field">Approved role
                <select name="role" defaultValue={roles.some(([value]) => value === selectedRole) ? selectedRole : ""}>
                  <option value="">Choose role</option>
                  {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="field">Decision note<textarea name="note" maxLength={500} /></label>
              <div className="actions">
                <button className="button button-primary" name="decision" value="approve">Approve application</button>
                <button className="button button-secondary" name="decision" value="request_changes">Request changes</button>
                <button className="button button-secondary" name="decision" value="reject">Reject application</button>
              </div>
            </form>
          )}
        </Panel>
      )}
      {companyAdmin && (
        <Panel title="Project access" id="access">
          {membershipResponse.error ? <Warning /> : <Records
            caption="Approved and revoked project access"
            columns={["Person", "Work email", "Role", "Access", "Approved", "Action"]}
            rows={memberships.map((membership) => {
              const person = peopleById.get(membership.user_id);
              const requiresInvitation = membership.status === "revoked" && membership.source_invitation_id
                && invitationsById.get(membership.source_invitation_id)?.revoked_at;
              return { id: membership.id, cells: [
                person?.full_name ?? "Project member",
                person?.email ?? "—",
                titleLabel(membership.role),
                <Status key="status" value={membership.status} />,
                dateLabel(membership.approved_at),
                requiresInvitation ? <Link key="invite" href="#invitations">Create new invitation</Link>
                : enabled && membership.user_id !== user.id ? (
                  <details key="edit">
                    <summary className="text-link cursor-pointer">Edit access</summary>
                    <form className="stack py-2" action={updateProjectAccess.bind(null, project.id)}>
                      <input type="hidden" name="membershipId" value={membership.id} />
                      <label className="field">Role
                        <select name="role" defaultValue={membership.role}>
                          {roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>
                      <div className="actions">
                        <button className="button button-primary" name="enabled" value="yes">
                          {membership.status === "approved" ? "Save role" : "Restore access"}
                        </button>
                        {membership.status === "approved" && (
                          <button className="button button-secondary" name="enabled" value="no">Revoke access</button>
                        )}
                      </div>
                    </form>
                  </details>
                ) : "—",
              ] };
            })}
            empty="No approved or revoked project access"
          />}
        </Panel>
      )}
    </div>
  );
}
