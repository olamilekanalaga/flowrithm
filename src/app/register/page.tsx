import Link from "next/link";
import { Field, Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { sessionUser } from "@/lib/saas/access";
import { registerCompanyAccount, submitCompanyRegistration } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";

export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const [query, session] = await Promise.all([searchParams, sessionUser()]);
  const metadata = session?.user.user_metadata;
  const draft = metadata?.company_registration_draft;
  const footer = session
    ? <Link className="button button-ghost" href="/app">Open workspace</Link>
    : <p className="w-full text-center text-sm">
      Already have an account? <Link className="text-link font-medium" href="/login">Sign in</Link>
    </p>;

  return <AuthScreen title="Register your company" footer={footer}>
    {query.sent && !session ? <Notice title="Check your email" tone="positive">Confirm your email to submit your company for review.</Notice> : <>
      {!supabaseConfig() && <Notice title="Authentication is awaiting configuration." tone="warning" />}
      {query.error && <Notice title="Registration could not be submitted." tone="negative">Check the details or review your existing application.</Notice>}
      <form action={session ? submitCompanyRegistration : registerCompanyAccount} className="stack">
        <Field label="Company name"><input name="company_name" minLength={2} maxLength={160} defaultValue={typeof draft?.name === "string" ? draft.name : ""} required /></Field>
        <Field label="Company registration number" hint="Eight letters or numbers"><input name="registration_number" pattern="[A-Za-z0-9]{8}" maxLength={8} defaultValue={typeof draft?.number === "string" ? draft.number : ""} required /></Field>
        <Field label="Full name"><input name="full_name" autoComplete="name" minLength={2} maxLength={120} defaultValue={typeof metadata?.full_name === "string" ? metadata.full_name : ""} required /></Field>
        <Field label="Work email"><input name="email" type="email" autoComplete="email" maxLength={254} value={session?.user.email} readOnly={Boolean(session)} required /></Field>
        {!session && <Field label="Password" hint="At least 12 characters"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></Field>}
        <button className="button button-primary" disabled={!supabaseConfig()}>Submit registration</button>
      </form>
    </>}
  </AuthScreen>;
}
