import type { ReportColumn, ReportSourceReference, ReportTable } from "@/lib/saas/report-tables";
import type { DailyReport, DailyReportQuery } from "./report";

const projectRoles = {
  traffic_marshal: ["gate", "schedule"],
  site_manager: ["gate", "schedule", "receiving", "equipment"],
  supervisor: ["gate", "schedule", "receiving", "equipment"],
  procurement: ["receiving", "procurement", "equipment"],
  finance: ["receiving", "procurement", "equipment", "finance"],
  commercial: ["receiving", "procurement", "equipment", "finance"],
  company_admin: ["gate", "schedule", "receiving", "procurement", "equipment", "finance"],
} satisfies Record<string, string[]>;

const roleReferenceKinds: Record<keyof typeof projectRoles, readonly string[]> = {
  traffic_marshal: ["visit", "load", "asset"],
  site_manager: ["visit", "load", "asset", "receipt", "allocation"],
  supervisor: ["visit", "load", "asset", "receipt", "allocation"],
  procurement: ["load", "asset", "order", "receipt"],
  finance: ["asset", "order", "receipt", "invoice"],
  commercial: ["asset", "order", "receipt", "invoice"],
  company_admin: ["visit", "load", "asset", "receipt", "allocation", "order", "invoice"],
};
const platformSections = ["platform_accounts", "platform_finance", "platform_ai", "platform_coverage"];
const referenceRoutes: Record<string, string[]> = {
  visit: ["gate"], load: ["gate", "orders", "site-management"], order: ["orders"],
  asset: ["equipment"], invoice: ["finance"], receipt: ["orders", "finance", "site-management"], allocation: ["allocation"],
};
const projectIdPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const minorSuffix = /^[A-Z]{3}(?:_minor| minor units)$/;
const metricColumns = [
  { key: "metric", label: "Metric", format: "text" },
  { key: "value", label: "Value", format: "number" },
  { key: "unit", label: "Unit", format: "text" },
  { key: "source", label: "Recorded source", format: "text" },
  { key: "basis", label: "Calculation basis", format: "text" },
] satisfies ReportColumn[];
const findingColumns = [
  { key: "finding", label: "Finding", format: "text" },
  { key: "detail", label: "Detail", format: "text" },
  { key: "level", label: "Status", format: "text" },
  { key: "count", label: "Records", format: "number" },
] satisfies ReportColumn[];
const referenceColumns = [
  { key: "record", label: "Record", format: "link" },
  { key: "kind", label: "Type", format: "text" },
] satisfies ReportColumn[];
const suggestionColumns = [
  { key: "prompt", label: "Question", format: "text" },
  { key: "context", label: "Context", format: "text" },
] satisfies ReportColumn[];

function roleSections(role: string): string[] | undefined {
  return Object.hasOwn(projectRoles, role) ? projectRoles[role as keyof typeof projectRoles] : undefined;
}

