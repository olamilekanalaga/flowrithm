import Link from "next/link";
import { Card, Field, Notice } from "@/components/ui";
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
      return <Card key={section.id} title={section.title}>
        <div className="stack">{sectionTables.map(table => <DailyTable key={table.id} table={table} />)}</div>
      </Card>;
    })}
    {tables.filter(table => table.group === undefined).map(table => <Card key={table.id} title={table.title}>
      <DailyTable table={table} />
    </Card>)}
  </>;
}
