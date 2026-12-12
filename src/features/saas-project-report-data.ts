import type { OperationalRecords, OrderItem } from "./saas-operations-data";
import { purposeLabels, turnaroundMinutes } from "../lib/calculations.ts";
import type { ReportCellValue, ReportColumn, ReportTable } from "@/lib/saas/report-tables";

const integer = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const zero = BigInt(0);
const pennies = BigInt(100);
const quantityScale = BigInt(1000);

export function reportMoney(pence: bigint) {
  const isNegative = pence < zero;
  const amount = isNegative ? -pence : pence;
  return (isNegative ? "-£" : "£") + integer.format(amount / pennies)
    + "." + String(amount % pennies).padStart(2, "0");
}

function thousandths(quantity: number) {
  return BigInt(Math.round(quantity * 1000));
}

export function reportQuantity(value: bigint) {
  const fraction = String(value % quantityScale).padStart(3, "0").replace(/0+$/, "");
  return integer.format(value / quantityScale) + (fraction ? "." + fraction : "");
}

function orderedPrice(item: OrderItem) {
  return (thousandths(item.quantity) * BigInt(item.unit_rate_pence) + BigInt(500)) / quantityScale;
}

function orderSummary(records: OperationalRecords) {
  const suppliers = new Map(records.suppliers.map(supplier => [supplier.id, supplier.name]));
  const orderValues = new Map<string, bigint>();
  for (const item of records.items) {
    orderValues.set(item.order_id, (orderValues.get(item.order_id) ?? zero) + orderedPrice(item));
  }
  const groups = new Map<string, { supplier: string; orders: number; value: bigint }>();
  for (const order of records.orders) {
    const group = groups.get(order.supplier_id) ?? { supplier: suppliers.get(order.supplier_id) ?? "Supplier", orders: 0, value: zero };
    group.orders++;
    group.value += orderValues.get(order.id) ?? zero;
    groups.set(order.supplier_id, group);
  }
  const suppliersByOrder = Array.from(groups, ([id, group]) => ({ id, ...group }))
    .sort((a, b) => a.supplier.localeCompare(b.supplier));
  return { count: records.orders.length, total: suppliersByOrder.reduce((sum, entry) => sum + entry.value, zero), suppliers: suppliersByOrder };
}

function receiptSummary(records: OperationalRecords) {
  const loadUnits = new Map(records.loads.map(load => [load.id, load.unit]));
  const groups = new Map<string, {
    count: number; scheduled: bigint; delivered: bigint; accepted: bigint; rejected: bigint; shortage: bigint;
  }>();
  for (const receipt of records.receipts) {
    // Keep quantities with an unavailable source out of unit totals.
    const unit = loadUnits.get(receipt.load_id);
    if (!unit) continue;
    const totals = groups.get(unit) ?? { count: 0, scheduled: zero, delivered: zero, accepted: zero, rejected: zero, shortage: zero };
    totals.count++;
    totals.scheduled += thousandths(receipt.scheduled_quantity);
    totals.delivered += thousandths(receipt.delivered_quantity);
    totals.accepted += thousandths(receipt.accepted_quantity);
    totals.rejected += thousandths(receipt.rejected_quantity);
    totals.shortage += thousandths(receipt.shortage_quantity);
    groups.set(unit, totals);
  }
  return Array.from(groups, ([unit, totals]) => ({ unit, ...totals })).sort((a, b) => a.unit.localeCompare(b.unit));
}

function vehicleSummary(records: OperationalRecords) {
  const groups = new Map<string, { visits: number; completed: number; totalMinutes: number }>();
  const linkedLoads = new Set(records.visitLoads.map(assignment => assignment.load_id));
  const linkedVisitIds = new Set(records.visitLoads.map(assignment => assignment.visit_id));
  for (const visit of records.visits) {
    if (visit.load_id) linkedLoads.add(visit.load_id);
    const group = groups.get(visit.purpose) ?? { visits: 0, completed: 0, totalMinutes: 0 };
    group.visits++;
    const minutes = turnaroundMinutes(visit);
    if (minutes !== null) {
      group.completed++;
      group.totalMinutes += minutes;
    }
    groups.set(visit.purpose, group);
  }
  const byPurpose = Object.entries(purposeLabels).flatMap(([key, label]) => {
    const group = groups.get(key);
    return group ? [{ key, label, ...group, average: group.completed ? group.totalMinutes / group.completed : null }] : [];
  });
  const completed = byPurpose.reduce((total, entry) => total + entry.completed, 0);
  const totalMinutes = byPurpose.reduce((total, entry) => total + entry.totalMinutes, 0);
  return {
    completed, average: completed ? totalMinutes / completed : null, byPurpose,
    linkedLoads: linkedLoads.size,
    unexpected: records.visits.filter(visit => visit.load_id === null && !linkedVisitIds.has(visit.id)).length,
  };
}

