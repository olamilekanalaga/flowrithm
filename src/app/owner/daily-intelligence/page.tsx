import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { DailyReportView, ReportFilters } from "@/features/saas/daily-intelligence/report-view";
import { DailyReportOptions } from "@/features/saas/daily-intelligence/report-options";
import { getDailyReport, londonReportDay, resolveReportDay, type DailyReportQuery } from "@/features/saas/daily-intelligence/report";
import { requireOwner } from "@/lib/saas/access";

const path = "/owner/daily-intelligence";

export default async function PlatformDailyIntelligence({ searchParams }: {
  searchParams: Promise<{ date?: string | string[]; result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const latest = londonReportDay();
  const { date, result } = await searchParams;
  const day = resolveReportDay(date, latest);
  const reportQuery: DailyReportQuery = { day, scope: "platform" };
  const { report, tables, version, schedule } = await getDailyReport(client, reportQuery);
  return <main className="site-container">
    <PageTitle title="Daily Intelligence" subtitle="Platform activity" action={<Link href="/owner" className="button button-secondary">Platform overview</Link>} />
    <ReportFilters path={path} day={day} latest={latest} scope="platform" />
    <DailyReportView report={report} tables={tables} />
    <DailyReportOptions query={reportQuery} version={version} schedule={schedule} result={result} />
  </main>;
}
