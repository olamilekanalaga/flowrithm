import Link from "next/link";
import { redirect } from "next/navigation";
import { GuidedSignIn } from "@/features/saas/guided-sign-in";
import { AuthScreen } from "@/features/saas/shell";
import { SignInForm } from "@/features/saas/sign-in-form";
import { sessionUser } from "@/lib/saas/access";
import { supabaseConfig } from "@/lib/saas/config";
import { safeNext } from "@/lib/saas/forms";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; password?: string }> }) {
  const subtitle = "Access your Flowgrithm workspace";
  const footer = <span>New to Flowgrithm? <Link href="/register">Create an account</Link></span>;
  const query = await searchParams;
  if (isRegistrationReview()) return <AuthScreen title="Sign in" subtitle={subtitle} footer={footer}>
    <GuidedSignIn passwordUpdated={query.password === "updated"} />
  </AuthScreen>;

  const next = safeNext(query.next);
  if (await sessionUser()) redirect(next);

  return <AuthScreen title="Sign in" subtitle={subtitle} footer={footer}>
    <SignInForm next={next} configured={!!supabaseConfig()} initialError={query.error} />
  </AuthScreen>;
}
