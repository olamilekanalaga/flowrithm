import type { Metadata } from "next";
import Link from "next/link";
import { sessionUser } from "@/lib/saas/access";
import { changeProjectInvitation, joinWithProjectInvitation, registerEmployee } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { authPath, roleLabel } from "@/lib/saas/forms";
import { lookupInvitation, storedInvitationCode } from "@/lib/saas/project-invitations";
import { serverClient } from "@/lib/saas/supabase";
import styles from "../marketing.module.css";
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
  const button = `${styles.button} ${styles.buttonPrimary}`;
  const signIn = authPath("/login", { next: "/join" });

  return (
    <div className={styles.pageShell}>
      <InvitationLinkReader />
      <header className={styles.pageIntro}>
        <h1>{invite && !session ? "Employee registration" : "Join a project"}</h1>
        {!invite && <p className={styles.lede}>Enter the invitation code or link shared by your project manager.</p>}
      </header>
      <div className="stack">
        {error && <p className={styles.notice} role="alert">{error}</p>}
        {invite && <dl className={styles.form}>
          <div><dt className="subtle">Company</dt><dd>{invite.company_name}</dd></div>
          <div><dt className="subtle">Project</dt><dd>{invite.project_name}</dd></div>
          <div><dt className="subtle">Assigned role</dt><dd>{roleLabel(invite.requested_role)}</dd></div>
        </dl>}
        {session && invite ? (
          <form action={joinWithProjectInvitation} className={styles.form}>
            <label className={styles.formField}>Verified account email
              <input type="email" value={session.user.email ?? ""} readOnly />
            </label>
            <button className={button}>Join project</button>
          </form>
        ) : invite && query.sent === "1" ? (
          <p role="status" className={styles.notice}>Check your email to verify your account. If you open the email on a different device, reopen the original invitation there after verification.</p>
        ) : invite ? (
          <form action={registerEmployee} className={styles.form}>
            <label className={styles.formField}>First name<input name="first_name" autoComplete="given-name" maxLength={59} required /></label>
            <label className={styles.formField}>Last name<input name="last_name" autoComplete="family-name" maxLength={60} required /></label>
            <label className={styles.formField}>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <label className={styles.formField}>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength={40} required /></label>
            <label className={styles.formField}>Invitation code<input type="text" value="Verified" readOnly /></label>
            <label className={styles.formField}>Password<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} aria-describedby="password-requirement" required /></label>
            <small id="password-requirement">At least 12 characters.</small>
            <label className={styles.formField}>Confirm password<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></label>
            <button className={button}>Create account</button>
          </form>
        ) : <InvitationCodeForm />}
        <div className={styles.inlineLinks}>
          {!session && <Link href={signIn}>Already have an account? Sign in</Link>}
          {!invite && !session && <Link href="/register">Register your company</Link>}
          {invite && <form action={changeProjectInvitation}>
            <button className={`${styles.button} ${styles.buttonSecondary}`}>Use a different invitation</button>
          </form>}
        </div>
      </div>
    </div>
  );
}
