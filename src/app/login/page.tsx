import Link from "next/link";
import { redirect } from "next/navigation";
import { GuidedSignIn } from "@/features/saas/guided-sign-in";
import { AuthScreen } from "@/features/saas/shell";
import { SignInForm } from "@/features/saas/sign-in-form";
import { sessionUser } from "@/lib/saas/access";
import { supabaseConfig } from "@/lib/saas/config";
import { safeNext } from "@/lib/saas/forms";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  if (isRegistrationReview()) return <AuthScreen title="Sign in"><GuidedSignIn /></AuthScreen>;

  const query = await searchParams;
  const next = safeNext(query.next);
  if (await sessionUser()) redirect(next);

  return <AuthScreen title="Sign in" footer={<>
    <Link className="button button-ghost" href="/forgot-password">Forgot password?</Link>
    <Link className="button button-secondary" href="/register">Company registration</Link>
    <Link className="button button-secondary" href="/join">Employee registration</Link>
  </>}>
    <SignInForm next={next} configured={!!supabaseConfig()} initialError={query.error} />
  </AuthScreen>;
}
