import { Field, Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";
import { updatePassword } from "@/lib/saas/auth-actions";

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireUser();
  const { error } = await searchParams;
  return <AuthScreen title="Set password">
    {error && <Notice title="Password could not be saved" tone="negative">{error === "details" ? "Use at least 12 characters and enter the same password twice." : "Choose a different password or request a new link."}</Notice>}
    <form action={updatePassword} className="stack">
      <Field label="New password" hint="At least 12 characters"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></Field>
      <Field label="Confirm password"><input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={72} required /></Field>
      <button className="button button-primary">Save password</button>
    </form>
  </AuthScreen>;
}
