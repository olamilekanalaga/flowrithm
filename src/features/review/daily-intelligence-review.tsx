"use client";

import { isGeneratedReviewReference } from "./review-reference";
import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { RecordsBarChart } from "@/components/records-charts";
import { Badge, Button, Card, EmptyState, Field, MetricCards } from "@/components/ui";
import { aiAvailability, useAiCommercial } from "./ai-commercial-data";
import { DailyAiSuggestions } from "./daily-ai-suggestions";
import {
  buildDailyIntelligenceReport, dailyIntelligenceDate, dailyIntelligenceDates, dailyIntelligenceProjects,
  useDailyIntelligenceSources, type DailyIntelligenceReport as Report,
} from "./daily-intelligence-data";
import {
  dailyReviewSelectionKey, forgetDailyInterpretations, rememberDailyInterpretation, saveDailyReportPreferences,
  saveDailyReportSelection, useDailyIntelligenceReviewState, useDailyReportPreferences,
  type DailyReportPreferences, type DailyReviewMode,
} from "./daily-intelligence-review-state";
import { reviewHref, reviewRoles, type ReviewRole } from "./review-navigation";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import styles from "./daily-intelligence-review.module.css";

type Metric = Report["metrics"][number];
type Evidence = Report["records"][number];
type Access = ReturnType<typeof aiAvailability>;

const numerals = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const currency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const calendar = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function dateLabel(date: string) {
  const value = new Date(date + "T00:00:00Z");
  return Number.isFinite(value.valueOf()) ? calendar.format(value) : date;
}

function displayMetric(metric: Metric) {
  if (metric.value === null || !Number.isFinite(metric.value)) return "Unavailable";
  switch (metric.unit) {
    case "currency-minor":
    case "credits-minor": return currency.format(metric.value / 100);
    case "percent": return numerals.format(metric.value) + "%";
    case "minutes": return numerals.format(metric.value) + " min";
    case "quantity": return [numerals.format(metric.value), metric.quantityUnit].filter(Boolean).join(" ");
    default: return numerals.format(metric.value);
  }
}

const reportComparisons = {
  gate: { title: "Vehicle movements", metrics: ["arrivals", "departures"] },
  site: { title: "Routing coverage", metrics: ["expected-activities", "missing-routing", "partial-routing"] },
  procurement: { title: "Matched order quantities", metrics: ["ordered-quantity", "approved-quantity", "outstanding-quantity"] },
  finance: { title: "Order, receipt and invoice values", metrics: ["ordered-value", "received-value", "invoiced-value"], subtitle: "Excluding VAT" },
  company: { title: "Project invoice coverage", metrics: ["company-project-count", "projects-with-invoices"] },
  owner: { title: "Provider exceptions", metrics: ["owner-provider-errors", "owner-rate-limits"] },
} satisfies Record<ReviewRole, { title: string; metrics: string[]; subtitle?: string }>;

function ReportMetrics({ metrics, role }: { metrics: Metric[]; role: ReviewRole }) {
  if (!metrics.length) return null;
  const comparison = reportComparisons[role];
  const comparable = comparison.metrics.flatMap(id => {
    const metric = metrics.find(item => item.id === id);
    return metric && metric.value !== null && Number.isFinite(metric.value) ? [{ ...metric, value: metric.value }] : [];
  });
  const first = comparable[0];
  const canCompare = comparable.length >= 2 && comparable.every(metric => metric.unit === first.unit && metric.quantityUnit === first.quantityUnit);
  const inPounds = first?.unit === "currency-minor";
  const chartTitle = first?.quantityUnit ? `${comparison.title} (${first.quantityUnit})` : comparison.title;

  return <>
    <MetricCards label="Key figures" items={metrics.slice(0, 4).map(metric => ({
      label: metric.label, value: displayMetric(metric), detail: metric.detail,
    }))} />
    {canCompare && <RecordsBarChart title={chartTitle} subtitle={"subtitle" in comparison ? comparison.subtitle : undefined}
      format={inPounds ? "gbp" : "number"} data={comparable.map(({ label, value }) => ({ label, value: inPounds ? value / 100 : value }))} />}
    <Card title="Report metrics">
      <ReviewMatrix label="Report metrics" columns={["Metric", "Value", "Basis"]}
        rows={metrics.map(metric => [metric.label, displayMetric(metric), metric.detail ?? "—"])} />
    </Card>
  </>;
}

