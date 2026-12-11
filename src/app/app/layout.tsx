import type { ReactNode } from "react";
import { SiteHeader } from "@/features/saas/shell";
import { requireUser } from "@/lib/saas/access";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <><SiteHeader signedIn />{children}</>;
}
