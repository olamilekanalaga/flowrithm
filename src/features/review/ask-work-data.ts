"use client";

import { useSyncExternalStore } from "react";
import { allocationGroups } from "./bulk-allocation-data";
import { readAskDemo, type AskTable, type AskWorkDraftMode } from "./ask-engine";
import { reviewCollectionWindows } from "./daily-intelligence-supplements";
import { getReviewGateVisits } from "./manual-gate-data";
import type { ReviewRole } from "./review-navigation";

export type WorkDraftRole = Extract<ReviewRole, "procurement" | "finance" | "site">;
type FieldType = "date" | "number" | "select";
type FieldSource = "orders" | "assets" | "invoices";
type WorkField = { key: string; label: string; type?: FieldType; options?: readonly string[]; source?: FieldSource; optional?: boolean; min?: number; step?: string };
type DraftDefinition = { role: WorkDraftRole; title: string; record: string; prefix: string; fields: WorkField[] };
export type WorkDraftValues = Record<string, string>;
export type ReviewWorkRecord = {
  id: string; requestId: string; role: WorkDraftRole; mode: AskWorkDraftMode; date: string; values: WorkDraftValues;
};
type ReviewWorkSnapshot = readonly ReviewWorkRecord[];
type Validation = { ok: true; values: WorkDraftValues; table: AskTable } | { ok: false; error: string };

const materialUnits = ["Loads", "Tonnes", "Units", "Service"] as const;
const orderActivities = ["Material delivery", "Equipment hire", "Equipment delivery", "Equipment collection", "Welfare", "Repair", "Maintenance", "Other service"];
const field = (key: string, label: string, config?: Omit<WorkField, "key" | "label">): WorkField => ({ key, label, ...config });
const date = (key: string, label: string) => field(key, label, { type: "date" });
const options = (key: string, label: string, values: readonly string[]) => field(key, label, { type: "select", options: values });
const from = (key: string, label: string, source: FieldSource) => field(key, label, { type: "select", source });
const numberField = (key: string, label: string, min = 0.001, step = "0.001") => field(key, label, { type: "number", min, step });

export const workDraftDefinitions: Record<AskWorkDraftMode, DraftDefinition> = {
  "order-draft": { role: "procurement", title: "Purchase order draft", record: "Purchase order", prefix: "PO-R",
    fields: [field("supplier", "Supplier"), options("activity", "Activity", orderActivities), field("material", "Material, equipment or service"),
      field("spec", "Specification", { optional: true }), numberField("quantity", "Quantity"), options("unit", "Unit", materialUnits),
      numberField("unitPrice", "Unit rate (£)", 0, "0.01"), date("expected", "Expected arrival date")] },
  "schedule-draft": { role: "procurement", title: "Delivery schedule draft", record: "Delivery schedule", prefix: "SCHED-R",
    fields: [from("order", "Purchase order", "orders"), date("expected", "Expected arrival date"), numberField("quantity", "Scheduled quantity"),
      field("registration", "Vehicle registration", { optional: true }), field("driver", "Driver name", { optional: true })] },
  "hire-draft": { role: "procurement", title: "Equipment hire draft", record: "Hire agreement", prefix: "HIRE-R",
    fields: [field("supplier", "Supplier"), field("equipment", "Equipment"), date("start", "Agreed start date"),
      field("supplierRef", "Hire reference"), numberField("rate", "Hire rate (£)", 0, "0.01"), options("basis", "Rate basis", ["Per day", "Per week", "Fixed total"])] },
  "offhire-draft": { role: "procurement", title: "Off-hire request draft", record: "Off-hire request", prefix: "OFF-R",
    fields: [from("asset", "Equipment", "assets"), date("requested", "Requested off-hire date"), field("supplierRef", "Supplier reference", { optional: true })] },
  "exception-draft": { role: "site", title: "Operational exception draft", record: "Operational exception", prefix: "EXC-R",
    fields: [options("category", "Exception type", ["Routing issue", "Delivery shortage", "Damage", "Evidence missing", "Equipment issue", "Other"]),
      field("reference", "Record reference"), field("details", "Observed issue"), field("followUp", "Follow-up", { optional: true })] },
  "payment-draft": { role: "finance", title: "Supplier payment draft", record: "Supplier payment", prefix: "PAY-R",
    fields: [from("invoice", "Invoice", "invoices"), numberField("amount", "Amount (£)", 0.01, "0.01"), date("paymentDate", "Payment date"),
      field("paymentRef", "Payment reference")] },
};

