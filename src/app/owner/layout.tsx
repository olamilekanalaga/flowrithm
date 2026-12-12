import type { ReactNode } from "react";
import { SignedInSiteHeader } from "@/features/saas/shell";
import { requireOwner } from "@/lib/saas/access";

export default async function OwnerLayout({ children }: { children: ReactNode }) {
  await requireOwner();
  return <><SignedInSiteHeader workspace="Private platform workspace" />{children}</>;
}
