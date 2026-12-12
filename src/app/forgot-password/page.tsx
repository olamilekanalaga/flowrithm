import Link from "next/link";
import { AuthEmailField } from "@/features/saas/auth-fields";
import { AuthSubmit } from "@/features/saas/auth-submit";
import { GuidedPasswordReset } from "@/features/saas/guided-password-reset";
import { AuthScreen } from "@/features/saas/shell";
import { requestReset } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function ForgotPassword({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  if (isRegistrationReview()) return <AuthScreen title="Reset password" subtitle="Reset the password for the account saved in this browser."
    footer={<Link href="/login">Back to sign in</Link>}>
    <GuidedPasswordReset />
  </AuthScreen>;
  const { sent } = await searchParams;
  return <AuthScreen title={sent ? "Check your email" : "Reset password"} footer={<Link href="/login">Back to sign in</Link>}>
    {sent ? <p className="subtle" role="status">If your account exists, you’ll receive a reset link.</p> :
      <form action={requestReset} className="stack">
        <AuthEmailField name="email" autoComplete="email" maxLength={254} required />
        <AuthSubmit disabled={!supabaseConfig()}>Send reset link</AuthSubmit>
      </form>}
  </AuthScreen>;
}
