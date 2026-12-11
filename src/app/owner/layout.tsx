import type { ReactNode } from "react";
import { SiteHeader } from "@/features/saas/shell";
import { requireOwner } from "@/lib/saas/access";

export default async function OwnerLayout({ children }: { children: ReactNode }) {
  await requireOwner();
  return <><SiteHeader signedIn workspace="Private platform workspace" />{children}</>;
}
