"use client";

import Link from "next/link";
import { LinkButton, Panel, Records, Status } from "@/app/owner/_ui";
import { PageTitle } from "@/components/ui";
import { useGuidedProjects } from "@/features/saas/guided-project-store";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";

export function GuidedBilling() {
  const { registration } = useGuidedRegistration();
  const { projects } = useGuidedProjects();
  if (!registration) return null;

  return <main className="site-container stack">
    <PageTitle title="Billing" subtitle={registration.details.companyName.trim() || "Registered company"}
      action={<LinkButton href="/app/projects">Projects</LinkButton>} />
    <Panel title="Project subscriptions">
      <Records caption="Project subscriptions" columns={["Project", "Location", "Project status", "Subscription status"]}
        rows={projects.map(project => ({
          id: project.id,
          cells: [
            <Link key="project" href={`/app/projects/${project.id}/manage`}>{project.name}</Link>,
            project.location,
            <Status key="project-status" value={project.status} />,
            <Status key="subscription-status" value="no_subscription" />,
          ],
        }))} empty="Create a project to see its subscription status here." />
    </Panel>
    <Panel title="Monthly company bill">
      <p className="subtle">No active project charges are recorded.</p>
    </Panel>
  </main>;
}
