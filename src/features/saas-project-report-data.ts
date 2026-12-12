import type { OperationalRecords, OrderItem } from "./saas-operations-data";
import { turnaroundMinutes } from "./saas-operations-data";
import { purposeLabels } from "@/lib/calculations";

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
    linkedLoads: linkedLoads.size, unexpected: records.visits.filter(visit => visit.load_id === null).length,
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
