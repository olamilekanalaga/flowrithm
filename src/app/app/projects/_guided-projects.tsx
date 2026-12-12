"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LinkButton } from "@/app/owner/_ui";
import { BrandedSplash } from "@/features/saas/branded-splash";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { ProjectsWorkspace } from "./_projects-workspace";

export function GuidedProjects() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const hasRegistration = registration !== null;

  useEffect(() => {
    if (ready && !hasRegistration) router.replace("/register");
  }, [ready, hasRegistration, router]);

  if (!ready || !registration) return <BrandedSplash />;

  const companyName = registration.details.companyName;
  return <ProjectsWorkspace companyName={companyName} rows={[]} activeProjectCount={0} managedCompanyCount={companyName.trim() ? 1 : 0}
    actions={<LinkButton href="/register?edit=1">Edit registration</LinkButton>} />;
}
