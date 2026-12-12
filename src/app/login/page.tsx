import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/features/saas/shell";
import { SignInForm } from "@/features/saas/sign-in-form";
import { sessionUser } from "@/lib/saas/access";
import { supabaseConfig } from "@/lib/saas/config";
import { safeNext } from "@/lib/saas/forms";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const query = await searchParams;
  const registrationReview = isRegistrationReview();
  const next = registrationReview ? "/app" : safeNext(query.next);
  if (await sessionUser()) redirect(next);

  return <AuthScreen title="Sign in" footer={<>
    <Link className="button button-ghost" href="/forgot-password">Forgot password?</Link>
    <Link className="button button-secondary" href="/register">Company registration</Link>
    {!registrationReview && <Link className="button button-secondary" href="/join">Employee registration</Link>}
  </>}>
    <SignInForm next={next} configured={!!supabaseConfig()} initialError={query.error} />
  </AuthScreen>;
}
