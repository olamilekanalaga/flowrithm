import Link from "next/link";
import { Field, Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { requestReset } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return <AuthScreen title="Reset password" footer={<Link className="button button-ghost" href="/login">Back to sign in</Link>}>
    {sent ? <Notice title="Check your email" tone="positive">If your account exists, you’ll receive a reset link.</Notice> :
      <form action={requestReset} className="stack">
        <Field label="Email"><input name="email" type="email" autoComplete="email" maxLength={254} required /></Field>
        <button className="button button-primary" disabled={!supabaseConfig()}>Send reset link</button>
      </form>}
  </AuthScreen>;
}
