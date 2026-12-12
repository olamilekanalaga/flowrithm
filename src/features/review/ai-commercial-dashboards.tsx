"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card, Field, Notice } from "@/components/ui";
import {
  addSimulatedAllowance, aiAlertLabels, aiAvailability, aiProviderLabels, aiRevenue, aiReviewEmployees, aiReviewProjects, companyAllowance,
  creditGrants, defaultAiProject, demoCompanyName, demoProjectName, filteredEvents, formatReviewDate, infrastructureSummary, nextExpectedCreditGrant,
  reviewCompanyId, saveSharedAllowance, setProviderSimulation, sumAiUsage, updateEntitlement, usageDates, useAiCommercial,
  type AiAlert, type AiCommercialState, type AiEvent, type AiProviderStatus, type EmployeeAiRole, type UsageDates, type UsageRange,
} from "./ai-commercial-data";
import { ReviewMatrix } from "./review-tables";
import styles from "./ai-commercial.module.css";

const number = new Intl.NumberFormat("en-GB");
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const amount = (minor: number) => money.format(minor / 100);
const economicCost = (micros: number) => money.format(micros / 1_000_000);
const qty = (value: number) => number.format(value);
const emptyMark = "—";
const availabilityCopy: Record<ReturnType<typeof aiAvailability>["reason"], string> = {
  available: "Ask Flowgrithm is available",
  "project-disabled": "Core is active for this project",
  "employee-disabled": "Your company has paused your AI access",
  "company-disabled": "The company AI entitlement is off",
  "allowance-exhausted": "The applicable allowance has been used",
  "provider-unavailable": "Ask Flowgrithm is temporarily unavailable",
  "scope-denied": "AI is unavailable for this workspace",
};

function UsageMetrics({ title, items }: {
  title: string; items: { label: string; value: ReactNode; detail?: string }[];
}) {
  const withBasis = items.some(item => Boolean(item.detail));
  return <Card title={title}>
    <ReviewMatrix label={title} columns={withBasis ? ["Metric", "Value", "Scope"] : ["Metric", "Value"]}
      rows={items.map(item => withBasis ? [item.label, item.value, item.detail ?? emptyMark] : [item.label, item.value])} />
  </Card>;
}

function RangeFields({ range, dates, onRange, onDates }: {
  range: UsageRange; dates: UsageDates; onRange: (range: UsageRange) => void; onDates: (date: UsageDates) => void;
}) {
  return <>
    <Field label="Date range"><select aria-label="Date range" value={range} onChange={event => onRange(event.target.value as UsageRange)}>
      <option value="day">Today</option><option value="week">Last 7 days</option><option value="month">This month</option><option value="custom">Custom range</option>
    </select></Field>
    {range === "custom" && <>
      <Field label="From"><input type="date" value={dates.start} max={dates.end} onChange={event => onDates({ ...dates, start: event.target.value || dates.start })} /></Field>
      <Field label="To"><input type="date" value={dates.end} min={dates.start} onChange={event => onDates({ ...dates, end: event.target.value || dates.end })} /></Field>
    </>}
  </>;
}

function filterDates(range: UsageRange, custom: UsageDates) {
  return range === "custom" ? custom : usageDates(range);
}

function breakdown(events: AiEvent[], getKey: (event: AiEvent) => string) {
  return [...Map.groupBy(events, getKey)].map(([key, group]) => ({ key, ...sumAiUsage(group) }))
    .sort((a, b) => b.messages - a.messages || a.key.localeCompare(b.key));
}

function UsageTrend({ events }: { events: AiEvent[] }) {
  const days = breakdown(events, event => event.date).sort((a, b) => a.key.localeCompare(b.key));
  return <Card title="Daily message trend">
    <ReviewMatrix label="Daily message trend" columns={["Date", "Messages"]} empty="No usage in this selection"
      rows={days.map(row => [<time key="date" dateTime={row.key}>{formatReviewDate(row.key)}</time>, qty(row.messages)])} />
  </Card>;
}

