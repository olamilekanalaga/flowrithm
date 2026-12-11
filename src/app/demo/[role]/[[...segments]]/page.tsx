import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Workspace } from "@/components/workspace";
import { CompanyFeature } from "@/features/company";
import { OperationsFeature } from "@/features/operations";
import { ReceivingFinanceFeature } from "@/features/receiving-finance";
import { ProfileFeature } from "@/features/profile";
import { OwnerCommercialFeature } from "@/features/owner-commercial";
import { isRole } from "@/lib/navigation";

type Props = { params: Promise<{ role: string; segments?: string[] }> };

export default async function DemoPage({ params }: Props) {
  const { role, segments } = await params;
  if (!isRole(role)) notFound();
  const view = segments?.join("/") || "dashboard";
  const Screen = view === "profile" || view.startsWith("profile/") ? ProfileFeature
    : role === "main-manager" || role === "site-manager" ? CompanyFeature
    : role === "procurement" || role === "traffic-marshal" ? OperationsFeature
    : role === "supervisor" || role === "finance" ? ReceivingFinanceFeature
    : OwnerCommercialFeature;

  return <Workspace role={role} view={view}>
    <Suspense fallback={<p className="subtle" role="status">Loading workspace…</p>}>
      <Screen role={role} view={view} />
    </Suspense>
  </Workspace>;
}
