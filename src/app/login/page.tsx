import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/features/saas/shell";
import { SignInForm } from "@/features/saas/sign-in-form";
import { sessionUser } from "@/lib/saas/access";
import { supabaseConfig } from "@/lib/saas/config";
import { safeNext } from "@/lib/saas/forms";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const query = await searchParams;
  const next = safeNext(query.next);
  if (await sessionUser()) redirect(next);

  return <AuthScreen title="Sign in" footer={<>
    <Link className="button button-ghost" href="/forgot-password">Forgot password?</Link>
    <Link className="button button-secondary" href="/register">Create account</Link>
  </>}>
    <SignInForm next={next} configured={!!supabaseConfig()} initialError={query.error} />
  </AuthScreen>;
}