function EvidenceTable({ rows, title }: { rows: Evidence[]; title: string }) {
  const hasReferences = rows.some(record => !isGeneratedReviewReference(record.reference));
  return <ReviewMatrix label={title} columns={hasReferences ? ["Record", "Date", "Reference"] : ["Record", "Date"]} rows={rows.map(record => [
    <div key="record"><Link href={record.href}>{record.label}</Link>{record.projectName && <p className={styles.caption}>{record.projectName}</p>}</div>,
    record.date ? <time key="date" dateTime={record.date}>{dateLabel(record.date)}</time> : "—",
    ...(hasReferences ? [isGeneratedReviewReference(record.reference) ? "—" : record.reference] : []),
  ])} />;
}

function EvidenceButton({ records, context, expanded, controls, onClick }: {
  records: Evidence[]; context: string; expanded: boolean; controls: string; onClick: () => void;
}) {
  return records.length ? <Button variant="secondary" aria-label={`Evidence for ${context}, ${records.length} records`}
    aria-expanded={expanded} aria-controls={controls} onClick={onClick}>Evidence · {records.length}</Button> : "—";
}

function OperationalFindings({ findings }: { findings: Report["findings"] }) {
  const [selection, setSelection] = useState<string>();
  const panel = useId();
  const current = findings.find(finding => finding.id === selection);
  return <Card title="Diagnostic findings">
    <div className="stack">
      <ReviewMatrix label="Diagnostic findings" columns={["Finding", "Count", "Observation", "Evidence"]} empty="No findings in this summary"
        rows={findings.map(finding => [
          finding.title,
          finding.value === undefined ? "—" : <Badge key="count" tone={finding.tone}>{numerals.format(finding.value)}</Badge>,
          <div key="observation">{finding.detail}{finding.limitation && <p className={styles.caption}>{finding.limitation}</p>}</div>,
          <EvidenceButton key="evidence" records={finding.evidence} context={finding.title} expanded={finding.id === selection}
            controls={panel} onClick={() => setSelection(selection === finding.id ? undefined : finding.id)} />,
        ])} />
      <div id={panel} className={styles.evidencePanel} hidden={!current}>{current && <EvidenceTable rows={current.evidence} title={"Evidence for " + current.title} />}</div>
    </div>
  </Card>;
}

function OutstandingActions({ actions }: { actions: Report["actions"] }) {
  const [selection, setSelection] = useState<string>();
  const panel = useId();
  const current = actions.find(action => action.id === selection);
  return <Card title="Outstanding actions">
    <div className="stack">
      <ReviewMatrix label="Outstanding actions" columns={["Action", "Count", "Evidence", "Review"]} empty="No outstanding actions in this summary"
        rows={actions.map(action => [
          action.label, numerals.format(action.count),
          <EvidenceButton key="evidence" records={action.evidence} context={action.label} expanded={action.id === selection}
            controls={panel} onClick={() => setSelection(selection === action.id ? undefined : action.id)} />,
          <Link key="review" href={action.href} className="button button-secondary" aria-label={"Review " + action.label}>Review records</Link>,
        ])} />
      <div id={panel} className={styles.evidencePanel} hidden={!current}>{current && <EvidenceTable rows={current.evidence} title={"Evidence for " + current.label} />}</div>
    </div>
  </Card>;
}

function SupportingRecords({ records, personal }: { records: Evidence[]; personal: boolean }) {
  const [limit, setLimit] = useState(8);
  const title = personal ? "My recorded actions" : "Supporting records";
  if (!records.length) return null;
  return <Card title={title}>
    <div className="stack">
      <EvidenceTable rows={records.slice(0, limit)} title={title} />
      {records.length > limit && <div className={styles.actions}>
        <Button variant="secondary" onClick={() => setLimit(previous => previous + 8)}>Show more records</Button>
        <span className={styles.caption}>{limit} of {records.length}</span>
      </div>}
    </div>
  </Card>;
}

