import Link from "next/link";
import { AuthScreen } from "@/features/saas/shell";

export default function NotFound() {
  return <AuthScreen title="Page unavailable">
    <Link className="button button-secondary" href="/app">Open workspace</Link>
  </AuthScreen>;
}
