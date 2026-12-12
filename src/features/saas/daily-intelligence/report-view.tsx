import Link from "next/link";
import { RecordsBarChart } from "@/components/records-charts";
import { Card, Field, MetricCards, Notice } from "@/components/ui";
import { Details, Records, titleLabel } from "@/app/owner/_ui";
import { formatReportCell, type ReportSourceReference, type ReportTable } from "@/lib/saas/report-tables";
import type { DailyReport, DailyReportScope } from "./report";

const timestampFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const reportDateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });

export function reportUrl(path: string, day: string, query: Record<string, string> = {}) {
  return `${path}?${new URLSearchParams({ date: day, ...query })}`;
}

export function ReportFilters({ path, day, latest, scope, company, companies }: {
  path: string; day: string; latest: string; scope: DailyReportScope; company?: string;
  companies?: { id: string; name: string }[];
}) {
  return <Card title="Report filters">
    <form action={path} method="get" className="toolbar">
      {scope === "personal" && <input name="scope" type="hidden" value="personal" />}
      {companies?.length
        ? <Field label="Company"><select name="company" defaultValue={company}>
          {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>
        : company && <input name="company" type="hidden" value={company} />}
      <Field label="Report date"><input name="date" type="date" required max={latest} defaultValue={day} /></Field>
      <button className="button button-primary" type="submit">View report</button>
    </form>
  </Card>;
}

export function dailyReferencePath(path: string) {
  if (!/^\/(?:app|owner)(?:\/|[?#]|$)/.test(path) || path.includes("\\") || /[\x00-\x1f]/.test(path)) return undefined;
  const resolved = new URL(path, "https://flowgrithm.test");
  return resolved.origin === "https://flowgrithm.test" && /^\/(?:app|owner)(?:\/|$)/.test(resolved.pathname)
    ? resolved.pathname + resolved.search + resolved.hash
    : undefined;
}

function SourceRecord({ reference }: { reference: ReportSourceReference }) {
  const href = dailyReferencePath(reference.href);
  return href ? <Link href={href}>{reference.label}</Link> : reference.label;
}

function DailyTable({ table }: { table: ReportTable }) {
  const linkColumn = table.columns.some(column => column.format === "link");
  const includeEvidence = !linkColumn && table.rows.some(row => row.references?.length);
  const columns = table.columns.map(column => column.label);
  if (includeEvidence) columns.push("Supporting records");

  return <Records caption={table.title} columns={columns} rows={table.rows.map(row => {
    const unit = typeof row.cells.unit === "string" ? row.cells.unit : undefined;
    const cells = table.columns.map(column => {
      const value = row.cells[column.key];
      if (column.format === "link" && row.references?.[0]) return <SourceRecord key={column.key} reference={row.references[0]} />;
      if (column.key === "value" && table.kind === "metrics") return <strong key={column.key}>{formatReportCell(value, column, unit)}</strong>;
      if (column.key === "level" || column.key === "kind") return typeof value === "string" ? titleLabel(value) : "—";
      if (column.key === "count" && value === null) return "—";
      if (column.key === "unit" && typeof value === "string") return value.replace(/_minor$| minor units$/, "");
      return formatReportCell(value, column);
    });
    if (includeEvidence) cells.push(row.references?.length ? <div key="evidence" className="stack">
      {row.references.map(reference => <SourceRecord key={reference.kind + ":" + reference.id} reference={reference} />)}
    </div> : "—");
    return { id: row.id, cells };
  })} />;
}

type SummaryMetric = { key: string; label: string; value: string; amount: number | null; unit: string; basis?: string };

function summaryMetrics(table: ReportTable) {
  const valueColumn = table.columns.find(column => column.key === "value");
  if (!valueColumn) return [];
  return table.rows.flatMap<SummaryMetric>(row => {
    const label = row.cells.metric ?? row.cells.activity;
    if (typeof label !== "string") return [];
    const unit = typeof row.cells.unit === "string" ? row.cells.unit : "";
    const raw = row.cells.value;
    return [{
      key: row.id,
      label,
      value: formatReportCell(raw, valueColumn, unit || undefined),
      amount: typeof raw === "number" && Number.isFinite(raw) ? raw : null,
      unit,
      basis: typeof row.cells.basis === "string" ? row.cells.basis : undefined,
    }];
  });
}

const dailyComparisons: Readonly<Record<string, { title: string; keys: string[]; subtitle?: string }>> = {
  gate: { title: "Vehicle movements", keys: ["vehicle_arrivals", "vehicle_departures"] },
  schedule: { title: "Load routing", keys: ["scheduled_activities", "missing_routing", "partial_allocations"] },
  receiving: { title: "Receipt quantities", keys: ["delivered_quantity", "accepted_quantity", "rejected_quantity"] },
  procurement: { title: "Order quantities", keys: ["ordered_quantity", "outstanding_quantity"],
    subtitle: "New orders on the report date and all outstanding quantities at cutoff" },
  equipment: { title: "Equipment collections", keys: ["equipment_awaiting_collection", "equipment_late_collections"] },
  finance: { title: "Order, receipt and invoice values", keys: ["ordered_value", "accepted_value", "invoice_value"],
    subtitle: "Report date, excluding VAT" },
  personal: { title: "My recorded actions by type", keys: [] },
  platform_ai: { title: "Provider exceptions", keys: ["provider_rate_limits", "provider_errors"] },
};

function DailySectionSummary({ table, section }: { table: ReportTable; section?: string }) {
  const metrics = summaryMetrics(table);
  if (!metrics.length) return null;

  const comparison = section ? dailyComparisons[section] : undefined;
  const compared = new Map<string, { label: string; value: number }[]>();
  if (comparison) {
    const keys = section === "personal"
      ? metrics.filter(metric => metric.unit === "actions" && metric.key !== "recorded_actions").map(metric => metric.key)
      : comparison.keys;
    for (const key of keys) {
      for (const metric of metrics) {
        if ((metric.key === key || metric.key.startsWith(key + ":")) && metric.amount !== null) {
          const points = compared.get(metric.unit) ?? [];
          points.push({ label: metric.label, value: metric.amount });
          compared.set(metric.unit, points);
        }
      }
    }
  }

  const duplicateLabels = new Set(metrics.filter((metric, index) =>
    metrics.some((other, otherIndex) => otherIndex !== index && other.label === metric.label)).map(metric => metric.label));
  const qualifiedLabel = (metric: SummaryMetric) => duplicateLabels.has(metric.label) && metric.unit
    ? `${metric.label} (${metric.unit.replace(/_minor$| minor units$/, "")})`
    : metric.label;
  const charts = [...compared].filter(([, points]) => points.length >= 2);
  return <>
    <MetricCards label={`${table.title} key figures`} items={metrics.slice(0, 4).map(metric => ({
      label: qualifiedLabel(metric),
      value: metric.amount !== null && ["minutes", "hours", "ms"].includes(metric.unit)
        ? `${metric.value} ${metric.unit}` : metric.value,
      detail: metric.basis,
    }))} />
    {comparison && charts.map(([unit, points]) => <RecordsBarChart key={unit}
      title={section === "receiving" || section === "procurement" ? `${comparison.title} (${unit})` : comparison.title}
      subtitle={comparison.subtitle} data={points} format={unit === "GBP" ? "gbp" : "number"} />)}
  </>;
}

function recordTimestamp(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? timestampFormat.format(parsed) : "Unavailable";
}

export function DailyReportView({ report, tables }: { report: DailyReport | null; tables: ReportTable[] }) {
  if (!report) return <Notice title="Daily report unavailable">Check the selected date and workspace, then try again.</Notice>;
  const formattedDay = reportDateFormat.format(new Date(report.report_date + "T12:00:00Z"));
  const scope = report.scope === "personal" ? "My recorded activity" : report.scope === "platform" ? "Platform activity"
    : report.scope === "company" ? "Company activity" : "Project activity";
  return <>
    <Details caption="Report information" items={[
      { label: "Scope", value: scope },
      { label: "Report date", value: <time dateTime={report.report_date}>{formattedDay}</time> },
      { label: "Data as of", value: recordTimestamp(report.as_of) },
    ]} />
    {!tables.length && <Notice title="No recorded activity">Check another report date to see previous records.</Notice>}
    {report.sections.map(section => {
      const sectionTables = tables.filter(table => table.group === section.id);
      if (!sectionTables.length) return null;
      const summary = sectionTables.find(table => table.kind === "metrics");
      return <Card key={section.id} title={section.title}>
        <div className="stack">
          {summary && <DailySectionSummary table={summary} section={section.id.split(":").at(-1)} />}
          {sectionTables.map(table => <DailyTable key={table.id} table={table} />)}
        </div>
      </Card>;
    })}
    {tables.filter(table => table.group === undefined).map(table => <Card key={table.id} title={table.title}>
      <div className="stack">
        {table.kind === "metrics" && <DailySectionSummary table={table} />}
        <DailyTable table={table} />
      </div>
    </Card>)}
  </>;
}
