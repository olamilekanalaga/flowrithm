import type { ReactNode } from "react";
import { MobileProjectNavigation, ProjectNavigation } from "@/features/saas/project-navigation";
import { requireProject } from "@/lib/saas/access";
import { projectResources } from "@/lib/saas/project-nav";

export default async function ProjectLayout({ children, params }: { children: ReactNode; params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { project, role, companyAdmin } = await requireProject(projectId);
  const base = "/app/projects/" + projectId;
  const links = [
    { href: base, label: "Overview" },
    ...projectResources(role).map(resource => ({ href: base + "/" + resource.id, label: resource.label })),
    ...(["company_admin", "site_manager", "commercial"].includes(role) ? [{ href: base + "/reports", label: "Reports" }] : []),
    ...(companyAdmin || role === "site_manager" ? [{ href: base + "/manage", label: "Manage project" }] : []),
    { href: companyAdmin ? "/app/projects" : "/app", label: "Workspaces" },
  ];

  return <div className="workspace-shell">
    <aside className="workspace-sidebar"><strong>{project.name}</strong><ProjectNavigation items={links} /></aside>
    <div className="min-w-0">
      <MobileProjectNavigation name={project.name} items={links} />
      <main className="workspace-main" id="workspace-main">{children}</main>
    </div>
  </div>;
}
