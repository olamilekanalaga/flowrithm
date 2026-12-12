"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireCompanyAdmin } from "@/lib/saas/access";
import { appOrigin } from "@/lib/saas/config";
import { formText, uuid } from "@/app/owner/_inputs";
import { allowedEmployeeRoles, requireProjectManagement } from "./_access";

export async function createProject(form: FormData) {
  const companyId = uuid(form.get("companyId"));
  if (!companyId) redirect("/app/projects?result=invalid");
  const { client } = await requireCompanyAdmin(companyId);
  const name = formText(form, "name", 160);
  const location = formText(form, "location", 160);
  if (!name || name.length < 2 || !location || location.length < 2) redirect("/app/projects?result=invalid");

  const { data, error } = await client.rpc("create_project", { p_company_id: companyId, p_name: name, p_location: location });
  const projectId = typeof data === "string" ? uuid(data) : null;
  if (error || !projectId) redirect("/app/projects?result=failed");

  revalidatePath("/app/projects");
  redirect(`/app/projects/${projectId}/manage?result=created`);
}

export async function updateProjectSubscription(projectId: string, form: FormData) {
  const { client, project, companyAdmin } = await requireProjectManagement(projectId);
  if (!companyAdmin || project.status !== "active") notFound();
  const path = `/app/projects/${project.id}/manage`;
  const operation = form.get("operation");
  let error;
  if (operation === "activate") {
    ({ error } = await client.rpc("activate_demo_subscription", { p_project_id: project.id }));
  } else if (operation === "renew") {
    const periodEnd = formText(form, "periodEnd", 64);
    if (!periodEnd || !Number.isFinite(Date.parse(periodEnd))) redirect(`${path}?result=billing-invalid#billing`);
    ({ error } = await client.rpc("renew_demo_subscription", { p_project_id: project.id, p_expected_period_end: periodEnd }));
  } else if (operation === "schedule-cancellation") {
    ({ error } = await client.rpc("end_demo_subscription", {
      p_project_id: project.id,
      p_cancel_at_period_end: true,
    }));
  } else {
    redirect(`${path}?result=billing-invalid#billing`);
  }
  if (error) {
    const reason = error.code === "55000" && error.message === "Manual demo billing is disabled for this database."
      ? "billing-disabled" : "billing-failed";
    redirect(`${path}?result=${reason}#billing`);
  }

  revalidatePath(`/app/projects/${project.id}`);
  revalidatePath(path);
  revalidatePath("/owner");
  redirect(`${path}?result=billing-saved#billing`);
}

export type InvitationResult = { url?: string; error?: string };

