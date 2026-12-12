import "server-only";

import { requireUser } from "@/lib/saas/access";
import { goodsReceiptLabel, supplierInvoiceReference } from "./saas-operations-data";

type Client = Awaited<ReturnType<typeof requireUser>>["client"];
type QueryResult = { data: unknown; error: { code: string } | null };

export type FinanceProject = { project_id: string; name: string; can_record_payment: boolean };
export type FinanceCosts = {
  project_id: string; supplier: string; material: string; activity_type: string;
  ordered_pence: string; received_pence: string; invoiced_pence: string; paid_pence: string;
  outstanding_pence: string; discrepancy_pence: string; open_discrepancies: number;
};
export type FinanceOrderBalance = {
  project_id: string; unit: string; ordered_quantity: string; accepted_quantity: string;
  outstanding_quantity: string; outstanding_pence: string;
};
export type InvoiceBalance = {
  id: string; reference: string; invoice_date: string; order_reference: string; supplier: string;
  matched: boolean; subtotal_pence: string; credit_pence: string;
  paid_pence: string; outstanding_pence: string; has_discrepancy: boolean;
};
type HireEstimate = {
  project_id: string; asset_id: string; reference: string; equipment_name: string;
  started_at: string; estimated_pence: string | null; allocated_pence: string; unbilled_estimate_pence: string | null;
  rate_period: "day" | "week" | "month" | "fixed" | "usage";
};
type InvoicePayment = {
  id: string; paid_on: string; amount_pence: string; payment_reference: string; recorded_at: string;
};

async function readRows<T>(query: PromiseLike<QueryResult>) {
  const { data, error } = await query;
  if (error) return { data: null, error };
  if (!Array.isArray(data)) return { data: null, error: { code: "unexpected_result" } };
  return { data: data as T[], error: null };
}

async function allRows<T>(query: (from: number, to: number) => PromiseLike<QueryResult>) {
  const rows: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const result = await readRows<T>(query(from, from + size - 1));
    if (result.error) return { data: null, error: result.error };
    const records = result.data;
    rows.push(...records);
    if (records.length < size) return { data: rows, error: null };
  }
}

export const financeProjects = (client: Client) => allRows<FinanceProject>((from, to) => client
  .rpc("finance_project_directory").order("name").order("project_id").range(from, to));

export function financeFigures(client: Client, projectId?: string) {
  const costs = allRows<FinanceCosts>((from, to) => client
    .rpc("finance_cost_breakdown", { p_project_id: projectId ?? null })
    .order("project_id").order("supplier").order("material").order("activity_type").range(from, to));
  const hire = allRows<HireEstimate>((from, to) => client
    .rpc("finance_active_hire_balances", { p_project_id: projectId ?? null })
    .order("project_id").order("asset_id").range(from, to));
  const orders = allRows<FinanceOrderBalance>((from, to) => client
    .rpc("finance_order_balances", { p_project_id: projectId ?? null })
    .order("project_id").order("unit").range(from, to));
  return Promise.all([costs, hire, orders] as const);
}

export function financeInvoices(client: Client, projectId: string, offset: number, pageSize: number) {
  return readRows<InvoiceBalance>(client.rpc("finance_legacy_invoice_balances", { p_project_id: projectId })
    .order("invoice_date", { ascending: false }).order("id", { ascending: false }).range(offset, offset + pageSize));
}

export function selectedInvoice(client: Client, projectId: string, invoiceId: string) {
  return client.rpc("finance_invoice_balances", { p_project_id: projectId, p_invoice_id: invoiceId })
    .maybeSingle().overrideTypes<InvoiceBalance, { merge: false }>();
}

type ReceiptDisplay = { id: string; reference: string; evidence_reference: string; op_loads: { material: string } | null };
type InvoiceDisplay = {
  material?: string;
  receiptLabel?: string;
  supplierReference: string | null;
  equipment?: InvoiceSourceAsset | null;
};

function receiptDisplay(row: ReceiptDisplay) {
  return { material: row.op_loads?.material.trim() || undefined, receiptLabel: goodsReceiptLabel(row) };
}

type InvoiceLineDisplay = {
  op_invoice_documents: { reference: string } | null;
  op_equipment_assets: InvoiceSourceAsset | null;
};

export async function financeInvoiceDisplay(client: Client, projectId: string, invoiceIds: string[]) {
  const display = new Map<string, InvoiceDisplay>();
  if (!invoiceIds.length) return display;
  const result = await readRows<{
    id: string;
    reference: string;
    op_receipts: ReceiptDisplay | null;
    op_invoice_document_lines: InvoiceLineDisplay | InvoiceLineDisplay[] | null;
  }>(client.from("op_invoices")
    .select("id,reference,op_receipts(id,reference,evidence_reference,op_loads(material)),op_invoice_document_lines(op_invoice_documents(reference),op_equipment_assets(id,reference,equipment_name,fleet_number,serial_number))")
    .eq("project_id", projectId).in("id", [...new Set(invoiceIds)]));
  for (const row of result.data ?? []) {
    const matchingLine = Array.isArray(row.op_invoice_document_lines)
      ? row.op_invoice_document_lines[0] : row.op_invoice_document_lines;
    display.set(row.id, {
      ...(row.op_receipts ? receiptDisplay(row.op_receipts) : {}),
      supplierReference: supplierInvoiceReference(row),
      equipment: matchingLine?.op_equipment_assets,
    });
  }
  return display;
}

