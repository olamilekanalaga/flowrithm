import "server-only";
import type { requireUser } from "@/lib/saas/access";
import type { ReportTable } from "@/lib/saas/report-tables";
import { projectDailyReport } from "./report-table-data";

export type DailyReportScope = "personal" | "project" | "company" | "platform";

export type DailyReference = { id: string; label: string; kind: string; href: string };
type DailyMetric = { key: string; label: string; value: number | null; unit: string; source: string; basis: string };
type DailyFinding = { key: string; title: string; detail: string; level: string; count?: number; references: DailyReference[] };
type DailySection = { id: string; project_id?: string; title: string; metrics: DailyMetric[]; findings: DailyFinding[]; references: DailyReference[] };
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
  role?: string;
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

function exactDisplay(micro: unknown, minimumDecimals = 0) {
  if (typeof micro !== "string" || !/^\d+$/.test(micro)) return "Unavailable";
  const value = BigInt(micro);
  const fraction = (value % BigInt(1_000_000)).toString().padStart(6,"0").replace(/0+$/,"").padEnd(minimumDecimals,"0");
  return (value / BigInt(1_000_000)).toLocaleString("en-GB") + (fraction ? "." + fraction : "");
}

async function getWalletTable(client: ReportClient, query: DailyReportQuery): Promise<ReportTable | null> {
  const personal = query.scope === "personal" && query.projectId;
  const company = query.scope === "company" || query.scope === "project" && query.role === "company_admin";
  if (!query.companyId || !personal && !company) return null;
  const summary = await client.rpc("ai_wallet_daily_summary", {
    p_company_id: query.companyId,
    p_project_id: query.projectId ?? null,
    p_day: query.day,
    p_company_summary: company,
  });
  if (summary.error || !summary.data || typeof summary.data !== "object") return null;
  const data = summary.data as Record<string, unknown>;
  const charge = exactDisplay(data.charge_gbp_micros, 2);
  return {
    id: "daily-wallet",
    title: personal ? "My recorded AI usage" : "Recorded AI consumption",
    kind: "metrics",
    columns: [{ key: "activity", label: "Metric", format: "text" }, { key: "value", label: "Recorded", format: "text" }],
    rows: [
      { id: "questions", cells: { activity: "Settled Ask requests", value: typeof data.requests === "string" ? data.requests : "Unavailable" } },
      { id: "credits", cells: { activity: "Credits consumed", value: exactDisplay(data.credits_micros) } },
      { id: "charges", cells: { activity: "AI expenditure", value: charge === "Unavailable" ? charge : "£" + charge } },
      ...(company ? [{ id: "approvals", cells: { activity: "Pending access requests",
        value: typeof data.pending_requests === "string" ? data.pending_requests : "Unavailable" } }] : []),
    ],
  };
}

export async function getDailyReport(client: ReportClient, query: DailyReportQuery) {
  const [snapshot, settings, walletTable] = await Promise.all([
    client.rpc("daily_intelligence_version", dailyReportArgs(query)),
    client.rpc("daily_intelligence_schedule", reportScopeArgs(query)),
    getWalletTable(client,query),
  ]);
  const version = snapshot.error ? null : snapshot.data as (DailyReportVersion & { report: unknown }) | null;
  const schedule = settings.error ? null : settings.data as DailySchedule | null;
  if (version) {
    const { report: source, ...metadata } = version;
    const scoped = projectDailyReport(source, query);
    if (scoped) return { ...scoped, tables: walletTable ? [...scoped.tables, walletTable] : scoped.tables, version: metadata, schedule };
  }
  const result = await client.rpc("get_daily_intelligence", dailyReportArgs(query));
  const scoped = result.error ? null : projectDailyReport(result.data, query);
  return { report: scoped?.report ?? null, tables: [...(scoped?.tables ?? []), ...(walletTable ? [walletTable] : [])], version: null, schedule };
}
