"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { useDemo } from "@/lib/demo";
import type { Role } from "@/lib/models";
import { roleLink, roleNames, roleNav } from "@/lib/navigation";
import { ActionLink, Badge, Card, EmptyState, PageTitle } from "./ui";

export function Header({ context = "Product demonstration", workspace = "SiteFlow", desktopWorkspace }: { context?: string; workspace?: string; desktopWorkspace?: string }) {
  return <header className="workspace-header">
    <div className="workspace-bar">
      <Link href="/" className="workspace-brand"><span className={desktopWorkspace ? "workspace-brand-name sm:hidden" : "workspace-brand-name"}>{workspace}</span>{desktopWorkspace && <span className="workspace-brand-name hidden sm:inline">{desktopWorkspace}</span>}</Link>
      <div className="top-utilities">
        <span className="subtle hidden sm:inline">{context}</span>
        <Badge>Demo</Badge>
        <Link href="/">Workspaces</Link>
      </div>
    </div>
  </header>;
}

function RoleNavigation({ role, view }: { role: Role; view: string }) {
  const page = view.split("/")[0];
  return <nav className="workspace-navigation" aria-label={`${roleNames[role]} navigation`}>
    {roleNav[role].map(item => <Link
      key={item.view}
      className="workspace-nav-link"
      aria-current={item.view === page || item.aliases?.includes(page) ? "page" : undefined}
      href={roleLink(role, item.view)}
    >{item.label}</Link>)}
  </nav>;
}

export function Workspace({ role, view, children }: { role: Role; view: string; children: ReactNode }) {
  const { data, projectId, setProjectId } = useDemo();
  const owner = role === "platform-owner";
  const company = role === "main-manager";
  const manager = company || role === "site-manager";
  const projects = owner ? [] : data.projects.filter(project => project.companyId === data.company.id && (
    manager || data.memberships.some(member => member.projectId === project.id && member.role === role && member.status === "approved")
  ));
  const current = projects.find(project => project.id === projectId);
  const firstProject = projects[0]?.id;
  const needsSelection = !company && !owner && !current && !!firstProject;

  useEffect(() => {
    if (needsSelection && firstProject) setProjectId(firstProject);
  }, [firstProject, needsSelection, setProjectId]);

  const context = owner ? "Private owner workspace" : company ? "Company workspace" : "Project workspace";
  const title = owner ? "Platform administration" : company ? data.company.name : (current?.name ?? data.company.name);
  const companyProjects = (className: string) => !owner && projects.length > 1 ? (
    <label className={`project-select ${className}`}>
      <span>Project</span>
      <select aria-label="Current project" value={current?.id ?? ""} onChange={event => setProjectId(event.target.value)}>
        {!current && <option value="">Select a project</option>}
        {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>
  ) : null;

  return <>
    <Header workspace={title} context={context} desktopWorkspace={!owner && !company && current ? `${data.company.name} / ${current.name}` : undefined} />
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <p className="eyebrow">{roleNames[role]}</p>
        {role === "site-manager" && <p className="subtle">{data.company.contactName} · Dual-role demo</p>}
        <RoleNavigation role={role} view={view} />
        {companyProjects("")}
        {company && current && <Link className="workspace-nav-link" href={roleLink("site-manager")}>Open site dashboard</Link>}
      </aside>
      <div className="min-w-0">
        <div className="mobile-workspace">
          <RoleNavigation role={role} view={view} />
          {companyProjects("")}
        </div>
        <main className="workspace-main" id="workspace-main">
          {owner || company || current ? children : needsSelection ? <p className="subtle" role="status">Loading your project…</p> :
            <><PageTitle title={roleNames[role]} subtitle="Project access" /><Card><EmptyState title="No assigned projects" description="A manager needs to approve this role on a company project." action={<ActionLink href="/">Choose a demo workspace</ActionLink>} /></Card></>}
        </main>
      </div>
    </div>
  </>;
}