const accessStatus: Record<Exclude<Access["reason"], "available">, string> = {
  "project-disabled": "The selected project uses Core reporting.",
  "employee-disabled": "AI interpretation is unavailable for this review role.",
  "company-disabled": "The company uses Core reporting.",
  "allowance-exhausted": "The AI allowance is exhausted.",
  "provider-unavailable": "AI is temporarily unavailable.",
  "scope-denied": "AI interpretation is unavailable for this report scope.",
};

function Interpretation({ report, access, role, context }: { report: Report; access: Access; role: ReviewRole; context: string }) {
  const state = useDailyIntelligenceReviewState();
  const reportKey = context + ":" + report.key;
  const scope = role + ":" + (report.projectId ?? "default");
  const authorised = access.available || access.reason === "provider-unavailable" || access.reason === "allowance-exhausted";
  const cached = authorised && state.interpretations[reportKey]?.version === report.version;

  useEffect(() => {
    if (!authorised) forgetDailyInterpretations(scope);
  }, [authorised, scope]);

  return <Card title="AI interpretation" action={<Badge>{access.available || cached ? "Optional AI" : "Core report"}</Badge>}>
    {cached ? <div className="stack">
      <p className={styles.caption} role="status">Saved for this report version · Simulated</p>
      <ReviewMatrix label="AI interpretation" columns={["Observation"]} rows={report.interpretation.map(line => [line])} />
    </div> : !access.available ? <div className="stack">
      <p className={styles.caption}>{accessStatus[access.reason as Exclude<Access["reason"], "available">]}</p>
      <div className={styles.actions}><Link href={reviewHref(role, "ai-usage")} className="button button-secondary">AI access and usage</Link></div>
    </div> : report.interpretation.length === 0 ? <EmptyState title="No interpretation available for these records" />
      : <div className="stack">
        <p className={styles.caption}>Simulated interpretation uses the records in this report.</p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => rememberDailyInterpretation(reportKey, scope, report.version)}>Generate interpretation</Button>
        </div>
      </div>}
  </Card>;
}

const cadenceLabels: Record<DailyReportPreferences["reportCadence"], string> = {
  daily: "Daily", weekly: "Weekly", monthly: "Monthly", off: "Off",
};

