import "server-only";
import type { requireUser } from "@/lib/saas/access";

export type DailyReportScope = "personal" | "project" | "company" | "platform";

export type DailyReference = { id: string; label: string; kind: string; href: string };
type DailyMetric = { key: string; label: string; value: number | null; unit: string; source: string; basis: string };
type DailyFinding = { key: string; title: string; detail: string; level: string; count?: number; references: DailyReference[] };
type DailySection = { id: string; title: string; metrics: DailyMetric[]; findings: DailyFinding[]; references: DailyReference[] };
type DailySuggestion = { key: string; prompt: string; context: string; references: DailyReference[] };

export type DailyReport = {
  scope: DailyReportScope;
  report_date: string;
  timezone: string;
  as_of: string;
  company_id: string | null;
  project_id: string | null;
  role: string;
  title: string;
  sections: DailySection[];
  suggestions: DailySuggestion[];
};

export type DailyReportQuery = {
  scope: DailyReportScope;
  day: string;
  companyId?: string;
  projectId?: string;
};

export type DailySchedule = {
  configured: boolean;
  cadence: "off" | "daily" | "end_of_shift" | "weekly" | "monthly";
  local_time: string;
  timezone: string;
  weekday: number;
  month_day: number;
  rule_alerts: boolean;
  next_due_at: string | null;
};

export type DailyReportVersion = {
  version: number;
  calculated_at: string;
  ai_available: boolean;
  interpretation: { status: "draft"; summary: string; created_at: string; cost_micros: number } | null;
};

type ReportClient = Awaited<ReturnType<typeof requireUser>>["client"];

const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
});

export function londonReportDay() {
  return calendar.format(new Date());
}

export function resolveReportDay(value: string | string[] | undefined, latest = londonReportDay()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > latest) return latest;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : latest;
}

export function reportScopeArgs(query: Pick<DailyReportQuery, "scope" | "companyId" | "projectId">) {
  return {
    p_scope: query.scope,
    ...(query.companyId ? { p_company_id: query.companyId } : {}),
    ...(query.projectId ? { p_project_id: query.projectId } : {}),
  };
}

export function dailyReportArgs(query: DailyReportQuery) {
  return { ...reportScopeArgs(query), p_report_date: query.day };
}

function matchesRequest(value: unknown, query: DailyReportQuery): value is DailyReport {
  const report = value as DailyReport | null;
  return !!report && report.scope === query.scope && report.report_date === query.day && Array.isArray(report.sections)
    && (!query.projectId || report.project_id === query.projectId) && (!query.companyId || report.company_id === query.companyId);
}

export async function getDailyReport(client: ReportClient, query: DailyReportQuery) {
  const [snapshot, settings] = await Promise.all([
    client.rpc("daily_intelligence_version", dailyReportArgs(query)),
    client.rpc("daily_intelligence_schedule", reportScopeArgs(query)),
  ]);
  const version = snapshot.error ? null : snapshot.data as (DailyReportVersion & { report: unknown }) | null;
  const schedule = settings.error ? null : settings.data as DailySchedule | null;
  if (version && matchesRequest(version.report, query)) return { report: version.report, version, schedule };
  const result = await client.rpc("get_daily_intelligence", dailyReportArgs(query));
  return { report: matchesRequest(result.data, query) ? result.data : null, version: null, schedule };
}
