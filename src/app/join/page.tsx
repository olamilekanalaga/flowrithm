import type { Metadata } from "next";
import Link from "next/link";
import { PasswordField } from "@/components/password-field";
import { DetailList, Field, Notice } from "@/components/ui";
import { AuthEmailField } from "@/features/saas/auth-fields";
import { AuthSubmit } from "@/features/saas/auth-submit";
import styles from "@/features/saas/registration-fields.module.css";
import { AuthScreen } from "@/features/saas/shell";
import { sessionUser } from "@/lib/saas/access";
import { changeProjectInvitation, joinWithProjectInvitation, registerEmployee } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { authPath, roleLabel } from "@/lib/saas/forms";
import { lookupInvitation, storedInvitationCode } from "@/lib/saas/project-invitations";
import { serverClient } from "@/lib/saas/supabase";
import { InvitationCodeForm, InvitationLinkReader } from "./code-form";

export const metadata: Metadata = { title: "Join a project" };

const errors: Record<string, string> = {
  configuration: "Project registration is temporarily unavailable.",
  invitation: "This invitation is unavailable. Check the code or ask your manager for a new one.",
  details: "Check your registration details and make sure both passwords match.",
  registration: "We could not start registration. Try again or sign in if you already have an account.",
  verification: "Verify your email before joining the project.",
  redeem: "This invitation could not be accepted. Check that you signed in with the email your manager invited.",
};

export default async function JoinProject({ searchParams }: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const [query, code, session] = await Promise.all([searchParams, storedInvitationCode(), sessionUser()]);
  const invite = supabaseConfig() && code && query.error !== "invitation"
    ? await lookupInvitation(session?.client ?? await serverClient(), code)
    : null;
  const error = query.error && Object.hasOwn(errors, query.error) ? errors[query.error] : code && !invite ? errors.invitation : null;
  const signIn = authPath("/login", { next: "/join" });
  const footer = <>
    {!session && <span>Already have an account? <Link href={signIn}>Sign in</Link></span>}
    {!invite && !session && <Link href="/register">Register your company</Link>}
    {invite && <form action={changeProjectInvitation}>
      <AuthSubmit variant="secondary">Use a different invitation</AuthSubmit>
    </form>}
  </>;

  return (
    <AuthScreen title={invite && !session ? "Employee registration" : "Join a project"}
      subtitle={invite ? undefined : "Enter the invitation code or link shared by your project manager."}
      wide={Boolean(invite && !session && query.sent !== "1")} footer={footer}>
      <InvitationLinkReader />
      {error && <Notice title={error} tone="negative" />}
      {invite && <DetailList label="Project invitation" items={[
        { label: "Company", value: invite.company_name },
        { label: "Project", value: invite.project_name },
        { label: "Assigned role", value: roleLabel(invite.requested_role) },
      ]} />}
      {session && invite ? (
        <form action={joinWithProjectInvitation} className="stack">
          <AuthEmailField label="Verified account email" name={undefined} value={session.user.email ?? ""} readOnly />
          <AuthSubmit>Join project</AuthSubmit>
        </form>
      ) : invite && query.sent === "1" ? (
        <p role="status" className="subtle">Check your email to verify your account. If you open the email on a different device, reopen the original invitation there after verification.</p>
      ) : invite ? (
        <form action={registerEmployee} className="stack">
          <div className={styles.paired}>
            <Field label="First name"><input name="first_name" autoComplete="given-name" maxLength={59} required /></Field>
            <Field label="Last name"><input name="last_name" autoComplete="family-name" maxLength={60} required /></Field>
          </div>
          <div className={styles.paired}>
            <AuthEmailField name="email" autoComplete="email" maxLength={254} required />
            <Field label="Phone number"><input name="phone" type="tel" autoComplete="tel" maxLength={40} required /></Field>
          </div>
          <Field label="Invitation code"><input type="text" value="Verified" readOnly /></Field>
          <div className={`${styles.paired} ${styles.withHint}`}>
            <PasswordField hint="At least 12 characters." name="password" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
            <PasswordField label="Confirm password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
          </div>
          <AuthSubmit>Create account</AuthSubmit>
        </form>
      ) : <InvitationCodeForm />}
    </AuthScreen>
  );
}
