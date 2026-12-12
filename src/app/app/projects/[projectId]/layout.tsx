import type { ReactNode } from "react";
import { MobileProjectNavigation, ProjectNavigation } from "@/features/saas/project-navigation";
import { ConnectionNotice } from "@/features/saas/connection-notice";
import { ProjectRealtime } from "@/features/saas/project-realtime";
import { getProjectRevision } from "@/lib/saas/project-signals";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { requireProject } from "@/lib/saas/access";
import { projectResources } from "@/lib/saas/project-nav";

export default async function ProjectLayout({ children, params }: { children: ReactNode; params: Promise<{ projectId: string }> }) {
  if (isRegistrationReview()) return <main className="site-container stack">{children}</main>;
  const { projectId } = await params;
  const { client, project, role, companyAdmin } = await requireProject(projectId);
  const revision = await getProjectRevision(client, projectId);
  const base = "/app/projects/" + projectId;
  const links = [
    { href: base, label: "Overview" },
    ...projectResources(role).map(resource => ({ href: base + "/" + resource.id, label: resource.label })),
    ...(["company_admin", "site_manager", "supervisor", "commercial"].includes(role) ? [{ href: base + "/reports", label: "Reports" }] : []),
    ...(companyAdmin || role === "site_manager" ? [{ href: base + "/manage", label: "Manage project" }] : []),
    ...(companyAdmin ? [{ href: base + "/permissions", label: "Site permissions" }] : []),
    { href: companyAdmin ? "/app/projects" : "/app", label: "Workspaces" },
  ];

  return <div className="workspace-shell">
    <ProjectRealtime projectId={projectId} revision={revision} />
    <aside className="workspace-sidebar"><strong>{project.name}</strong><ProjectNavigation items={links} /></aside>
    <div className="min-w-0">
      <MobileProjectNavigation name={project.name} items={links} />
      <main className="workspace-main" id="workspace-main"><ConnectionNotice />{children}</main>
    </div>
  </div>;
}
