import Link from "next/link";
import { Notice } from "@/components/ui";
import { AuthScreen } from "@/features/saas/shell";
import { confirmEmail } from "@/lib/saas/auth-actions";
import { safeNext } from "@/lib/saas/forms";

export default async function Confirm({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; code?: string; next?: string }> }) {
  const query = await searchParams;
  return <AuthScreen title="Confirm your email">
    {query.token_hash || query.code ? <form action={confirmEmail} className="stack">
      <input type="hidden" name="token_hash" value={query.token_hash ?? ""} />
      <input type="hidden" name="type" value={query.type ?? ""} />
      <input type="hidden" name="code" value={query.code ?? ""} />
      <input type="hidden" name="next" value={safeNext(query.next)} />
      <button className="button button-primary">Continue</button>
    </form> : <>
      <Notice title="This link has expired or is invalid." tone="negative" />
      <Link className="button button-secondary" href="/login">Sign in</Link>
    </>}
  </AuthScreen>;
}