export const workInvoiceSources = [
  { reference: "INV-2118", order: "PO-2118", receipt: "GR-2118A–C", amountMinor: 1_250_000, discrepancy: true, balanceKnown: false },
  { reference: "INV-2119", order: "PO-2119", receipt: "GR-2119A", amountMinor: 90_000, discrepancy: false, balanceKnown: true },
] as const;
const existingAssets = ["PL-014 · Roller", "CP-011 · Compacting plate"];
const storageKey = "flowgrithm-review-work-v1";
const reviewDate = "2026-12-14";
const empty: ReviewWorkSnapshot = [];
let cache = empty;
let stored: string | null = null;
const subscribers = new Set<() => void>();

export function getReviewWorkSnapshot(): ReviewWorkSnapshot {
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw !== stored) {
      const next: unknown = raw ? JSON.parse(raw) : empty;
      cache = Array.isArray(next) ? next : empty;
      stored = raw;
    }
  } catch { /* Keep this tab's fictional work available in memory. */ }
  return cache;
}
function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}
export function useReviewWorkSnapshot() {
  return useSyncExternalStore(subscribe, getReviewWorkSnapshot, () => empty);
}
function save(next: ReviewWorkSnapshot) {
  cache = next;
  try {
    const raw = JSON.stringify(next);
    window.sessionStorage.setItem(storageKey, raw);
    stored = raw;
  } catch { /* Keep the confirmed change available in the current tab. */ }
  subscribers.forEach(listener => listener());
}
export function workDraftRoles(role: ReviewRole): role is WorkDraftRole {
  return role === "procurement" || role === "finance" || role === "site";
}
export function workRecordsForRole(snapshot: ReviewWorkSnapshot, role: WorkDraftRole) {
  return snapshot.filter(row => row.role === role);
}
function quotedCost(pence: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
}
export function workDraftOptions(input: WorkField, snapshot: ReviewWorkSnapshot) {
  if (input.source === "orders") return [...new Set([
    "PO-2118", ...snapshot.filter(row => row.mode === "order-draft").map(row => row.id),
  ])];
  if (input.source === "assets") return [...existingAssets, ...snapshot.filter(row => row.mode === "hire-draft").map(row => row.id + " · " + row.values.equipment)];
  if (input.source === "invoices") return workInvoiceSources.map(row => row.reference);
  return input.options;
}

function orderDescription(reference: string, snapshot: ReviewWorkSnapshot) {
  const draft = snapshot.find(row => row.id === reference && row.mode === "order-draft");
  if (draft) return [draft.values.material, draft.values.supplier].filter(Boolean).join(" · ");
  const group = allocationGroups.find(item => item.reference === reference);
  if (group) return `${group.material} · ${group.supplier}`;
  const matched = readAskDemo.finance().find(row => row[0] === reference);
  return matched ? `Purchase order for ${matched[3]}` : "";
}

function assetDescription(option: string) {
  return option.split(" · ").slice(1).join(" · ");
}

export function workDraftOptionLabel(input: WorkField, option: string, snapshot: ReviewWorkSnapshot) {
  if (input.source === "assets") {
    const [reference] = option.split(" · ");
    const saved = snapshot.find(row => row.id === reference && row.mode === "hire-draft");
    if (saved) return [saved.values.equipment, saved.values.supplier, saved.values.start, saved.values.supplierRef].filter(Boolean).join(" · ");
    const description = assetDescription(option);
    return description ? `${description} · ${reference}` : option;
  }
  if (input.source === "orders") {
    const description = orderDescription(option, snapshot);
    const saved = snapshot.find(row => row.id === option && row.mode === "order-draft");
    if (saved) return [description, saved.values.spec, `${saved.values.quantity} ${saved.values.unit.toLowerCase()}`, saved.values.expected].filter(Boolean).join(" · ");
    return description ? `${description} · ${option}` : option;
  }
  if (input.source === "invoices") {
    const invoice = workInvoiceSources.find(row => row.reference === option);
    if (invoice) return [quotedCost(invoice.amountMinor), invoice.discrepancy ? "Discrepancy open" : "Matched supplier invoice", option].join(" · ");
  }
  return option;
}

