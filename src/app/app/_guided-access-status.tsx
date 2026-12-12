"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Badge } from "@/components/ui";
import { BrandedSplash } from "@/features/saas/branded-splash";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { AccessStatus } from "./_access-status";

export function GuidedAccessStatus() {
  const router = useRouter();
  const { ready, registration, persisted } = useGuidedRegistration();

  useEffect(() => {
    if (ready && !registration) router.replace("/register");
  }, [ready, registration, router]);

  if (!ready || !registration) return <BrandedSplash />;

  const companyName = registration.details.companyName;
  return <AccessStatus applications={[{
    id: "company-registration",
    cells: [<div key="application"><span>Company registration</span>{companyName && <div className="subtle">{companyName}</div>}</div>,
      "—", <Badge key="status" tone="warning">Awaiting approval</Badge>, persisted ? "Saved in this browser" : "Saved for this visit"],
  }]} actions={<Link className="button button-secondary" href="/register?edit=1">Edit registration</Link>} />;
}