export function EmployeeAiUsage({ role, projectId = defaultAiProject }: { role: EmployeeAiRole; projectId?: string }) {
  const state = useAiCommercial();
  const employee = aiReviewEmployees[role];
  const fallback = employee.projects.includes(projectId) ? projectId : defaultAiProject;
  const [scope, setScope] = useState(fallback);
  const scoped = { company: reviewCompanyId, user: role, scope: scope || undefined };
  const current = aiAvailability(state, role, scope || fallback);
  const today = sumAiUsage(filteredEvents(state, usageDates("day"), scoped));
  const week = sumAiUsage(filteredEvents(state, usageDates("week"), scoped));
  const monthlyEvents = filteredEvents(state, usageDates("month"), scoped);
  const month = sumAiUsage(monthlyEvents);
  return <div className="stack">
    <Card title={employee.name}>
      <div className={styles.filterGrid}>
        <Field label="Project"><select aria-label="Project" value={scope} onChange={event => setScope(event.target.value)}>
          <option value="">All assigned projects</option>
          {employee.projects.map(id => <option value={id} key={id}>{demoProjectName(id)}</option>)}
        </select></Field>
      </div>
    </Card>
    {!current.available && <Notice title={availabilityCopy[current.reason]} tone="warning">
      <Link href={`/review?role=${role}&view=work`}>Open manual workspace</Link>
    </Notice>}
    {current.warning && <Notice title="Applicable allowance is running low" tone="warning" />}
    <UsageMetrics title="Employee usage summary" items={[
      { label: "Messages today", value: qty(today.messages) },
      { label: "Messages this week", value: qty(week.messages), detail: "Last 7 days" },
      { label: "Messages this month", value: qty(month.messages) },
      { label: "Successful actions", value: qty(month.actions), detail: "This month" },
      { label: "Questions answered", value: qty(month.questions), detail: "This month" },
      { label: "Applicable allowance remaining", value: current.remaining === null ? emptyMark : qty(current.remaining), detail: demoProjectName(scope || fallback) },
    ]} />
    <UsageTrend events={monthlyEvents} />
  </div>;
}

type EntitlementEntry = {
  kind: "company" | "project" | "employee";
  id: string;
  name: string;
  department?: string;
  projects?: string[];
  value: { enabled: boolean; allowance: number | null };
};

function EntitlementForm({ entry }: { entry: EntitlementEntry }) {
  const [saved, setSaved] = useState(false);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const limit = String(form.get("limit") ?? "").trim();
    updateEntitlement({ kind: entry.kind, id: entry.id, enabled: form.has("enabled"), allowance: limit === "" ? null : Number(limit) });
    setSaved(true);
  }
  return <form className="stack" onSubmit={save} onChange={() => setSaved(false)}>
    <h3>{entry.name}</h3>
    <label className={styles.checkbox}><input type="checkbox" name="enabled" defaultChecked={entry.value.enabled} /> Enable AI access</label>
    <Field label="Cycle message limit (optional)"><input type="number" name="limit" min="0" max="10000000" step="1" defaultValue={entry.value.allowance ?? ""} /></Field>
    <div className="actions"><Button variant="secondary" type="submit">Save access settings</Button>
      {saved && <span role="status">Saved for this review</span>}
    </div>
  </form>;
}

