import type { ReactNode } from "react";
import { requireUser } from "@/lib/saas/access";
import { SignedInSiteHeader, SiteHeader } from "@/features/saas/shell";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (isRegistrationReview()) return <><SiteHeader />{children}</>;
  await requireUser();
  return <><SignedInSiteHeader />{children}</>;
}
