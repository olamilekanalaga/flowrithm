import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/ui";
import { DailyReportView, ReportFilters } from "@/features/saas/daily-intelligence/report-view";
import { DailyReportOptions } from "@/features/saas/daily-intelligence/report-options";
import { getDailyReport, londonReportDay, resolveReportDay, type DailyReportQuery } from "@/features/saas/daily-intelligence/report";
import { requireUser } from "@/lib/saas/access";

const path = "/app/projects/daily-intelligence";

export default async function CompanyDailyIntelligence({ searchParams }: {
  searchParams: Promise<{ date?: string | string[]; company?: string | string[]; result?: string | string[] }>;
}) {
  const { client, user } = await requireUser();
  const { date, company, result } = await searchParams;
  const memberships = await client.from("company_memberships").select("company_id").eq("user_id", user.id)
    .eq("role", "company_admin").eq("status", "approved");
  if (!memberships.data?.length) notFound();
  const companies = await client.from("companies").select("id,name").eq("status", "approved")
    .in("id", memberships.data.map(row => row.company_id)).order("name");
  if (!companies.data?.length) notFound();
  const current = company === undefined ? companies.data[0] : companies.data.find(row => row.id === company);
  if (!current) notFound();
  const latest = londonReportDay();
  const day = resolveReportDay(date, latest);
  const reportQuery: DailyReportQuery = { day, scope: "company", companyId: current.id };
  const { report, tables, version, schedule } = await getDailyReport(client, reportQuery);

  return <main className="site-container">
    <PageTitle title="Daily Intelligence" subtitle={current.name} action={<Link href="/app/projects/reports" className="button button-secondary">Company reports</Link>} />
    <ReportFilters path={path} day={day} latest={latest} scope="company" company={current.id} companies={companies.data} />
    <DailyReportView report={report} tables={tables} />
    <DailyReportOptions query={reportQuery} version={version} schedule={schedule} result={result} />
  </main>;
}
