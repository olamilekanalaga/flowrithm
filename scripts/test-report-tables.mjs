import assert from "node:assert/strict";
import { projectDailyReport } from "../src/features/saas/daily-intelligence/report-table-data.ts";
import { projectReportTables, supplierCollectionTable } from "../src/features/saas-project-report-data.ts";
import { formatReportCell, reportChartValue } from "../src/lib/saas/report-tables.ts";

const projectId = "11000000-0000-0000-0000-000000000001";
const otherProject = "11000000-0000-0000-0000-000000000002";
const companyId = "11000000-0000-0000-0000-000000000003";
const otherCompany = "11000000-0000-0000-0000-000000000004";
const day = "2026-12-12";
const query = { scope: "project", projectId, companyId, day, role: "traffic_marshal" };
const visit = { id: "gate-visit", kind: "visit", label: "G-0462", href: `/app/projects/${projectId}/gate?record=gate-visit` };
const invoiceRef = { id: "invoice", kind: "invoice", label: "INV-2118", href: `/app/projects/${projectId}/finance?invoice=invoice` };
const wrongProject = { ...visit, id: "wrong-project", href: visit.href.replace(projectId, otherProject) };
const external = { ...visit, id: "external", href: "https://example.invalid/report" };
const wrongRoute = { ...visit, id: "wrong-route", href: `/app/projects/${projectId}/finance` };
const zeroMetric = { key: "arrivals", label: "Recorded arrivals", value: 0, unit: "visits", source: "Visit arrival times", basis: "Report day" };
const nullMetric = { ...zeroMetric, key: "turnaround", label: "Average turnaround", value: null, unit: "minutes" };
const finding = { key: "open_vehicle_visits", title: "Open visits", detail: "Awaiting departure", level: "warning", count: 1, references: [visit, external, wrongProject, invoiceRef] };
const gateSection = { id: "gate", title: "Gate operations", metrics: [zeroMetric, nullMetric], findings: [finding], references: [visit, visit, wrongRoute] };
const financeSection = { id: "finance", title: "Finance", metrics: [{ ...zeroMetric, value: 123456, unit: "GBP_minor" }], findings: [], references: [invoiceRef, visit] };
const report = {
  scope: "project", project_id: projectId, company_id: companyId, role: "traffic_marshal", report_date: day,
  title: "Northbank works", timezone: "Europe/London", as_of: day + "T12:00:00Z",
  sections: [gateSection, financeSection],
  suggestions: [
    { key: finding.key, prompt: "Show open visits", context: "One visit", references: [wrongProject, invoiceRef] },
    { key: "unknown", prompt: "Show invoice records", context: "Unavailable", references: [invoiceRef] },
  ],
};

const daily = projectDailyReport(report, query);
assert.deepEqual(daily.tables.map(table => table.id), ["gate:metrics", "gate:findings", "gate:references", "suggestions"]);
assert.deepEqual(daily.tables[0].rows.map(row => row.cells.value), [0, null]);
assert.deepEqual(daily.tables[1].rows[0].references, [visit]);
assert.deepEqual(daily.tables[2].rows[0].references, [visit]);
assert.deepEqual(daily.tables[3].rows[0].references, [visit]);
assert.equal(daily.report.sections.length, 1);
assert.equal(daily.report.suggestions.length, 1);
assert.equal(projectDailyReport(report, { ...query, projectId: otherProject }), null);
assert.equal(projectDailyReport(report, { ...query, companyId: otherCompany }), null);
assert.equal(projectDailyReport(report, { ...query, role: "finance" }), null);
assert.equal(projectDailyReport(report, { ...query, day: "2026-12-11" }), null);

const finance = projectDailyReport({ ...report, role: "finance" }, { ...query, role: "finance" });
assert.deepEqual(finance.tables.map(table => table.id), ["finance:metrics", "finance:references"]);
assert.equal(finance.tables[0].rows[0].cells.value, "123456");
assert.deepEqual(finance.tables[1].rows[0].references, [invoiceRef]);
assert.equal(formatReportCell(finance.tables[0].rows[0].cells.value, finance.tables[0].columns[1], "GBP_minor"), "£1,234.56");

const owner = projectDailyReport({
  ...report, scope: "platform", project_id: null, company_id: null, role: "platform_owner",
  sections: [gateSection, { ...financeSection, id: "platform_finance" }],
}, { scope: "platform", day });
assert.deepEqual(owner.tables.map(table => table.id), ["platform_finance:metrics"]);
assert.equal(owner.report.suggestions.length, 0);
const company = projectDailyReport({
  ...report, scope: "company", project_id: null, role: "company_admin",
  sections: [
    { ...gateSection, id: projectId + ":gate", project_id: projectId },
    { ...financeSection, id: projectId + ":finance", project_id: otherProject },
  ],
}, { scope: "company", companyId, day });
assert.deepEqual(company.tables.map(table => table.group), Array(3).fill(projectId + ":gate"));
assert.deepEqual(company.tables[2].rows[0].references, [visit]);

