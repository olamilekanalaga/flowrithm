import type { ReactNode } from "react";
import { requireUser } from "@/lib/saas/access";
import { SignedInSiteHeader } from "@/features/saas/shell";
import { GuidedCompanyShell } from "@/features/saas/guided-company-shell";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (isRegistrationReview()) return <GuidedCompanyShell>{children}</GuidedCompanyShell>;
  await requireUser();
  return <><SignedInSiteHeader />{children}</>;
}
