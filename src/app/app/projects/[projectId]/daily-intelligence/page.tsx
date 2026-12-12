import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { DailyReportView, ReportFilters, reportUrl } from "@/features/saas/daily-intelligence/report-view";
import { DailyReportOptions } from "@/features/saas/daily-intelligence/report-options";
import { getDailyReport, londonReportDay, resolveReportDay, type DailyReportQuery } from "@/features/saas/daily-intelligence/report";
import { requireProject } from "@/lib/saas/access";

export default async function ProjectDailyIntelligence({ params, searchParams }: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ date?: string | string[]; scope?: string | string[]; result?: string | string[] }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const { client, project, role } = await requireProject(projectId);
  const latest = londonReportDay();
  const day = resolveReportDay(query.date, latest);
  const scope = query.scope === "personal" ? "personal" : "project";
  const path = `/app/projects/${project.id}/daily-intelligence`;
  const reportQuery: DailyReportQuery = { day, scope, projectId: project.id, companyId: project.company_id, role };
  const { report, tables, version, schedule } = await getDailyReport(client, reportQuery);
  return <div className="stack">
    <PageTitle title={scope === "personal" ? "My Activity" : "Daily Intelligence"} subtitle={project.name} />
    <nav className="actions" aria-label="Daily Intelligence views">
      <Link href={reportUrl(path, day)} aria-current={scope === "project" ? "page" : undefined}
        className={`button button-${scope === "project" ? "primary" : "secondary"}`}>Project summary</Link>
      <Link href={reportUrl(path, day, { scope: "personal" })} aria-current={scope === "personal" ? "page" : undefined}
        className={`button button-${scope === "personal" ? "primary" : "secondary"}`}>My Activity</Link>
      <Link href={`/app/projects/${project.id}/notifications`} className="button button-secondary">Notifications</Link>
    </nav>
    <ReportFilters path={path} day={day} latest={latest} scope={scope} />
    <DailyReportView report={report} tables={tables} />
    <DailyReportOptions query={reportQuery} version={version} schedule={schedule} result={query.result} />
  </div>;
}