const records = {
  permissions: { project_readable: true, project_writable: false, orders: true, gate: true, receipts: true, invoices: true, actions: [] },
  suppliers: [{ id: "s", name: "Fenwick Aggregates" }],
  orders: [{ id: "po", supplier_id: "s" }],
  items: [{ id: "i", order_id: "po", quantity: 100, unit_rate_pence: 2500 }],
  loads: [{ id: "l", approved_at: day, unit: "t" }],
  visits: [
    { id: visit.id, purpose: "material-delivery", load_id: null, arrived_at: day + "T08:00:00Z", departed_at: day + "T08:28:00Z" },
    { id: "open-visit", purpose: "service", load_id: null, arrived_at: day + "T09:00:00Z", departed_at: null },
  ],
  visitLoads: [{ visit_id: visit.id, load_id: "l" }],
  receipts: [{ load_id: "l", scheduled_quantity: 20, delivered_quantity: 18, accepted_quantity: 18, rejected_quantity: 0, shortage_quantity: 2 }],
  invoices: [{ id: "invoice", subtotal_pence: 50000, accepted_value_pence: 45000, variance_pence: 5000, matched: false }],
  resolutions: [],
};

const lookup = tables => new Map(tables.map(table => [table.id, table]));
const historical = lookup(projectReportTables(records, true));
assert.equal(historical.get("purchase-orders").rows[0].cells.ordered, "250000");
assert.equal(historical.get("delivery-acceptance").rows[0].cells.accepted, "18000");
assert.equal(historical.get("delivery-activity").rows.find(row => row.id === "unexpected-visits").cells.value, 1);
assert.equal(historical.get("vehicle-turnaround").rows.find(row => row.id === "service").cells.average, null);
assert.equal(historical.get("financial-totals").rows.find(row => row.id === "overbilled").cells.value, "5000");
assert.equal(historical.get("invoice-match-status").rows.find(row => row.id === "open").cells.value, 1);
assert.doesNotThrow(() => JSON.stringify([...historical.values()]));

const gate = { ...records, permissions: { ...records.permissions, orders: false, receipts: false, invoices: false } };
assert.deepEqual(projectReportTables(gate, true).map(table => table.id),
  ["delivery-activity", "vehicle-turnaround-totals", "vehicle-turnaround"]);
assert(!lookup(projectReportTables(records, false)).has("financial-totals"));
assert.deepEqual(projectReportTables({ ...records, permissions: { ...records.permissions, project_readable: false } }, true), []);

const collections = supplierCollectionTable([{
  supplier: "Quiet supplier", collected_assets: 0, awaiting_after_off_hire: 2, compared_collections: 0,
  late_collections: 0, observed_intervals: 0, same_day_collections: 0, average_days_to_collect: null, median_days_to_collect: null,
}]);
assert.equal(collections.rows[0].cells.awaiting, 2);
assert.equal(collections.rows[0].cells.average, null);
assert.equal(collections.rows[0].cells.sameDayShare, null);
const money = { key: "value", label: "Value", format: "money-minor" };
const quantity = { ...money, format: "quantity-thousandths" };
assert.equal(formatReportCell("900719925474099101", money), "£9,007,199,254,740,991.01");
assert.equal(formatReportCell("-5", money), "-£0.05");
assert.equal(formatReportCell("1234001", quantity), "1,234.001");
assert.equal(formatReportCell("1234000", quantity), "1,234");
assert.equal(formatReportCell(null, quantity), "Unavailable");
assert.equal(formatReportCell(9007199254740992, money), "Unavailable");

assert.equal(reportChartValue(historical.get("purchase-orders").rows[0].cells.ordered, 100), 2500);
assert.equal(reportChartValue(historical.get("delivery-acceptance").rows[0].cells.accepted, 1000), 18);
assert.equal(reportChartValue(historical.get("vehicle-turnaround").rows.find(row => row.id === "service").cells.average), null);
assert.equal(reportChartValue(BigInt(0), 100), 0);
assert.equal(reportChartValue("900719925474099101", 100), null);
assert.equal(reportChartValue(undefined), null);

console.log("Daily, project, company and owner report tables passed scope, source-reference and precision checks.");
