"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useDemo } from "@/lib/demo";
import type { Role } from "@/lib/models";
import { canAccessRole, roleLink, roleNav } from "@/lib/navigation";
import { getPerson } from "@/lib/people";
import { useDemoSession } from "@/lib/session";
import { ActionLink, Badge, Card, EmptyState, PageTitle } from "./ui";

export function Header({ workspace = "SiteFlow", desktopWorkspace, account, navigationToggle }: {
  workspace?: string;
  desktopWorkspace?: string;
  account?: { href: string; initials: string; avatar?: string };
  navigationToggle?: ReactNode;
}) {
  return <header className="workspace-header">
    <div className="workspace-bar">
      <div className="workspace-brand-group">
        {navigationToggle}
        <Link href="/" className="workspace-brand"><span className={desktopWorkspace ? "workspace-brand-name sm:hidden" : "workspace-brand-name"}>{workspace}</span>{desktopWorkspace && <span className="workspace-brand-name hidden sm:inline">{desktopWorkspace}</span>}</Link>
      </div>
      <div className="top-utilities">
        <Badge>Demo</Badge>
        <Link href="/">Workspaces</Link>
        {account && <Link href={account.href} className={`account-link ${account.avatar === "ring" ? "account-link-outline" : ""}`} aria-label="My profile" title="My profile">
          {account.avatar === "silhouette" ? <span className="account-silhouette" aria-hidden="true" /> : <span aria-hidden="true">{account.initials}</span>}
        </Link>}
      </div>
    </div>
  </header>;
}

function RoleNavigation({ role, view, onSelect }: { role: Role; view: string; onSelect?: () => void }) {
  const page = view.split("/")[0];
  return <nav className="workspace-navigation" aria-label="Workspace">
    {roleNav[role].map(item => <Link
      key={item.view}
      className="workspace-nav-link"
      aria-current={item.view === page || item.aliases?.includes(page) ? "page" : undefined}
      href={roleLink(role, item.view)}
      onClick={onSelect}
    >{item.label}</Link>)}
  </nav>;
}

export function Workspace({ role, view, children }: { role: Role; view: string; children: ReactNode }) {
  const { data, projectId, setProjectId } = useDemo();
  const { session, signedOut, setSession } = useDemoSession();
  const navigationId = useId();
  const drawer = useRef<HTMLDialogElement>(null);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const owner = role === "platform-owner";
  const company = role === "main-manager";
  const profileView = view === "profile" || view.startsWith("profile/");
  const preview = session?.mode !== "signed-in";
  const person = getPerson(data, role, projectId, preview && session?.role !== role ? null : session);
  const roleAllowed = !signedOut && canAccessRole(session, role);
  const tenantAllowed = preview || owner || person?.companyId === data.company.id;
  const allProjectsAllowed = preview ? company || role === "site-manager" : session.role === "main-manager";
  const projects = owner ? [] : data.projects.filter(project => project.companyId === data.company.id && (
    allProjectsAllowed || data.memberships.some(member => member.projectId === project.id && member.role === role &&
      member.status === "approved" && (preview || (member.userId
        ? member.userId === person?.id
        : member.email.toLowerCase() === person?.email.toLowerCase())))
  ));
  const current = projects.find(project => project.id === projectId);
  const assigned = projects.find(project => project.id === session?.projectId)?.id ?? projects[0]?.id;
  const needsSelection = roleAllowed && tenantAllowed && !company && !owner && !current && !!assigned;
  const profileId = person?.id;
  const previewSelection = !signedOut && preview && !!profileId && (session?.role !== role || session.profileId !== profileId);

  useEffect(() => {
    if (needsSelection && assigned) setProjectId(assigned);
  }, [assigned, needsSelection, setProjectId]);

  useEffect(() => {
    if (previewSelection && profileId) setSession({ profileId, role, mode: "preview" });
  }, [previewSelection, profileId, role, setSession]);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 820px)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (!event.matches) drawer.current?.close();
    }
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => { drawer.current?.close(); }, [role, view]);

  function openNavigation() {
    if (!drawer.current || drawer.current.open) return;
    drawer.current.showModal();
    setNavigationOpen(true);
  }

  function closeNavigation() {
    drawer.current?.close();
  }

  const title = owner ? "SiteFlow" : company ? data.company.name : (current?.name ?? data.company.name);
  const accountRole = roleAllowed ? role : session?.role ?? role;
  const initials = [person?.firstName[0], person?.lastName[0]].filter(Boolean).join("").toUpperCase() || "ME";
  const account = { initials, href: roleLink(accountRole, "profile"), avatar: person?.avatar };
  const companyProjects = !owner && projects.length > 1 ? (
    <label className="project-select">
      <span>Project</span>
      <select aria-label="Current project" value={current?.id ?? ""} onChange={event => setProjectId(event.target.value)}>
        {!current && <option value="">Select a project</option>}
        {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </label>
  ) : null;
  const canView = roleAllowed && tenantAllowed && (owner || company || !!current || (profileView && !!person));
  const permissionMessage = signedOut ? "Sign in required" : !roleAllowed || !tenantAllowed ? "Workspace unavailable" : "No assigned projects";
  const hasNavigation = roleAllowed && tenantAllowed;

  return <>
    <Header
      workspace={hasNavigation ? title : "SiteFlow"}
      account={hasNavigation ? account : undefined}
      desktopWorkspace={hasNavigation && !owner && !company && current ? `${data.company.name} / ${current.name}` : undefined}
      navigationToggle={hasNavigation && <button type="button" className="workspace-menu-toggle" aria-label="Open navigation"
        aria-haspopup="dialog" aria-controls={navigationId} aria-expanded={navigationOpen} onClick={openNavigation}>
        <span className="workspace-menu-icon" aria-hidden="true"><span /><span /><span /></span>
      </button>}
    />
    {hasNavigation && <dialog id={navigationId} ref={drawer} className="workspace-drawer" aria-labelledby={`${navigationId}-title`}
      onClose={(event) => setNavigationOpen(event.currentTarget.open)}
      onClick={(event) => { if (event.target === event.currentTarget) closeNavigation(); }}>
      <div className="workspace-drawer-content">
        <div className="workspace-drawer-heading">
          <h2 id={`${navigationId}-title`}>Navigation</h2>
          <button className="workspace-drawer-close" type="button" aria-label="Close navigation" onClick={closeNavigation}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <RoleNavigation role={role} view={view} onSelect={closeNavigation} />
        {companyProjects}
        {company && current && <Link className="workspace-nav-link" href={roleLink("site-manager")} onClick={closeNavigation}>Project overview</Link>}
      </div>
    </dialog>}
    <div className="workspace-shell">
      {hasNavigation && <aside className="workspace-sidebar">
        <RoleNavigation role={role} view={view} />
        {companyProjects}
        {company && current && <Link className="workspace-nav-link" href={roleLink("site-manager")}>Project overview</Link>}
      </aside>}
      <div className={hasNavigation ? "min-w-0" : "col-span-full min-w-0"}>
        <main className="workspace-main" id="workspace-main">
          {canView && !previewSelection ? children : needsSelection || previewSelection ? <p className="subtle" role="status">Loading…</p> :
            <><PageTitle title="Project access" /><Card><EmptyState title={permissionMessage} action={<ActionLink href={signedOut ? "/access/login" : session?.mode === "signed-in" ? roleLink(session.role) : "/"}>{signedOut ? "Sign in" : "Open workspace"}</ActionLink>} /></Card></>}
        </main>
      </div>
    </div>
  </>;
}