function invoiceSummary(records: OperationalRecords) {
  const resolved = new Set(records.resolutions.map(entry => entry.invoice_id));
  let matched = 0;
  let open = 0;
  let invoiced = zero;
  let accepted = zero;
  let overbilled = zero;
  let underbilled = zero;
  for (const invoice of records.invoices) {
    invoiced += BigInt(invoice.subtotal_pence);
    accepted += BigInt(invoice.accepted_value_pence);
    if (invoice.matched) {
      matched++;
    } else if (!resolved.has(invoice.id)) {
      open++;
      const variance = BigInt(invoice.variance_pence);
      if (variance > zero) overbilled += variance;
      else if (variance < zero) underbilled -= variance;
    }
  }
  const credits = records.resolutions.reduce((total, resolution) => total + BigInt(resolution.credit_pence), zero);
  return {
    count: records.invoices.length, matched, open, resolved: resolved.size, invoiced, accepted, overbilled, underbilled,
    credits, adjusted: invoiced - credits,
  };
}

export function projectReport(records: OperationalRecords, includeInvoices: boolean) {
  return {
    orders: records.permissions.orders ? orderSummary(records) : null,
    approvedLoads: records.permissions.gate ? records.loads.filter(load => load.approved_at).length : null,
    pendingRouting: records.permissions.gate && records.permissions.orders ? records.loads.filter(load => !load.approved_at).length : null,
    vehicles: records.permissions.gate ? vehicleSummary(records) : null,
    receiptCount: records.permissions.receipts ? records.receipts.length : null,
    receipts: records.permissions.receipts ? receiptSummary(records) : null,
    finance: includeInvoices && records.permissions.invoices ? invoiceSummary(records) : null,
  };
}

type Metric = readonly [id: string, label: string, value: ReportCellValue];

function metrics(id: string, title: string, data: readonly Metric[]): ReportTable {
  return {
    id, title, kind: "metrics",
    columns: [
      { key: "metric", label: "Metric", format: "text" },
      { key: "value", label: "Value", format: "number" },
      { key: "unit", label: "Unit", format: "text" },
    ],
    rows: data.map(([key, label, value]) => ({
      id: key, cells: { metric: label, value, unit: typeof value === "string" ? "GBP_minor" : null },
    })),
  };
}

