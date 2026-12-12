import Link from "next/link";
import { redirect } from "next/navigation";
import { PasswordField } from "@/components/password-field";
import { Field, Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { SignInSubmit } from "@/features/saas/sign-in-submit";
import { sessionUser } from "@/lib/saas/access";
import { signIn } from "@/lib/saas/auth-actions";
import { supabaseConfig } from "@/lib/saas/config";
import { safeNext } from "@/lib/saas/forms";
import { isRegistrationReview } from "@/lib/saas/guided-review";

const errors: Record<string, string> = {
  configuration: "Authentication is awaiting configuration.",
  credentials: "Check your email and password.",
  unverified: "Verify your email before signing in.",
  link: "This link has expired or is invalid.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const query = await searchParams;
  const registrationReview = isRegistrationReview();
  const next = registrationReview ? "/app" : safeNext(query.next);
  if (await sessionUser()) redirect(next);
  const error = !supabaseConfig() ? errors.configuration : errors[query.error ?? ""];

  return <AuthScreen title="Sign in" footer={<>
    <Link className="button button-ghost" href="/forgot-password">Forgot password?</Link>
    <Link className="button button-secondary" href="/register">Company registration</Link>
    {!registrationReview && <Link className="button button-secondary" href="/join">Employee registration</Link>}
  </>}>
    {error && <Notice title={error} tone="negative" />}
    <form action={signIn} className="stack">
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><input name="email" type="email" autoComplete="email" maxLength={254} required /></Field>
      <PasswordField name="password" autoComplete="current-password" required />
      <SignInSubmit disabled={!supabaseConfig()} />
    </form>
  </AuthScreen>;
}
