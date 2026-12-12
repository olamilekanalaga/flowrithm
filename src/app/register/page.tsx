import Link from "next/link";
import { PasswordField } from "@/components/password-field";
import { Field, Notice } from "@/components/ui";
import { AuthEmailField } from "@/features/saas/auth-fields";
import { AuthSubmit } from "@/features/saas/auth-submit";
import { GuidedReset } from "@/features/saas/guided-reset";
import { GuidedRegistrationPractice } from "@/features/saas/guided-registration-practice";
import { AuthScreen } from "@/features/saas/shell";
import { sessionUser } from "@/lib/saas/access";
import { registerCompanyAccount, submitCompanyRegistration } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import styles from "@/features/saas/registration-fields.module.css";

const signIn = <span>Already have an account? <Link href="/login">Sign in</Link></span>;

export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string; reset?: string }> }) {
  if (isRegistrationReview()) {
    const query = await searchParams;
    if (query.reset === "1") {
      return <AuthScreen title="Reset test workspace"><GuidedReset /></AuthScreen>;
    }

    return <AuthScreen title="Create your account" wide footer={signIn}>
      <GuidedRegistrationPractice />
    </AuthScreen>;
  }

  const [query, session] = await Promise.all([searchParams, sessionUser()]);
  const metadata = session?.user.user_metadata;
  const draft = metadata?.company_registration_draft;
  const configured = Boolean(supabaseConfig());
  const footer = <>{session ? <Link href="/app">Open workspace</Link> : signIn}<Link href="/join">Employee registration</Link></>;

  if (query.sent && !session) return <AuthScreen title="Check your email" footer={footer}>
    <p className="subtle" role="status">Confirm your email to open your company workspace.</p>
  </AuthScreen>;

  return <AuthScreen title="Register your company" wide footer={footer}>
    {!configured && <Notice title="Authentication is awaiting configuration." tone="warning" />}
    {query.error && <Notice title="Registration could not be submitted." tone="negative">Check the company details and try again.</Notice>}
    <form action={session ? submitCompanyRegistration : registerCompanyAccount} className="stack">
      <Field label="Registered company name"><input name="company_name" autoComplete="organization" minLength={2} maxLength={160} defaultValue={typeof draft?.name === "string" ? draft.name : ""} required /></Field>
      <div className={`${styles.paired} ${styles.withHint}`}>
        <Field label="Companies House registration number" hint="Eight letters or numbers"><input name="registration_number" pattern="[A-Za-z0-9]{8}" maxLength={8} defaultValue={typeof draft?.number === "string" ? draft.number : ""} required /></Field>
        <Field label="Authorised representative"><input name="full_name" autoComplete="name" minLength={2} maxLength={120} defaultValue={typeof metadata?.full_name === "string" ? metadata.full_name : ""} required /></Field>
      </div>
      <div className={styles.paired}>
        <AuthEmailField label="Work email" name="email" autoComplete="email" maxLength={254} value={session?.user.email} readOnly={Boolean(session)} required />
        <Field label="Company phone number"><input name="phone" type="tel" autoComplete="tel" maxLength={40} defaultValue={typeof draft?.phone === "string" ? draft.phone : ""} required /></Field>
      </div>
      <Field label="Registered company address"><textarea name="registered_address" autoComplete="street-address" minLength={5} maxLength={500} defaultValue={typeof draft?.address === "string" ? draft.address : ""} required /></Field>
      <Field label="Company postcode"><input name="registered_postcode" autoComplete="postal-code" maxLength={16} defaultValue={typeof draft?.postcode === "string" ? draft.postcode : ""} required /></Field>
      {!session && <div className={`${styles.paired} ${styles.withHint}`}>
        <PasswordField hint="At least 12 characters" name="password" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
        <PasswordField label="Confirm password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
      </div>}
      <AuthSubmit disabled={!configured}>Submit registration</AuthSubmit>
    </form>
  </AuthScreen>;
}
