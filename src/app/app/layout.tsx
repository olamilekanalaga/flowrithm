import type { ReactNode } from "react";
import { requireUser } from "@/lib/saas/access";
import { SignedInSiteHeader } from "@/features/saas/shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <><SignedInSiteHeader />{children}</>;
}
