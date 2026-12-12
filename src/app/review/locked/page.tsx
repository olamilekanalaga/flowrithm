import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthScreen } from "@/features/saas/shell";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export const metadata: Metadata = {
  title: "Review locked",
  robots: { index: false, follow: false },
};

export default function LockedReview() {
  if (!isRegistrationReview()) notFound();

  return <AuthScreen title="This step is locked" footer={
    <Link className="button button-primary" href="/register">Go to company registration</Link>
  }>
    <p className="subtle">Company registration is open for review.</p>
  </AuthScreen>;
}