function Preferences({ role, personal }: { role: ReviewRole; personal: boolean }) {
  const preferences = useDailyReportPreferences(role);
  const [saved, setSaved] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const accepted = saveDailyReportPreferences(role, {
      reportCadence: String(form.get("cadence")) as DailyReportPreferences["reportCadence"],
      personalSummaryTime: role === "owner" ? preferences.personalSummaryTime : String(form.get("summary-time") ?? ""),
      actionReminders: form.get("actions") === "on",
    });
    setSaved(accepted);
  }

  return <Card title={personal ? "Personal summary settings" : "Report and notification settings"}>
    <form className="stack" onSubmit={submit} onChange={() => setSaved(false)}
      key={role + ":" + preferences.reportCadence + ":" + preferences.personalSummaryTime + ":" + preferences.actionReminders}>
      <div className={styles.filters}>
        <Field label="Report delivery cadence">
          <select name="cadence" defaultValue={preferences.reportCadence}>
            {Object.entries(cadenceLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
        {role !== "owner" && <Field label="Personal summary time (UK)">
          <input name="summary-time" type="time" defaultValue={preferences.personalSummaryTime} />
        </Field>}
      </div>
      <div className={styles.separate}>
        <label className={styles.check}><input type="checkbox" name="actions" defaultChecked={preferences.actionReminders} /> In-app action reminders</label>
      </div>
      <div className={styles.actions}>
        <Button type="submit">Save preferences</Button>
        {saved && <span role="status" className={styles.caption}>Preferences saved for this review.</span>}
      </div>
    </form>
  </Card>;
}

export function DailyIntelligenceReview({ role, mode }: { role: ReviewRole; mode: DailyReviewMode }) {
  const sources = useDailyIntelligenceSources();
  const state = useDailyIntelligenceReviewState();
  const commercial = useAiCommercial();
  const [showSettings, setShowSettings] = useState(false);
  const personal = mode === "my-activity";
  const selection = state.selections[dailyReviewSelectionKey(role, mode)];
  const date = selection?.date ?? dailyIntelligenceDate;
  const roleProjects = dailyIntelligenceProjects(sources, role);
  const options = role === "company" && !roleProjects.some(project => project.id === "all")
    ? [{ id: "all", label: "All authorised projects" }, ...roleProjects] : roleProjects;
  const projectId = role === "owner" ? undefined
    : options.find(project => project.id === selection?.projectId)?.id ?? options[0]?.id;
  const scope = personal ? "personal" : "role";
  const report = buildDailyIntelligenceReport(sources, { role, date, scope, projectId });
  const aiScope = role === "owner" ? undefined : report.projectId === "all" ? "company" : report.projectId;
  const access = aiAvailability(commercial, role, aiScope);
  const past = dailyIntelligenceDates.find(day => day < date);
  const newer = dailyIntelligenceDates.filter(day => day > date).at(-1);

  function changeDate(day: string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day <= dailyIntelligenceDate) {
      saveDailyReportSelection(role, mode, { date: day });
    }
  }

  if (personal && role === "owner") return <Card title="Personal activity">
    <EmptyState title="This workspace reports platform activity"
      action={<Link href={reviewHref(role, "daily-intelligence")} className="button button-secondary">Open Daily Intelligence</Link>} />
  </Card>;

  return <div className={styles.workspace}>
    <Card title="Report filters" action={<div className={styles.actions + " " + styles.filterActions}>
      <Button variant="secondary" aria-expanded={showSettings} aria-controls="daily-report-settings" onClick={() => setShowSettings(current => !current)}>
        {showSettings ? "Hide settings" : "Report settings"}
      </Button>
      <Link href={reviewHref(role, "notifications")} className="button button-secondary">Notifications</Link>
    </div>}>
      <div className="stack">
        <div className={styles.filters}>
          <Field label="Report date">
            <input type="date" max={dailyIntelligenceDate} value={date} onChange={event => changeDate(event.currentTarget.value)} />
          </Field>
          {role !== "owner" && options.length > 1 && <Field label="Project scope">
            <select value={projectId} onChange={event => saveDailyReportSelection(role, mode, { projectId: event.currentTarget.value })}>
              {options.map(project => <option key={project.id} value={project.id}>{project.label}</option>)}
            </select>
          </Field>}
          <div className={styles.actions} aria-label="Report date navigation">
            <Button variant="secondary" disabled={!past} onClick={() => past && changeDate(past)}>Older</Button>
            <Button variant="secondary" disabled={!newer} onClick={() => newer && changeDate(newer)}>Newer</Button>
          </div>
        </div>
        <ReviewFactTable label="Report scope" rows={[
          { label: personal ? "Person" : "Role", value: personal ? reviewRoles[role].actor : reviewRoles[role].label },
          ...(report.projectName ? [{ label: "Project", value: report.projectName }] : []),
          { label: "Report date", value: <time dateTime={date}>{dateLabel(date)}</time> },
          ...(personal ? [{ label: "Scope", value: "Personal activity" }] : []),
          ...(date !== dailyIntelligenceDate ? [{ label: "Version", value: "Historical report" }] : []),
        ]} />
      </div>
    </Card>
    <div id="daily-report-settings" hidden={!showSettings}>{showSettings && <Preferences role={role} personal={personal} />}</div>
    {report.hasData ? <>
      <ReportMetrics metrics={report.metrics} role={role} />
      <OperationalFindings key={report.key + ":" + report.version + ":findings"} findings={report.findings} />
      <OutstandingActions key={report.key + ":" + report.version + ":actions"} actions={report.actions} />
      <SupportingRecords key={report.key + ":" + report.version} records={report.records} personal={personal} />
      <DailyAiSuggestions role={role} date={report.date} projectId={report.projectId} scope={report.scope} suggestions={report.suggestions} />
      <Interpretation report={report} access={access} role={role} context={mode} />
    </> : <Card title="Report unavailable">
      <EmptyState title="No recorded activity for this date"
        description={personal ? "Choose another date to review your recorded actions."
          : role === "owner" ? "Choose another date to review platform records." : "Choose another date or project to review its records."}
        action={date !== dailyIntelligenceDate
          ? <Button variant="secondary" onClick={() => changeDate(dailyIntelligenceDate)}>Latest report</Button>
          : undefined} />
    </Card>}
  </div>;
}
