import "server-only";

import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { supabaseConfig } from "./config";
import { isRegistrationReview, registrationReviewWorkspacePath } from "./guided-review";
import { serverClient } from "./supabase";

export const sessionUser = cache(async () => {
  if (!supabaseConfig()) return null;
  const client = await serverClient();
  const { data: { user } } = await client.auth.getUser();
  return user ? { client, user } : null;
});

export const requireUser = cache(async () => {
  const session = await sessionUser();
  if (!session) redirect("/login");
  return session;
});

function requireWorkspaceReviewAccess() {
  if (isRegistrationReview()) redirect(registrationReviewWorkspacePath);
}

export const requireOwner = cache(async () => {
  requireWorkspaceReviewAccess();
  const session = await requireUser();
  const { data, error } = await session.client.rpc("is_platform_owner");
  if (error || data !== true) notFound();
  return session;
});

export async function requireCompanyAdmin(companyId: string) {
  requireWorkspaceReviewAccess();
  const session = await requireUser();
  const { data, error } = await session.client.from("company_memberships").select("id")
    .eq("company_id", companyId).eq("user_id", session.user.id)
    .eq("role", "company_admin").eq("status", "approved").maybeSingle();
  if (error || !data) notFound();
  return session;
}

export const requireProject = cache(async (projectId: string) => {
  requireWorkspaceReviewAccess();
  const session = await requireUser();
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(projectId)) notFound();
  const { data: project, error } = await session.client.from("projects")
    .select("id, company_id, name, location, status").eq("id", projectId).maybeSingle();
  if (error || !project) notFound();

  const [company, membership] = await Promise.all([
    session.client.from("company_memberships").select("role").eq("company_id", project.company_id)
      .eq("user_id", session.user.id).eq("status", "approved").eq("role", "company_admin").maybeSingle(),
    session.client.from("project_memberships").select("role").eq("project_id", projectId)
      .eq("user_id", session.user.id).eq("status", "approved").maybeSingle(),
  ]);
  const companyAdmin = company.data?.role === "company_admin";
  const role = companyAdmin ? "company_admin" : membership.data?.role as string | undefined;
  if (company.error || membership.error || !role) notFound();
  return { ...session, project, companyAdmin, role };
});