export async function createInvitation(projectId: string, _previous: InvitationResult, form: FormData): Promise<InvitationResult> {
  const { client, project, companyAdmin } = await requireProjectManagement(projectId);
  if (project.status !== "active") notFound();
  const email = formText(form, "email", 254);
  const role = formText(form, "role", 40);
  const daysValue = formText(form, "days", 2);
  const days = Number(daysValue);
  if (email === null || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { error: "Enter a valid work email or leave it blank." };
  if (!role || !allowedEmployeeRoles(companyAdmin).some(([value]) => value === role)) return { error: "Choose an eligible project role." };
  if (!daysValue || !/^\d+$/.test(daysValue) || !Number.isInteger(days) || days < 1 || days > 30) return { error: "Set the invitation expiry from 1 to 30 days." };

  const origin = appOrigin();
  const { data, error } = await client.rpc("create_project_invitation", {
    p_project_id: project.id,
    p_invited_email: email ? email.toLowerCase() : null,
    p_requested_role: role,
    p_expires_at: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  const invite = Array.isArray(data) ? data[0] : null;
  if (error || !invite || typeof invite.invite_token !== "string") {
    return { error: "The invitation could not be created. Check your project access and try again." };
  }

  revalidatePath(`/app/projects/${project.id}/manage`);
  return { url: new URL(`/join#${encodeURIComponent(invite.invite_token)}`, origin).href };
}

export async function reviewEmployee(projectId: string, form: FormData) {
  const { client, user, project, companyAdmin } = await requireProjectManagement(projectId);
  if (project.status !== "active") notFound();
  const path = `/app/projects/${project.id}/manage`;
  const applicationId = uuid(form.get("applicationId"));
  const decision = form.get("decision");
  const role = formText(form, "role", 40);
  const note = formText(form, "note", 500);
  if (!applicationId || note === null || role === null
    || (decision !== "approve" && decision !== "reject" && decision !== "request_changes")
    || (decision === "approve" && !allowedEmployeeRoles(companyAdmin).some(([value]) => value === role))
    || (decision !== "approve" && !note)) {
    redirect(`${path}?result=review-invalid#staff`);
  }

  const application = await client.from("employee_applications")
    .select("id,user_id,status,assigned_role").eq("id", applicationId).eq("project_id", project.id).maybeSingle();
  if (application.error || !application.data || application.data.user_id === user.id
    || application.data.status !== "pending"
    || (!companyAdmin && application.data.assigned_role === "site_manager")) {
    redirect(`${path}?result=review-failed#staff`);
  }
  const { error } = await client.rpc("decide_employee_application", {
    p_application_id: applicationId,
    p_decision: decision,
    p_assigned_role: decision === "approve" ? role : null,
    p_note: note || null,
  });
  if (error) redirect(`${path}?application=${applicationId}&result=review-failed#staff-review`);

  revalidatePath(path);
  redirect(`${path}?result=review-saved#staff`);
}

export async function revokeInvitation(projectId: string, form: FormData) {
  const { client, project } = await requireProjectManagement(projectId);
  const path = `/app/projects/${project.id}/manage`;
  const invitationId = uuid(form.get("invitationId"));
  if (!invitationId) redirect(`${path}?result=invite-failed#invitations`);
  const invitation = await client.from("project_invitations").select("id,revoked_at")
    .eq("id", invitationId).eq("project_id", project.id).maybeSingle();
  if (invitation.error || !invitation.data || invitation.data.revoked_at) {
    redirect(`${path}?result=invite-failed#invitations`);
  }
  const { error } = await client.rpc("revoke_project_invitation", { p_invitation_id: invitationId });
  if (error) redirect(`${path}?result=invite-failed#invitations`);

  revalidatePath(path);
  redirect(`${path}?result=invite-revoked#invitations`);
}

export async function updateProjectAccess(projectId: string, form: FormData) {
  const { client, user, project, companyAdmin } = await requireProjectManagement(projectId);
  if (!companyAdmin || project.status !== "active") notFound();
  const path = `/app/projects/${project.id}/manage`;
  const membershipId = uuid(form.get("membershipId"));
  const enabled = form.get("enabled");
  const role = formText(form, "role", 40);
  if (!membershipId || (enabled !== "yes" && enabled !== "no")
    || (enabled === "yes" && !allowedEmployeeRoles(true).some(([value]) => value === role))) {
    redirect(`${path}?result=access-failed#access`);
  }
  const membership = await client.from("project_memberships").select("id,user_id,role,status")
    .eq("id", membershipId).eq("project_id", project.id).maybeSingle();
  if (membership.error || !membership.data || membership.data.user_id === user.id
    || !["approved", "revoked"].includes(membership.data.status)) {
    redirect(`${path}?result=access-failed#access`);
  }
  const { error } = await client.rpc("update_project_access", {
    p_membership_id: membershipId,
    p_role: enabled === "yes" ? role : membership.data.role,
    p_enabled: enabled === "yes",
  });
  if (error) {
    const result = error.code === "55000" && error.message === "Issue a new invitation to restore this project access."
      ? "access-new-invitation" : "access-failed";
    redirect(`${path}?result=${result}#access`);
  }

  revalidatePath(path);
  redirect(`${path}?result=access-saved#access`);
}
