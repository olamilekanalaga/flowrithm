import { PasswordField } from "@/components/password-field";
import { Notice } from "@/components/ui";
import { AuthSubmit } from "@/features/saas/auth-submit";
import { AuthScreen } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";
import { updatePassword } from "@/lib/saas/auth-actions";

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireUser();
  const { error } = await searchParams;
  return <AuthScreen title="Set password">
    {error && <Notice title="Password could not be saved" tone="negative">{error === "details" ? "Use at least 12 characters and enter the same password twice." : "Choose a different password or request a new link."}</Notice>}
    <form action={updatePassword} className="stack">
      <PasswordField label="New password" hint="At least 12 characters" name="password" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
      <PasswordField label="Confirm password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={72} showIcon required />
      <AuthSubmit>Save password</AuthSubmit>
    </form>
  </AuthScreen>;
}