export async function financeReceiptDisplay(client: Client, projectId: string, receiptIds: string[]) {
  const display = new Map<string, ReturnType<typeof receiptDisplay>>();
  const batchSize = 100;
  for (let offset = 0; offset < receiptIds.length; offset += batchSize) {
    const { data } = await readRows<ReceiptDisplay>(
      client.from("op_receipts").select("id,reference,evidence_reference,op_loads(material)").eq("project_id", projectId)
        .in("id", receiptIds.slice(offset, offset + batchSize)),
    );
    for (const row of data ?? []) display.set(row.id, receiptDisplay(row));
  }
  return display;
}

export function invoicePayments(client: Client, projectId: string, invoiceId: string) {
  return allRows<InvoicePayment>((from, to) => client.from("op_invoice_payments")
    .select("id, paid_on, amount_pence::text, payment_reference, recorded_at")
    .eq("project_id", projectId).eq("invoice_id", invoiceId)
    .order("recorded_at", { ascending: false }).order("id")
    .range(from, to));
}

const zero = BigInt(0);
export const financeAmounts = [
  "ordered_pence", "received_pence", "invoiced_pence", "paid_pence", "outstanding_pence", "discrepancy_pence",
] as const;
type FinanceAmount = typeof financeAmounts[number];
export type Totals = Record<FinanceAmount | "hire", bigint> & { openDiscrepancies: number };

export const financeLabels: Record<FinanceAmount, string> = {
  ordered_pence: "Ordered", received_pence: "Received", invoiced_pence: "Invoiced",
  paid_pence: "Paid", outstanding_pence: "Outstanding invoice balance", discrepancy_pence: "Open discrepancy",
};

export function totalFinance(costs: FinanceCosts[], hire: HireEstimate[] = []): Totals {
  const total = {
    ordered_pence: zero, received_pence: zero, invoiced_pence: zero,
    paid_pence: zero, outstanding_pence: zero, discrepancy_pence: zero,
    hire: zero, openDiscrepancies: 0,
  };
  for (const cost of costs) {
    for (const key of financeAmounts) total[key] += BigInt(cost[key]);
    total.openDiscrepancies += Number(cost.open_discrepancies);
  }
  total.hire = hire.reduce((sum, row) => sum + BigInt(row.unbilled_estimate_pence ?? "0"), zero);
  return total;
}

export type InvoiceSourceReceipt = {
  id: string; receipt_reference: string; order_reference: string; supplier_id: string; supplier: string;
  quantity: string; unit: string; unit_rate_pence: string; activity_type: string; material?: string; receiptLabel?: string;
};
export type InvoiceSourceAsset = { id: string; reference: string; equipment_name: string; fleet_number: string; serial_number: string };
export type InvoiceSourceRepair = { id: string; asset_id: string; description: string };
export type InvoiceDocument = {
  id: string; reference: string; invoice_date: string; op_suppliers: { name: string } | null;
};
export type InvoiceDocumentLine = {
  invoice_id: string; line_number: number; order_reference: string; receipt_reference: string;
  asset_reference: string | null; repair_event_id: string | null; repair_description: string | null;
  unit: string; quantity: string; unit_rate_pence: string; subtotal_pence: string;
  paid_pence: string; outstanding_pence: string; has_discrepancy: boolean;
};

export function financeDocuments(client: Client, projectId: string, page: number) {
  const size = 25;
  return readRows<InvoiceDocument>(client.from("op_invoice_documents").select("id,reference,invoice_date,op_suppliers(name)")
    .eq("project_id", projectId).order("invoice_date", { ascending: false }).order("id", { ascending: false })
    .range((page - 1) * size, page * size));
}

export function financeDocument(client: Client, projectId: string, documentId: string) {
  return Promise.all([
    client.from("op_invoice_documents").select("id,reference,invoice_date,op_suppliers(name)")
      .eq("project_id", projectId).eq("id", documentId).maybeSingle()
      .overrideTypes<InvoiceDocument, { merge: false }>(),
    readRows<InvoiceDocumentLine>(client.rpc("finance_document_lines", {
      p_project_id: projectId, p_document_id: documentId,
    }).order("line_number")),
  ] as const);
}

export function invoiceDocumentSources(client: Client, projectId: string) {
  return Promise.all([
    allRows<InvoiceSourceReceipt>((from, to) => client.rpc("finance_invoice_source_receipts", { p_project_id: projectId })
      .order("id").range(from, to)),
    allRows<InvoiceSourceAsset>((from, to) => client.from("op_equipment_assets").select("id,reference,equipment_name,fleet_number,serial_number")
      .eq("project_id", projectId).order("equipment_name").order("id").range(from, to)),
    allRows<InvoiceSourceRepair>((from, to) => client.from("op_equipment_events")
      .select("id,asset_id,description").eq("project_id", projectId).eq("event_type", "repair")
      .order("occurred_at", { ascending: false }).order("id").range(from, to)),
  ] as const);
}
