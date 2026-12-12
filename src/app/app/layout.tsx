import type { ReactNode } from "react";
import { requireUser } from "@/lib/saas/access";
import { SignedInSiteHeader } from "@/features/saas/shell";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireUser();
  if (isRegistrationReview()) return children;
  return <><SignedInSiteHeader />{children}</>;
}