function Entitlements({ title, entries, employees = false }: { title: string; entries: EntitlementEntry[]; employees?: boolean }) {
  const [selection, setSelection] = useState<string>();
  const editorId = useId();
  const editor = useRef<HTMLDivElement>(null);
  const current = entries.find(entry => entry.id === selection);

  useEffect(() => {
    if (selection) editor.current?.focus();
  }, [selection]);

  return <Card title={title}>
    <div className="stack">
      <ReviewMatrix label={title}
        columns={[...(employees ? ["Employee", "Department", "Assigned projects"] : ["Workspace"]), "AI access", "Cycle message limit", "Settings"]}
        rows={entries.map(entry => [
          entry.name,
          ...(employees ? [entry.department, entry.projects?.map(demoProjectName).join(" · ")] : []),
          entry.value.enabled ? "AI enabled" : entry.kind === "project" ? "Core only" : "AI off",
          entry.value.allowance === null ? "Shared allowance" : qty(entry.value.allowance),
          <Button key="edit" variant="secondary" aria-label={"Edit access for " + entry.name}
            aria-expanded={entry.id === selection} aria-controls={editorId}
            onClick={() => setSelection(entry.id === selection ? undefined : entry.id)}>Edit access</Button>,
        ])} />
      <div className={styles.entitlementEditor} id={editorId} ref={editor} tabIndex={-1} hidden={!current}>
        {current && <EntitlementForm key={current.id} entry={current} />}
      </div>
    </div>
  </Card>;
}

function CompanyAllowanceControls({ state }: { state: AiCommercialState }) {
  const [saved, setSaved] = useState("");
  function save(event: FormEvent<HTMLFormElement>, purchase: boolean) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const units = Number(form.get("units"));
    if (purchase) {
      addSimulatedAllowance(units);
      event.currentTarget.reset();
      setSaved("Simulated allowance added");
    } else {
      saveSharedAllowance(units, Number(form.get("warning")));
      setSaved("Shared allowance saved");
    }
  }
  return <div className="stack">
    <div className={styles.formPair}>
      <form className="stack" onSubmit={event => save(event, false)}>
        <Field label="Shared company cycle allowance"><input type="number" name="units" min="0" max="10000000" step="1" required defaultValue={state.sharedAllowance} /></Field>
        <Field label="Warn at remaining allowance (%)"><input type="number" name="warning" min="0" max="100" step="1" required defaultValue={state.warningPercent} /></Field>
        <div className="actions"><Button type="submit" variant="secondary">Save shared allowance</Button></div>
      </form>
      <form className="stack" onSubmit={event => save(event, true)}>
        <Field label="Additional messages"><input type="number" name="units" min="1" max="10000000" step="1" required /></Field>
        <div className="actions"><Button type="submit" variant="secondary">Simulate extra allowance</Button></div>
      </form>
    </div>
    {saved && <p role="status">{saved}</p>}
    <ReviewMatrix label="Additional allowance records" columns={["Date", "Added messages", "Charge"]} rows={
      state.additionalPurchases.map(row => [formatReviewDate(row.date), qty(row.units), row.chargeMinor === null ? "Simulation only" : amount(row.chargeMinor)])
    } />
  </div>;
}