export function projectReportTables(records: OperationalRecords, includeInvoices: boolean): ReportTable[] {
  if (!records.permissions.project_readable) return [];
  const data = projectReport(records, includeInvoices);
  const tables: ReportTable[] = [];
  const activities: Metric[] = [];
  if (data.approvedLoads !== null) activities.push(["approved-loads", "Approved loads", data.approvedLoads]);
  if (data.pendingRouting !== null) activities.push(["pending-routing", "Pending routing approvals", data.pendingRouting]);
  if (data.vehicles) activities.push(
    ["arrived-loads", "Loads with a gate arrival", data.vehicles.linkedLoads],
    ["unexpected-visits", "Unexpected vehicle visits", data.vehicles.unexpected],
  );
  if (data.receiptCount !== null) activities.push(["approved-receipts", "Approved receipts", data.receiptCount]);
  if (activities.length) tables.push(metrics("delivery-activity", "Delivery activity", activities));

  if (data.orders) {
    tables.push(metrics("purchase-order-totals", "Purchase order totals", [
      ["orders", "Purchase orders", data.orders.count],
      ["ordered", "Ordered value excl. VAT", data.orders.total.toString()],
    ]), {
      id: "purchase-orders", title: "Purchase orders by supplier", kind: "records",
      columns: [
        { key: "supplier", label: "Supplier", format: "text" },
        { key: "orders", label: "Orders", format: "number" },
        { key: "ordered", label: "Ordered value excl. VAT", format: "money-minor" },
      ],
      rows: data.orders.suppliers.map(row => ({
        id: row.id, cells: { supplier: row.supplier, orders: row.orders, ordered: row.value.toString() },
      })),
    });
  }
  if (data.receipts) {
    const quantities = [
      ["scheduled", "Scheduled"], ["delivered", "Delivered"], ["accepted", "Accepted"],
      ["rejected", "Rejected"], ["shortage", "Shortage"],
    ] as const;
    tables.push({
      id: "delivery-acceptance", title: "Delivery acceptance by unit", kind: "records",
      columns: [
        { key: "unit", label: "Unit", format: "text" },
        { key: "receipts", label: "Receipts", format: "number" },
        ...quantities.map(([key, label]): ReportColumn => ({ key, label, format: "quantity-thousandths" })),
      ],
      rows: data.receipts.map(row => ({
        id: row.unit,
        cells: {
          unit: row.unit, receipts: row.count,
          ...Object.fromEntries(quantities.map(([key]) => [key, row[key].toString()])),
        },
      })),
    });
  }
  if (data.vehicles) {
    tables.push(metrics("vehicle-turnaround-totals", "Vehicle turnaround totals", [
      ["completed", "Completed visits", data.vehicles.completed],
      ["average", "Average turnaround (min)", data.vehicles.average],
    ]), {
      id: "vehicle-turnaround", title: "Vehicle turnaround by purpose", kind: "records",
      columns: [
        { key: "purpose", label: "Purpose", format: "text" },
        { key: "visits", label: "Visits", format: "number" },
        { key: "completed", label: "Completed", format: "number" },
        { key: "average", label: "Average (min)", format: "number" },
      ],
      rows: data.vehicles.byPurpose.map(row => ({
        id: row.key, cells: { purpose: row.label, visits: row.visits, completed: row.completed, average: row.average },
      })),
    });
  }
  if (data.finance) {
    tables.push(metrics("financial-totals", "Invoices and reconciliation", [
      ["lines", "Recorded invoice lines", data.finance.count],
      ["invoiced", "Invoiced subtotal excl. VAT", data.finance.invoiced.toString()],
      ["accepted", "Accepted value for invoiced receipts excl. VAT", data.finance.accepted.toString()],
      ["credits", "Supplier credits recorded", data.finance.credits.toString()],
      ["adjusted", "Invoiced value after credits excl. VAT", data.finance.adjusted.toString()],
      ["open", "Open discrepancies", data.finance.open],
      ["overbilled", "Open overbilling excl. VAT", data.finance.overbilled.toString()],
      ["underbilled", "Open underbilling excl. VAT", data.finance.underbilled.toString()],
    ]), metrics("invoice-match-status", "Invoice line match status", [
      ["matched", "Matched", data.finance.matched],
      ["resolved", "Resolved", data.finance.resolved],
      ["open", "Open discrepancies", data.finance.open],
    ]));
  }
  return tables;
}

export type SupplierCollectionFigures = {
  supplier: string;
  collected_assets: number;
  awaiting_after_off_hire: number;
  compared_collections: number;
  late_collections: number;
  observed_intervals: number;
  same_day_collections: number;
  average_days_to_collect: number | null;
  median_days_to_collect: number | null;
};

export function supplierCollectionTable(figures: SupplierCollectionFigures[]): ReportTable {
  return {
    id: "supplier-collections", title: "Supplier collections", kind: "records",
    columns: [
      { key: "supplier", label: "Supplier", format: "text" },
      { key: "collected", label: "Assets collected", format: "number" },
      { key: "awaiting", label: "Awaiting after off-hire", format: "number" },
      { key: "late", label: "Late collection visits", format: "number" },
      { key: "compared", label: "Visits compared", format: "number" },
      { key: "average", label: "Average days", format: "number" },
      { key: "median", label: "Median days", format: "number" },
      { key: "sameDay", label: "Same-day assets", format: "number" },
      { key: "sameDayShare", label: "Same-day share (%)", format: "number" },
      { key: "observed", label: "Observed intervals", format: "number" },
    ],
    rows: figures.map(row => ({
      id: row.supplier,
      cells: {
        supplier: row.supplier, collected: row.collected_assets, awaiting: row.awaiting_after_off_hire,
        late: row.compared_collections ? row.late_collections : null, compared: row.compared_collections,
        average: row.average_days_to_collect, median: row.median_days_to_collect,
        sameDay: row.observed_intervals ? row.same_day_collections : null,
        sameDayShare: row.observed_intervals ? 100 * row.same_day_collections / row.observed_intervals : null,
        observed: row.observed_intervals,
      },
    })),
  };
}
