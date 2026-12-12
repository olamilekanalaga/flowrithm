import Link from "next/link";
import { Badge, Card, Field, Notice } from "@/components/ui";
import { moneyLabel, Records } from "@/app/owner/_ui";
import type { DailyReference, DailyReport, DailyReportScope } from "./report";

const currencyUnits = new Set(Intl.supportedValuesOf("currency"));
const countFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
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

function Evidence({ references }: { references: DailyReference[] }) {
  if (!references.length) return null;
  const unique = new Map(references.map(reference => [reference.kind + ":" + reference.id, reference]));
  return <ul className="actions" aria-label="Supporting records">
    {[...unique].map(([key, reference]) => {
      const href = dailyReferencePath(reference.href);
      return <li key={key}>{href ? <Link className="button button-secondary" href={href}>{reference.label}</Link> : <span>{reference.label}</span>}</li>;
    })}
  </ul>;
}

function metricValue(metric: DailyReport["sections"][number]["metrics"][number]) {
  if (metric.value === null || !Number.isFinite(metric.value)) return "Unavailable";
  const unit = metric.unit ?? "";
  if (/^[A-Z]{3}(?:_minor| minor units)$/.test(unit)) return moneyLabel(metric.value, unit.slice(0, 3));
  if (currencyUnits.has(unit)) return moneyLabel(metric.value * 100, unit);
  if (unit === "minutes") return countFormat.format(metric.value) + " min";
  if (unit === "percent") return countFormat.format(metric.value) + "%";
  return countFormat.format(metric.value) + (unit && !["count", "records", "activities", "number"].includes(unit) ? " " + unit : "");
}

function recordTimestamp(value: string) {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? timestampFormat.format(parsed) : "Unavailable";
}

export function DailyReportView({ report }: { report: DailyReport | null }) {
  if (!report) return <Notice title="Daily report unavailable">Check the selected date and workspace, then try again.</Notice>;
  const formattedDay = reportDateFormat.format(new Date(report.report_date + "T12:00:00Z"));
  return <>
    <header className="actions" aria-label="Report information">
      <Badge>{report.scope === "personal" ? "My recorded activity" : report.scope === "platform" ? "Platform activity" : report.scope === "company" ? "Company activity" : "Project activity"}</Badge>
      <span>{formattedDay}</span>
      <span className="subtle">Data as of {recordTimestamp(report.as_of)}</span>
    </header>
    {!report.sections.length && <Notice title="No recorded activity">Check another report date to see previous records.</Notice>}
    {report.sections.map(section => <Card key={section.id} title={section.title}>
      {section.metrics.length > 0 && <Records caption={section.title}
        columns={["Metric", "Value", "Recorded source", "Calculation basis"]}
        rows={section.metrics.map(metric => ({ id: metric.key, cells: [
          metric.label, <strong key="value">{metricValue(metric)}</strong>, metric.source, metric.basis,
        ] }))} />}
      {section.findings.length > 0 && <section aria-label={section.title + " findings"} className="stack">
        {section.findings.map(finding => <div key={finding.key} className="stack">
          <Notice title={finding.title} tone={finding.level === "warning" || finding.level === "attention" ? "warning" : "neutral"}>{finding.detail}</Notice>
          <Evidence references={finding.references} />
        </div>)}
      </section>}
      <Evidence references={section.references} />
    </Card>)}
    {report.suggestions.length > 0 && <Card title="Explore this report">
      <div className="stack">{report.suggestions.map(suggestion => <div key={suggestion.key} className="stack">
        <strong>{suggestion.prompt}</strong>
        <p className="subtle">{suggestion.context}</p>
        <Evidence references={suggestion.references} />
      </div>)}</div>
    </Card>}
  </>;
}