export function workRecordDescription(record: ReviewWorkRecord, snapshot: ReviewWorkSnapshot) {
  const { mode, values } = record;
  const title = workDraftDefinitions[mode].record;
  const parts = [title];
  if (mode === "order-draft" || mode === "schedule-draft") parts.unshift(orderDescription(mode === "order-draft" ? record.id : values.order, snapshot));
  if (mode === "hire-draft") parts.unshift(values.equipment, values.supplier);
  if (mode === "offhire-draft") parts.unshift(assetDescription(values.asset));
  if (mode === "exception-draft") parts.unshift(values.category);
  return parts.filter(Boolean).join(" · ");
}

function workFields(definition: DraftDefinition, values: WorkDraftValues, snapshot: ReviewWorkSnapshot) {
  return definition.fields.flatMap(input => {
    const value = values[input.key];
    if (!value) return [];
    if (input.key === "reference" && definition.role === "site") {
      const source = snapshot.find(row => row.id === value && row.role === "procurement");
      if (source) return [["Related record", workRecordDescription(source, snapshot)]];
    }
    return [[input.label, workDraftOptionLabel(input, value, snapshot)]];
  });
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function numberAsMinor(value: string, precision: number) {
  const expression = precision === 2 ? /^\d{1,7}(?:\.\d{1,2})?$/ : /^\d{1,7}(?:\.\d{1,3})?$/;
  return expression.test(value) ? Math.round(Number(value) * 10 ** precision) : null;
}
function pendingPayment(snapshot: ReviewWorkSnapshot, invoice: typeof workInvoiceSources[number]) {
  return invoice.amountMinor - snapshot.filter(row => row.mode === "payment-draft" && row.values.invoice === invoice.reference)
    .reduce((sum, row) => sum + (numberAsMinor(row.values.amount, 2) ?? 0), 0);
}

export function workPaymentStatus(snapshot: ReviewWorkSnapshot) {
  return workInvoiceSources.map(invoice => {
    const remaining = pendingPayment(snapshot, invoice);
    return { ...invoice, invoiced: quotedCost(invoice.amountMinor), paid: invoice.balanceKnown ? quotedCost(invoice.amountMinor - remaining) : "Unconfirmed",
      status: invoice.discrepancy ? "Discrepancy open" : remaining > 0 ? "Available for authorised payment" : "Paid in review" };
  });
}

export function prepareWorkDraft(role: WorkDraftRole, mode: AskWorkDraftMode, data: WorkDraftValues, snapshot: ReviewWorkSnapshot = getReviewWorkSnapshot()): Validation {
  const definition = workDraftDefinitions[mode];
  if (definition.role !== role) return { ok: false, error: "This action is unavailable in your workspace." };
  const values: WorkDraftValues = {};
  for (const input of definition.fields) {
    const value = (data[input.key] ?? "").trim();
    const available = workDraftOptions(input, snapshot);
    if (!value && !input.optional) return { ok: false, error: "Enter " + input.label.toLowerCase() + "." };
    if (value.length > 150 || (available && value && !available.includes(value))) {
      return { ok: false, error: "Select or enter a valid " + input.label.toLowerCase() + "." };
    }
    if (input.type === "date" && !validDate(value)) return { ok: false, error: "Enter a valid date." };
    if (input.type === "number") {
      const unitPrecision = input.step === "0.01" ? 2 : 3;
      const scaled = numberAsMinor(value, unitPrecision);
      if (scaled === null || scaled < Math.round((input.min ?? 0) * 10 ** unitPrecision)) {
        return { ok: false, error: "Enter a valid " + input.label.toLowerCase() + "." };
      }
    }
    if (value) values[input.key] = value;
  }

  let extra: string[][] = [];
  if (mode === "order-draft") {
    if (values.unit === "Loads" && !Number.isInteger(Number(values.quantity))) return { ok: false, error: "Enter a whole number of vehicle loads." };
    const lineTotal = Math.round(Number(values.quantity) * (numberAsMinor(values.unitPrice, 2) ?? 0));
    if (!Number.isSafeInteger(lineTotal)) return { ok: false, error: "The order line total exceeds the supported range." };
    extra = [["Order line total", quotedCost(lineTotal)]];
  }
  if (mode === "schedule-draft") {
    if (values.registration && !/^[A-Za-z0-9][A-Za-z0-9 -]{0,14}[A-Za-z0-9]$/.test(values.registration)) return { ok: false, error: "Enter a valid vehicle registration." };
    if (values.registration) values.registration = values.registration.toUpperCase();
    const localOrder = snapshot.find(row => row.mode === "order-draft" && row.id === values.order);
    const scheduled = snapshot.filter(row => row.mode === "schedule-draft" && row.values.order === values.order)
      .reduce((sum, row) => sum + (numberAsMinor(row.values.quantity, 3) ?? 0), 0);
    const available = localOrder ? numberAsMinor(localOrder.values.quantity, 3) ?? 0 : 20_000;
    const orderUnit = localOrder?.values.unit ?? "Tonnes";
    const requested = numberAsMinor(values.quantity, 3) ?? 0;
    if (orderUnit?.toLowerCase() === "loads" && requested % 1000 !== 0) return { ok: false, error: "Enter a whole number of scheduled vehicle loads." };
    if (requested > available - scheduled) return { ok: false, error: "The quantity exceeds the remaining schedule allowance for this order." };
    extra = [["Unit", orderUnit ?? "Unrecorded"]];
  }
  if (mode === "offhire-draft") {
    const reference = values.asset.split(" · ")[0];
    if (reference === "PL-014" || snapshot.some(row => row.mode === mode && row.values.asset.split(" · ")[0] === reference)) {
      return { ok: false, error: "This equipment already has an off-hire record." };
    }
    const hireStart = snapshot.find(row => row.id === reference && row.mode === "hire-draft")?.values.start ?? reviewDate;
    if (values.requested < hireStart) return { ok: false, error: "Use an off-hire request date on or after the agreed hire start." };
    extra = [["Effective date", "Awaiting confirmation"], ["Physical collection", "Unconfirmed"]];
  }
  if (mode === "exception-draft") {
    values.reference = values.reference.toUpperCase();
    const known = [...allocationGroups.map(row => row.reference), ...existingAssets.map(asset => asset.split(" · ")[0]),
      ...getReviewGateVisits().flatMap(row => row.allocation?.reference ? [row.reference, row.allocation.reference] : [row.reference]),
      ...snapshot.filter(row => row.role === "procurement").map(row => row.id), "PO-2118"];
    if (!known.includes(values.reference)) return { ok: false, error: "Choose a recorded visit, asset, allocation or order in this project." };
  }
  if (mode === "payment-draft") {
    const invoice = workInvoiceSources.find(row => row.reference === values.invoice);
    if (!invoice || invoice.discrepancy || !invoice.balanceKnown) return { ok: false, error: "Open or unverified reconciliation. Select a matched invoice to record its payment." };
    if (values.paymentDate > reviewDate) return { ok: false, error: "Use a payment date on or before the review date." };
    if (snapshot.some(row => row.mode === mode && row.values.paymentRef.toUpperCase() === values.paymentRef.toUpperCase())) {
      return { ok: false, error: "This payment reference is already recorded." };
    }
    const balance = pendingPayment(snapshot, invoice);
    if ((numberAsMinor(values.amount, 2) ?? 0) > balance) return { ok: false, error: "Enter an amount up to the verified outstanding balance of " + quotedCost(balance) + "." };
    extra = [["Purchase order", invoice.order], ["Approved goods receipt", invoice.receipt], ["Verified outstanding before payment", quotedCost(balance)]];
  }

  const table = { title: definition.title, columns: ["Field", "Review value"],
    rows: [...workFields(definition, values, snapshot), ...extra] };
  return { ok: true, values, table };
}

export function confirmWorkDraft(role: WorkDraftRole, mode: AskWorkDraftMode, requestId: string, data: WorkDraftValues, confirmed: boolean):
  { ok: true; record: ReviewWorkRecord; table: AskTable } | { ok: false; error: string } {
  if (!confirmed) return { ok: false, error: "Confirm the reviewed change." };
  const snapshot = getReviewWorkSnapshot();
  const previous = snapshot.find(row => row.requestId === requestId);
  if (previous) {
    const matches = Object.keys(previous.values).length === Object.keys(data).length
      && Object.entries(previous.values).every(([key, value]) => data[key] === value);
    if (previous.role !== role || previous.mode !== mode || !matches) {
      return { ok: false, error: "This confirmation was already used. Start a new action." };
    }
    return { ok: true, record: previous, table: workRecordTable(previous, snapshot) };
  }
  const verified = prepareWorkDraft(role, mode, data, snapshot);
  if (!verified.ok) return verified;
  const definition = workDraftDefinitions[mode];
  const record = { id: definition.prefix + "-" + String(snapshot.length + 1).padStart(3, "0"), mode, role, requestId, date: reviewDate, values: verified.values };
  save([...snapshot, record]);
  return { ok: true, record, table: { ...verified.table, title: definition.record } };
}

export function workRecordTable(record: ReviewWorkRecord, snapshot: ReviewWorkSnapshot): AskTable {
  const definition = workDraftDefinitions[record.mode];
  return { title: definition.record, columns: ["Field", "Recorded value"], rows: workFields(definition, record.values, snapshot) };
}

export function readConfirmedWork(role: ReviewRole) {
  const snapshot = getReviewWorkSnapshot();
  const collectionsVisible = role === "procurement" || role === "company";
  const financeVisible = role === "finance" || role === "company";
  const procurementVisible = role === "procurement";
  const gateVisits = collectionsVisible ? getReviewGateVisits() : [];
  return {
    orders: snapshot.filter(row => procurementVisible && row.mode === "order-draft")
      .map(row => ({ id: row.id, material: row.values.material, quantity: row.values.quantity + " " + row.values.unit })),
    schedules: snapshot.filter(row => procurementVisible && row.mode === "schedule-draft").map(row => {
      const order = snapshot.find(item => item.id === row.values.order && item.mode === "order-draft");
      return [row.id, row.values.order, row.values.expected, row.values.quantity + " " + (order?.values.unit ?? "Tonnes")];
    }),
    hires: snapshot.filter(row => financeVisible && row.mode === "hire-draft").map(row => {
      const requested = snapshot.find(item => item.mode === "offhire-draft" && item.values.asset.split(" · ")[0] === row.id);
      return [row.id, row.values.equipment, row.values.start, quotedCost(numberAsMinor(row.values.rate, 2) ?? 0) + " · " + row.values.basis,
        requested ? "Off-hire requested " + requested.values.requested : "Hire recorded"];
    }),
    offHire: snapshot.filter(row => (procurementVisible || financeVisible || role === "site") && row.mode === "offhire-draft").map(row =>
      [row.id, row.values.asset, row.values.requested, "Requested · effective date unconfirmed"]),
    payment: financeVisible ? workPaymentStatus(snapshot).map(row => [row.reference, row.invoiced, row.paid, row.status]) : [],
    exceptions: snapshot.filter(row => role === "site" && row.mode === "exception-draft").map(row => [row.id, row.values.reference, row.values.category, row.values.details]),
    collections: reviewCollectionWindows.flatMap(window => {
      const visit = gateVisits.find(row => row.reference === window.visit);
      if (!visit?.departedAt) return [];
      const delay = Math.round((Date.parse(visit.departedAt) - Date.parse(window.due)) / 60_000);
      return [ [window.supplier, window.asset, visit.reference, visit.departedAt.slice(0, 10),
        window.due.slice(11, 16), visit.departedAt.slice(11, 16), delay > 0 ? delay + " min late" : "Within recorded window"] ];
    }),
  };
}
