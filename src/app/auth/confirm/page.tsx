import Link from "next/link";
import { Notice } from "@/components/ui";
import { AuthSubmit } from "@/features/saas/auth-submit";
import { AuthScreen } from "@/features/saas/shell";
import { confirmEmail } from "@/lib/saas/auth-actions";
import { safeNext } from "@/lib/saas/forms";

export default async function Confirm({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; code?: string; next?: string }> }) {
  const query = await searchParams;
  const hasLink = Boolean(query.token_hash || query.code);
  return <AuthScreen title="Confirm your email" footer={!hasLink && <Link href="/login">Sign in</Link>}>
    {hasLink ? <form action={confirmEmail} className="stack">
      <input type="hidden" name="token_hash" value={query.token_hash ?? ""} />
      <input type="hidden" name="type" value={query.type ?? ""} />
      <input type="hidden" name="code" value={query.code ?? ""} />
      <input type="hidden" name="next" value={safeNext(query.next)} />
      <AuthSubmit>Continue</AuthSubmit>
    </form> : <Notice title="This link has expired or is invalid." tone="negative" />}
  </AuthScreen>;
}
