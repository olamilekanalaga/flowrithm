import Link from "next/link";
import { AuthEmailField } from "@/features/saas/auth-fields";
import { AuthSubmit } from "@/features/saas/auth-submit";
import { AuthScreen } from "@/features/saas/shell";
import { requestReset } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return <AuthScreen title={sent ? "Check your email" : "Reset password"} footer={<Link href="/login">Back to sign in</Link>}>
    {sent ? <p className="subtle" role="status">If your account exists, you’ll receive a reset link.</p> :
      <form action={requestReset} className="stack">
        <AuthEmailField name="email" autoComplete="email" maxLength={254} required />
        <AuthSubmit disabled={!supabaseConfig()}>Send reset link</AuthSubmit>
      </form>}
  </AuthScreen>;
}
