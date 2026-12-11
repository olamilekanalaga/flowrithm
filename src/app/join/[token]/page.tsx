import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Field, Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { sessionUser } from "@/lib/saas/access";
import { registerEmployee, submitEmployeeApplication } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { authPath, employeeRoles, isInvitation } from "@/lib/saas/forms";
import { serverClient } from "@/lib/saas/supabase";

type Invite = {
  company_name?: string;
  project_name?: string;
  requested_role?: string | null;
  preset_role?: string | null;
};

export default async function JoinProject({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const [{ token }, query, session] = await Promise.all([params, searchParams, sessionUser()]);
  if (!isInvitation(token)) notFound();
  if (!supabaseConfig()) return <AuthScreen title="Join project"><Notice title="Authentication is awaiting configuration." tone="warning" /></AuthScreen>;
  const client = session?.client ?? await serverClient();
  const { data, error } = await client.rpc("resolve_project_invitation", { p_token: token });
  const invitation = (Array.isArray(data) ? data[0] : data) as Invite | null;
  if (session && !invitation) redirect("/app");
  if (error || !invitation) return <AuthScreen title="Invitation unavailable">
    <Notice title="This invitation has expired or has already been used." tone="warning">Ask your project manager for a new invitation.</Notice>
  </AuthScreen>;

  const path = "/join/" + token;
  const fixedRole = invitation.requested_role ?? invitation.preset_role;
  const requestedRole = fixedRole ?? session?.user.user_metadata.requested_role_draft ?? "";
  const action = session ? submitEmployeeApplication.bind(null, token) : registerEmployee.bind(null, token);
  return <AuthScreen title="Join project" footer={!session && <Link className="button button-ghost" href={authPath("/login", { next: path })}>Already have an account? Sign in</Link>}>
    <p className="subtle">{[invitation.company_name, invitation.project_name].filter(Boolean).join(" · ")}</p>
    {query.sent && !session ? <Notice title="Check your email" tone="positive">Confirm your email to submit your access request.</Notice> : <>
      {query.error && <Notice title="Application could not be submitted." tone="negative">Check your details and invitation.</Notice>}
      <form action={action} className="stack">
        {!session ? <>
          <Field label="Full name"><input name="full_name" autoComplete="name" maxLength={120} required /></Field>
          <Field label="Email"><input name="email" type="email" autoComplete="email" maxLength={254} required /></Field>
          <Field label="Password" hint="At least 12 characters"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></Field>
        </> : <Field label="Email"><input value={session.user.email ?? ""} readOnly /></Field>}
        <Field label="Requested role">
          {fixedRole ? <>
            <input value={employeeRoles[fixedRole as keyof typeof employeeRoles] ?? "Project member"} readOnly />
            <input type="hidden" name="requested_role" value={fixedRole} />
          </> : <select name="requested_role" defaultValue={requestedRole} required>
            <option value="" disabled>Select a role</option>
            {Object.entries(employeeRoles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>}
        </Field>
        <button className="button button-primary">{session ? "Submit application" : "Create account"}</button>
      </form>
    </>}
  </AuthScreen>;
}