export function CompanyAiUsage() {
  const state = useAiCommercial();
  const [range, setRange] = useState<UsageRange>("month");
  const [custom, setCustom] = useState(usageDates("month"));
  const [project, setProject] = useState("");
  const dates = filterDates(range, custom);
  const events = filteredEvents(state, dates, { company: reviewCompanyId, scope: project || undefined });
  const total = sumAiUsage(events);
  const activeEmployees = new Set(events.filter(event => event.messages > 0 && event.user !== "company").map(event => event.user)).size;
  const access = Object.entries(state.employees).filter(([role, rule]) => rule.enabled
    && aiReviewEmployees[role as EmployeeAiRole].projects.some(id => state.projects[id]?.enabled)).length;
  const enabledProjects = Object.values(state.projects).filter(setting => setting.enabled).length;
  const cycleUsed = sumAiUsage(filteredEvents(state, usageDates("month"), { company: reviewCompanyId })).messages;
  const balance = Math.max(0, companyAllowance(state) - cycleUsed);
  const revenue = aiRevenue(dates, reviewCompanyId);
  const warning = balance * 100 <= companyAllowance(state) * state.warningPercent;
  const breakdowns = [
    { title: "Usage by workspace", field: "Workspace", by: (event: AiEvent) => demoProjectName(event.scope) },
    { title: "Usage by department", field: "Department", by: (event: AiEvent) => event.department },
    { title: "Usage by employee", field: "Employee", by: (event: AiEvent) =>
      event.user === "company" ? "Robin Morgan" : aiReviewEmployees[event.user as EmployeeAiRole]?.name ?? event.user },
  ];
  return <div className="stack">
    <Card title="Company usage filters" action={<Link href="/review?role=company&view=plans">Plans and billing</Link>}>
      <div className={styles.filterGrid}>
        <RangeFields range={range} dates={custom} onRange={setRange} onDates={setCustom} />
        <Field label="Workspace"><select aria-label="Workspace" value={project} onChange={event => setProject(event.target.value)}>
          <option value="">All company workspaces</option><option value="company">Company administration</option>
          {aiReviewProjects.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
      </div>
    </Card>
    {warning && <Notice title={balance ? "The shared company allowance is running low" : "The shared company allowance has been used"} tone="warning" />}
    <UsageMetrics title="Company usage summary" items={[
      { label: "AI-enabled projects", value: qty(enabledProjects) },
      { label: "Employees with AI access", value: qty(access) },
      { label: "Active AI employees", value: qty(activeEmployees), detail: "Selected range" },
      { label: "Messages", value: qty(total.messages), detail: "Selected range" },
      { label: "Successful actions", value: qty(total.actions), detail: "Selected range" },
      { label: "Shared cycle allowance remaining", value: qty(balance) },
    ]} />
    <Entitlements title="AI entitlements" entries={[
      { kind: "company", id: "company", name: "Company administration", value: state.company },
      ...aiReviewProjects.map(project => ({
        kind: "project" as const, id: project.id, name: project.name, value: state.projects[project.id],
      })),
    ]} />
    <Entitlements title="Employee access" employees entries={Object.entries(aiReviewEmployees).map(([id, employee]) => ({
      kind: "employee", id, name: employee.name, department: employee.department, projects: employee.projects,
      value: state.employees[id as EmployeeAiRole],
    }))} />
    <Card title="Company allowance and additional purchases" subtitle="Illustrative cycle · 1–31 December 2026">
      <CompanyAllowanceControls state={state} />
    </Card>
    <Card title="Subscription and usage charges" subtitle="Fictional accounting records · company totals">
      <ReviewMatrix label="Charges in selected dates" columns={["Charge", "Total"]} rows={[
        ["AI subscription charges", amount(revenue.subscriptionMinor)], ["Additional allowance charges", amount(revenue.allowanceMinor)],
      ]} />
    </Card>
    <UsageTrend events={events} />
    {breakdowns.map(view => <Card title={view.title} key={view.title}>
      <ReviewMatrix label={view.title} columns={[view.field, "Messages", "Successful actions", "Questions answered"]} rows={
        breakdown(events, view.by).map(row => [row.key, qty(row.messages), qty(row.actions), qty(row.questions)])
      } />
    </Card>)}
  </div>;
}

export function PlatformAiUsage() {
  const state = useAiCommercial();
  const [range, setRange] = useState<UsageRange>("month");
  const [custom, setCustom] = useState(usageDates("month"));
  const [company, setCompany] = useState("");
  const dates = filterDates(range, custom);
  const allEvents = filteredEvents(state, dates, { company: company || undefined });
  const totals = sumAiUsage(allEvents);
  const employeeEvents = allEvents.filter(event => event.company !== "platform");
  const employeeTotals = sumAiUsage(employeeEvents);
  const operational = sumAiUsage(employeeEvents.filter(event => event.scope !== "company"));
  const enabledLocalCount = Object.values(state.projects).filter(rule => rule.enabled).length;
  const active = new Set(employeeEvents.filter(event => event.messages > 0).map(event => `${event.company}:${event.user}`)).size;
  const selectedCompanies = company ? [company] : ["alderbank", "westmere"];
  const enabledCompanies = selectedCompanies.filter(id => id === "westmere" || enabledLocalCount > 0 || state.company.enabled).length;
  const enabledProjects = selectedCompanies.reduce((sum, id) => sum + (id === "westmere" ? 1 : enabledLocalCount), 0);
  const revenue = aiRevenue(dates, company || undefined);
  const totalRevenue = revenue.subscriptionMinor + revenue.allowanceMinor;
  const contribution = (totalRevenue * 10_000) - totals.estimated;
  const margin = totalRevenue ? new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 }).format(contribution / (totalRevenue * 10_000)) : emptyMark;
  const breakdowns = [
    { title: "Consumption by company", label: "Company", by: (event: AiEvent) => demoCompanyName(event.company) },
    { title: "Consumption by project", label: "Project or workspace", by: (event: AiEvent) => demoProjectName(event.scope) },
    { title: "Consumption by department", label: "Department", by: (event: AiEvent) => event.department },
  ];
  return <div className="stack">
    <Card title="AI usage filters" subtitle="Fictional usage and accounting data" action={<Link href="/review?role=owner&view=ai-infrastructure">AI Infrastructure</Link>}>
      <div className={styles.filterGrid}>
        <RangeFields range={range} dates={custom} onRange={setRange} onDates={setCustom} />
        <Field label="Company"><select aria-label="Company" value={company} onChange={event => setCompany(event.target.value)}>
          <option value="">All companies and platform</option>
          <option value="alderbank">Alderbank Civils Ltd</option><option value="westmere">Westmere Infrastructure</option>
        </select></Field>
      </div>
    </Card>
    <UsageMetrics title="Platform usage summary" items={[
      { label: "AI-enabled companies", value: qty(enabledCompanies) }, { label: "AI-enabled projects", value: qty(enabledProjects) },
      { label: "Active AI users", value: qty(active) }, { label: "Employee messages", value: qty(employeeTotals.messages) },
      { label: "Provider API requests", value: qty(totals.requests) }, { label: "Completed operational actions", value: qty(operational.actions) },
      { label: "Input tokens", value: qty(totals.inputTokens) }, { label: "Output tokens", value: qty(totals.outputTokens) },
      { label: "Reasoning tokens reported", value: qty(totals.reasoningTokens) }, { label: "Images processed", value: qty(totals.images) },
    ]} />
    <Card title="AI revenue and costs" subtitle="Contribution is revenue less estimated API consumption">
      <ReviewMatrix label="Revenue and cost breakdown" columns={["Metric", "Amount"]} rows={[
        ["Estimated API consumption", economicCost(totals.estimated)],
        ["Reconciled API costs", totals.reconciledRequests ? economicCost(totals.reconciled) + " · " + qty(totals.reconciledRequests) + " requests" : "Unavailable for this range"],
        ["AI subscription revenue", amount(revenue.subscriptionMinor)], ["Additional usage revenue", amount(revenue.allowanceMinor)],
        ["API cost per completed operational action", operational.actions ? economicCost(operational.estimated / operational.actions) : emptyMark],
        ["Contribution after estimated API costs", economicCost(contribution)], ["AI contribution margin", margin],
        ["Other infrastructure costs", "Unavailable in the review ledger"], ["Support costs", "Unavailable in the review ledger"],
      ]} />
    </Card>
    <Card title="Model usage">
      <ReviewMatrix label="Model usage" columns={["Model", "API requests", "Input tokens", "Output tokens", "Reasoning tokens", "Images", "Estimated cost"]} rows={
        breakdown(allEvents.filter(event => event.providerRequests > 0), event => event.model).map(row =>
          [row.key, qty(row.requests), qty(row.inputTokens), qty(row.outputTokens), qty(row.reasoningTokens), qty(row.images), economicCost(row.estimated)])
      } />
    </Card>
    {breakdowns.map(view => <Card key={view.title} title={view.title}>
      <ReviewMatrix label={view.title} columns={[view.label, "Messages", "API requests", "Estimated cost", "Reconciled cost"]} rows={
        breakdown(allEvents, view.by).map(row => [row.key, qty(row.messages), qty(row.requests), economicCost(row.estimated),
          row.reconciledRequests ? economicCost(row.reconciled) : emptyMark])
      } />
    </Card>)}
  </div>;
}

