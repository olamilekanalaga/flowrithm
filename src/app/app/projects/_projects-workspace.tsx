import type { ReactNode } from "react";
import { Panel, Records, Warning } from "@/app/owner/_ui";
import { RecordsBarChart } from "@/components/records-charts";
import { MetricCards } from "@/components/ui";

export function ProjectsWorkspace({ companyName, actions, feedback, rows, loadError, activeProjectCount, managedCompanyCount,
  statusChart = [], children }: {
  companyName?: string;
  actions?: ReactNode;
  feedback?: ReactNode;
  rows: { id: string; cells: ReactNode[] }[];
  loadError?: boolean;
  activeProjectCount: number;
  managedCompanyCount: number;
  statusChart?: { label: string; value: number }[];
  children?: ReactNode;
}) {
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
      { label: "Listed projects", value: rows.length },
      { label: "Active projects in this list", value: activeProjectCount },
      { label: "Managed companies", value: managedCompanyCount },
    ]} />}
    {statusChart.length > 0 && <RecordsBarChart title="Listed projects by status" data={statusChart} />}
    <Panel title="Project workspaces">
      {loadError ? <Warning /> : <Records
        caption="Accessible projects"
        columns={["Project", "Company", "Location", "Status", "Created", "Administration"]}
        rows={rows}
        empty="No project workspaces are available to this account."
      />}
    </Panel>
    {children}
  </main>;
}