function safeReferences(value: ReportSourceReference[], projectId: string | null, role: string) {
  const picked = new Map<string, ReportSourceReference>();
  if (!projectId || !Array.isArray(value)) return [];
  const permitted = roleReferenceKinds[role as keyof typeof projectRoles];
  if (!permitted) return [];
  for (const reference of value) {
    if (!reference || typeof reference.id !== "string" || typeof reference.label !== "string"
      || typeof reference.href !== "string" || !permitted.includes(reference.kind)
      || /[\\\u0000-\u0020]/.test(reference.href)) continue;
    const route = reference.href.match(/^\/app\/projects\/([a-f\d-]+)\/([a-z-]+)(?:[?#]|$)/i);
    if (route?.[1] !== projectId || !referenceRoutes[reference.kind].includes(route[2])) continue;
    const { id, kind, label, href } = reference;
    picked.set(kind + ":" + id, { id, kind, label, href });
  }
  return [...picked.values()];
}

function metricValue(metric: DailyReport["sections"][number]["metrics"][number]) {
  if (metric.value === null) return null;
  if (minorSuffix.test(metric.unit)) {
    // JSON number cannot represent all integer amounts above MAX_SAFE_INTEGER.
    return Number.isSafeInteger(metric.value) ? String(metric.value) : null;
  }
  return Number.isFinite(metric.value) ? metric.value : null;
}

function canUseScope(report: DailyReport, query: DailyReportQuery) {
  if (!report || report.scope !== query.scope || report.report_date !== query.day
    || typeof report.title !== "string" || typeof report.as_of !== "string"
    || !Array.isArray(report.sections) || !Array.isArray(report.suggestions)) return false;
  if (query.scope === "platform") {
    return !query.projectId && !query.companyId && report.project_id === null
      && report.company_id === null && report.role === "platform_owner";
  }
  if (!query.companyId || report.company_id !== query.companyId) return false;
  if (query.scope === "company") {
    return !query.projectId && report.project_id === null && report.role === "company_admin";
  }
  return !!query.projectId && report.project_id === query.projectId && !!roleSections(report.role)
    && (!query.role || query.role === report.role);
}

function sectionIdentity(report: DailyReport, section: DailyReport["sections"][number]) {
  const { scope, role, project_id: projectId } = report;
  const acceptedSections = roleSections(role) ?? [];
  if (scope === "platform") return platformSections.includes(section.id) ? { projectId: null } : null;
  if (scope === "personal") return section.id === "personal" ? { projectId } : null;
  if (scope === "project") return acceptedSections.includes(section.id) ? { projectId } : null;

  if (section.id === "company") return { projectId: null };
  const scopedProject = section.project_id;
  if (!scopedProject || !projectIdPattern.test(scopedProject)) return null;
  return acceptedSections.some(key => section.id === scopedProject + ":" + key) ? { projectId: scopedProject } : null;
}

/** Project the scoped database report before exposing its columns or evidence to a view. */
export function projectDailyReport(value: unknown, query: DailyReportQuery): { report: DailyReport; tables: ReportTable[] } | null {
  const data = value as DailyReport;
  if (!canUseScope(data, query)) return null;

  const findingsByKey = new Map<string, ReportSourceReference[]>();
  const tables: ReportTable[] = [];
  const sections = data.sections.flatMap(section => {
    if (!section || typeof section.title !== "string" || !Array.isArray(section.metrics) || !Array.isArray(section.findings)) return [];
    const identity = sectionIdentity(data, section);
    if (!identity) return [];
    const group = section.id;
    const metrics = section.metrics;
    const findings = section.findings.map(finding => {
      const references = safeReferences(finding.references, identity.projectId, data.role);
      const key = data.scope === "company" && identity.projectId ? identity.projectId + ":" + finding.key : finding.key;
      findingsByKey.set(key, references);
      return { ...finding, references };
    });
    const references = safeReferences(section.references, identity.projectId, data.role);
    if (metrics.length) tables.push({
      id: group + ":metrics", group, kind: "metrics", title: section.title, columns: metricColumns,
      rows: metrics.map(metric => ({
        id: metric.key,
        cells: { metric: metric.label, value: metricValue(metric), unit: metric.unit, source: metric.source, basis: metric.basis },
      })),
    });
    if (findings.length) tables.push({
      id: group + ":findings", group, kind: "findings", title: "Findings", columns: findingColumns,
      rows: findings.map(finding => ({
        id: finding.key, references: finding.references,
        cells: { finding: finding.title, detail: finding.detail, level: finding.level, count: finding.count ?? null },
      })),
    });
    if (references.length) tables.push({
      id: group + ":references", group, kind: "references", title: "Supporting records", columns: referenceColumns,
      rows: references.map(reference => ({
        id: reference.kind + ":" + reference.id, references: [reference],
        cells: { record: reference.label, kind: reference.kind },
      })),
    });
    return [{ ...section, metrics, findings, references }];
  });
  const suggestions = data.suggestions.flatMap(suggestion => {
    const references = findingsByKey.get(suggestion.key);
    return references ? [{ ...suggestion, references }] : [];
  });
  if (suggestions.length) tables.push({
    id: "suggestions", kind: "suggestions", title: "Explore this report", columns: suggestionColumns,
    rows: suggestions.map(suggestion => ({
      id: suggestion.key, references: suggestion.references,
      cells: { prompt: suggestion.prompt, context: suggestion.context },
    })),
  });
  const { scope, report_date, timezone, as_of, company_id, project_id, role, title } = data;
  return { report: { scope, report_date, timezone, as_of, company_id, project_id, role, title, sections, suggestions }, tables };
}