export function AiInfrastructure() {
  const state = useAiCommercial();
  const provider = state.provider;
  const result = infrastructureSummary(state);
  const status = provider.status === "operational" && result.estimatedMinor === 0 ? "credits-depleted" : provider.status;
  const [saved, setSaved] = useState<{ section: "provider" | "recharge" | "balance"; message: string } | null>(null);
  function simulate() {
    setProviderSimulation({ status: "credits-depleted", extraSpendMinor: Math.max(0, result.totalCreditsMinor - result.monthlyMinor + provider.extraSpendMinor) });
    setSaved({ section: "provider", message: "Credit exhaustion simulated" });
  }
  function resetScenario() {
    setProviderSimulation({ status: "operational", extraSpendMinor: 0, additionalErrors: 0, additionalRateLimits: 0, billingIncident: "none" });
    setSaved({ section: "provider", message: "Provider simulation reset" });
  }
  function save(event: FormEvent<HTMLFormElement>, section: "provider" | "recharge" | "balance") {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const asMinor = (name: string) => Math.round(Number(form.get(name)) * 100);
    if (section === "provider") {
      const status = String(form.get("status")) as AiProviderStatus;
      setProviderSimulation({
        status, extraSpendMinor: asMinor("spend"), additionalErrors: Number(form.get("errors")),
        additionalRateLimits: Number(form.get("rate")), billingIncident: String(form.get("billing")) as typeof provider.billingIncident,
      });
      setSaved({ section, message: "Provider simulation updated" });
    } else if (section === "recharge") {
      setProviderSimulation({ recharge: { thresholdMinor: asMinor("threshold"), amountMinor: asMinor("amount"), monthlyLimitMinor: asMinor("limit") } });
      setSaved({ section, message: "Recharge draft saved in review" });
    } else {
      const entry = String(form.get("balance") ?? "");
      setProviderSimulation({ statementBalanceMinor: entry ? asMinor("balance") : null });
      setSaved({ section, message: "Fictional statement record updated" });
    }
  }
  return <div className="stack">
    <Card title="Provider account" subtitle="December 2026 billing cycle · fictional ledger">
      <ReviewMatrix label="Provider credit and forecast" columns={["Metric", "Value"]} rows={[
        ["Service status", <Badge key="status" tone={status === "operational" ? "positive" : "warning"}>{aiProviderLabels[status]}</Badge>],
        ["Estimated remaining credits", amount(result.estimatedMinor)],
        ["Actual provider balance", "Unavailable"],
        ["Manual statement balance", provider.statementBalanceMinor === null ? "No statement entered" : amount(provider.statementBalanceMinor)],
        ...(provider.statementBalanceMinor === null ? [] : [["Statement variance", amount(provider.statementBalanceMinor - result.estimatedMinor)]]),
        ["Estimated exhaustion", result.exhaustion ? formatReviewDate(result.exhaustion) : emptyMark],
        ["Next expected promotional grant", formatReviewDate(nextExpectedCreditGrant)],
      ]} />
    </Card>
    <UsageMetrics title="Provider consumption summary" items={[
      { label: "Consumption today", value: amount(result.todayMinor) }, { label: "Consumption this month", value: amount(result.monthlyMinor) },
      { label: "Average daily cost", value: amount(result.averageDailyMinor), detail: "Last 7 days" },
      { label: "Credits consumed", value: result.percent + "%" },
      { label: "Provider errors", value: qty(result.errors) }, { label: "Rate-limit events", value: qty(result.rateLimits) },
      { label: "Automatic recharge", value: "Off" },
    ]} />
    <Card title="Credit grants and purchases">
      <ReviewMatrix label="Credit ledger" columns={["Credit", "Recorded", "Amount", "Expires"]} rows={
        creditGrants.map(row => [row.kind, formatReviewDate(row.date), amount(row.amountMinor), row.expires ? formatReviewDate(row.expires) : emptyMark])
      } />
    </Card>
    <Card title="Continuity simulation">
      <div className="stack">
        <div className="actions">
          <Button onClick={simulate}>Simulate credit exhaustion</Button><Button variant="secondary" onClick={resetScenario}>Reset simulation</Button>
        </div>
        <form key={JSON.stringify([provider.status, provider.extraSpendMinor, provider.additionalErrors, provider.additionalRateLimits, provider.billingIncident])}
          className="stack" onSubmit={event => save(event, "provider")}>
          <div className={styles.filterGrid}>
            <Field label="Service status"><select aria-label="Service status" name="status" defaultValue={provider.status}>
              {Object.entries(aiProviderLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select></Field>
            <Field label="Simulated extra consumption (£)"><input name="spend" type="number" min="0" max="100000" step=".01" required defaultValue={provider.extraSpendMinor / 100} /></Field>
            <Field label="Simulated errors"><input name="errors" type="number" min="0" max="10000" step="1" required defaultValue={provider.additionalErrors} /></Field>
            <Field label="Simulated rate-limit events"><input name="rate" type="number" min="0" max="10000" step="1" required defaultValue={provider.additionalRateLimits} /></Field>
            <Field label="Simulated billing event"><select aria-label="Simulated billing event" name="billing" defaultValue={provider.billingIncident}>
              <option value="none">None</option><option value="recharge-failed">Failed recharge</option><option value="payment-failed">Payment failed</option>
            </select></Field>
          </div>
          <div className="actions"><Button type="submit" variant="secondary">Apply simulation</Button></div>
        </form>
        {saved?.section === "provider" && <p role="status">{saved.message}</p>}
      </div>
    </Card>
    <Card title="In-app infrastructure alerts">
      <div className="stack">
        <ReviewMatrix label="Active infrastructure alerts" columns={["Alert", "Status"]} empty="No active alerts"
          rows={result.notifications.map(id => [aiAlertLabels[id], "Active"])} />
        <details className={styles.record}>
          <summary>Alert preferences</summary>
          <ReviewMatrix label="Alert preferences" columns={["Alert", "In-app enabled"]} rows={
            Object.entries(aiAlertLabels).map(([id, label]) => [
              label, <input aria-label={label} key={id} type="checkbox" checked={provider.alerts.includes(id as AiAlert)}
                onChange={event => {
                  const key = id as AiAlert;
                  setProviderSimulation({ alerts: event.target.checked ? [...provider.alerts, key] : provider.alerts.filter(alert => alert !== key) });
                }} />,
            ])
          } />
        </details>
      </div>
    </Card>
    <Card title="Recharge settings" subtitle="Draft configuration · automatic recharge is off">
      <form className="stack" onSubmit={event => save(event, "recharge")}>
        <div className={styles.filterGrid}>
          <Field label="Recharge threshold (£)"><input name="threshold" type="number" min="0" max="100000" step=".01" required defaultValue={provider.recharge.thresholdMinor / 100} /></Field>
          <Field label="Recharge amount (£)"><input name="amount" type="number" min="0" max="100000" step=".01" required defaultValue={provider.recharge.amountMinor / 100} /></Field>
          <Field label="Monthly recharge limit (£)"><input name="limit" type="number" min="0" max="100000" step=".01" required defaultValue={provider.recharge.monthlyLimitMinor / 100} /></Field>
        </div>
        <div className="actions"><Button type="submit" variant="secondary">Save recharge draft</Button>
          {saved?.section === "recharge" && <span role="status">{saved.message}</span>}</div>
      </form>
    </Card>
    <Card title="Manual credit reconciliation">
      <form className="stack" onSubmit={event => save(event, "balance")}>
        <Field label="Fictional statement balance (£)"><input name="balance" type="number" min="0" max="100000" step=".01"
          defaultValue={provider.statementBalanceMinor === null ? "" : provider.statementBalanceMinor / 100} /></Field>
        <div className="actions"><Button type="submit" variant="secondary">Save statement record</Button>
          {saved?.section === "balance" && <span role="status">{saved.message}</span>}</div>
      </form>
    </Card>
  </div>;
}
