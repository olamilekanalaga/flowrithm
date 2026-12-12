import Link from "next/link";
import type { FormEventHandler, ReactNode } from "react";
import { dateLabel, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { RecordsBarChart } from "@/components/records-charts";
import { MetricCards, Notice } from "@/components/ui";

type WorkspaceProject = {
  id: string;
  name: string;
  companyName?: string;
  location: string;
  status: string;
  createdAt: string;
  href: string;
  canManage: boolean;
};

export function ProjectsWorkspace({ companyName, actions, feedback, projects, loadError, managedCompanyCount, children }: {
  companyName?: string;
  actions?: ReactNode;
  feedback?: ReactNode;
  projects: WorkspaceProject[];
  loadError?: boolean;
  managedCompanyCount: number;
  children?: ReactNode;
}) {
  const projectStatuses = new Map<string, number>();
  for (const { status } of projects) projectStatuses.set(status, (projectStatuses.get(status) ?? 0) + 1);
  const statusChart = [...projectStatuses].sort(([first], [second]) => first.localeCompare(second))
    .map(([status, value]) => ({ label: status.charAt(0).toUpperCase() + status.slice(1).replaceAll("_", " "), value }));

  return <main className="site-container">
    <header className="page-heading">
      <div className="min-w-0">
        <h1>Projects</h1>
        {companyName && <p className="page-subtitle break-words">{companyName}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
    {feedback}
    {!loadError && <MetricCards label="Workspace overview" items={[
      { label: "Listed projects", value: projects.length },
      { label: "Active projects in this list", value: projectStatuses.get("active") ?? 0 },
      { label: "Managed companies", value: managedCompanyCount },
    ]} />}
    {statusChart.length > 0 && <RecordsBarChart title="Listed projects by status" data={statusChart} />}
    <Panel title="Project workspaces">
      {loadError ? <Warning /> : <Records
        caption="Accessible projects"
        columns={["Project", "Company", "Location", "Status", "Created", "Administration"]}
        rows={projects.map(project => ({ id: project.id, cells: [
          <Link key="project" href={project.href}>{project.name}</Link>,
          project.companyName ?? "—",
          project.location,
          <Status key="status" value={project.status} />,
          dateLabel(project.createdAt),
          project.canManage ? <Link key="manage" href={`/app/projects/${project.id}/manage`}>Manage project</Link> : "—",
        ] }))}
        empty="No project workspaces are available to this account."
      />}
    </Panel>
    {children}
  </main>;
}

export function ProjectCreationForm({ companies, action, onSubmit, disabled, error }: {
  companies: { id: string; name: string }[];
  action?: (fields: FormData) => void | Promise<void>;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  disabled?: boolean;
  error?: string;
}) {
  const registeredCompany = companies.length === 1 ? companies[0] : undefined;

  return <Panel title="Create a project">
    <form className="stack" action={action} method={onSubmit ? "post" : undefined} onSubmit={onSubmit}>
      {error && <Notice title={error} tone="negative" />}
      {registeredCompany && <div className="min-w-0">
        <p className="subtle">Company</p>
        <p className="break-words font-semibold">{registeredCompany.name}</p>
        {action && <input type="hidden" name="companyId" value={registeredCompany.id} />}
      </div>}
      <div className="form-grid">
        {!registeredCompany && <label className="field">Company
          <select name="companyId" required defaultValue="">
            <option value="" disabled>Select company</option>
            {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        </label>}
        <label className="field">Project name<input name="name" minLength={2} maxLength={160} required /></label>
        <label className="field">Location<input name="location" minLength={2} maxLength={160} required /></label>
      </div>
      <div className="actions"><button className="button button-primary" disabled={disabled}>Create project</button></div>
    </form>
  </Panel>;
}
