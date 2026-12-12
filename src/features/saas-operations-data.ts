import "server-only";

import { serverClient } from "@/lib/saas/supabase";
import { turnaroundMinutes } from "@/lib/calculations";
export { turnaroundMinutes } from "@/lib/calculations";
import type { OrderActivityType } from "@/lib/saas/order-activity";
import { orderLineFulfilment } from "./saas-procurement-data";

export const operationalResources = ["orders", "gate", "receipts", "invoices", "reconciliation", "site-management"] as const;
export type OperationalResource = typeof operationalResources[number];

export const operations = [
  "create_supplier", "create_order", "add_order_item", "schedule_load", "approve_load", "revise_load_routing", "record_arrival",
  "record_departure", "record_receipt", "record_invoice", "resolve_invoice",
] as const;

export type Operation = typeof operations[number];

export const resourceTitles: Record<OperationalResource, string> = {
  orders: "Purchase orders",
  gate: "Gate and logistics",
  receipts: "Goods receiving",
  "site-management": "Site Management",
  invoices: "Supplier invoices",
  reconciliation: "Invoice reconciliation",
};

const aliases: Record<string, OperationalResource | undefined> = {
  procurement: "orders", suppliers: "orders", deliveries: "orders", "gate-operations": "gate",
  logistics: "gate", history: "gate", receiving: "receipts", "goods-receiving": "receipts", finance: "invoices",
};

export function operationalResource(value: string): OperationalResource | undefined {
  if (operationalResources.some(resource => value === resource)) return value as OperationalResource;
  return Object.hasOwn(aliases, value) ? aliases[value] : undefined;
}

export function operationsPath(projectId: string, resource: OperationalResource) {
  return "/app/projects/" + projectId + "/" + resource;
}

export function isOperationId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

type RecordId = { id: string };
export type Supplier = RecordId & { name: string };
export type PurchaseOrder = RecordId & { supplier_id: string; reference: string; created_at: string; activity_type: OrderActivityType };
export type OrderItem = RecordId & {
  order_id: string; material: string; specification: string; quantity: number; unit: string; unit_rate_pence: number;
};
export type Load = RecordId & {
  order_id: string; item_id: string; reference: string; order_reference: string; supplier_name: string; material: string;
  unit: string; quantity: number; activity_type: OrderActivityType; scheduled_date: string; scheduled_for: string | null;
  driver_name: string | null; vehicle_registration: string | null;
  gate: string | null; unloading_location: string | null; marshal_instructions: string | null;
  site_contact: string; created_at: string; created_by: string | null; approved_at: string | null; approved_by: string | null;
};
export type Visit = RecordId & {
  reference: string; load_id: string | null; vehicle_plate: string; purpose: string; gate: string; notes: string;
  arrived_at: string; departed_at: string | null; evidence_reference?: string;
};
export type VisitLoad = { visit_id: string; load_id: string };
export type Receipt = RecordId & {
  order_id: string; item_id: string; load_id: string; visit_id: string; reference: string; scheduled_quantity: number;
  delivered_quantity: number; accepted_quantity: number; rejected_quantity: number; shortage_quantity: number;
  damage: string; evidence_reference: string; exception_note: string; approved_at: string; approved_by: string | null;
};
export function goodsReceiptNumber(receipt: Pick<Receipt, "reference">): string | undefined {
  return /^FG-GR-[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i.test(receipt.reference) ? undefined : receipt.reference;
}

export function goodsReceiptLabel(receipt: Pick<Receipt, "reference"> & { evidence_reference?: string }): string {
  return receipt.evidence_reference || goodsReceiptNumber(receipt) || "Approved receipt";
}

export type OperationAuthor = { user_id: string; full_name: string };
export type RoutingVersion = RecordId & {
  load_id: string; version: number; gate: string; unloading_location: string; marshal_instructions: string;
  site_contact: string; published_at: string; published_by: string | null;
};
type InvoiceDocumentReference = { op_invoice_documents: { reference: string } | null };

export function supplierInvoiceReference(invoice: {
  reference: string;
  op_invoice_document_lines?: InvoiceDocumentReference | InvoiceDocumentReference[] | null;
}): string | null {
  const matchingLine = Array.isArray(invoice.op_invoice_document_lines)
    ? invoice.op_invoice_document_lines[0] : invoice.op_invoice_document_lines;
  return matchingLine ? matchingLine.op_invoice_documents?.reference ?? null : invoice.reference;
}

export type Invoice = RecordId & {
  order_id: string; item_id: string; receipt_id: string; reference: string; invoice_date: string; quantity: number;
  unit_rate_pence: number; accepted_quantity: number; ordered_unit_rate_pence: number; subtotal_pence: number;
  accepted_value_pence: number; variance_pence: number; matched: boolean;
  op_invoice_document_lines?: InvoiceDocumentReference | InvoiceDocumentReference[] | null;
};
export type Resolution = RecordId & {
  invoice_id: string; decision: "supplier_credit" | "accepted_variance"; credit_pence: number; details: string; resolved_at: string;
};

export type OperationPermissions = {
  project_readable: boolean;
  project_writable: boolean;
  orders: boolean;
  gate: boolean;
  receipts: boolean;
  invoices: boolean;
  "site-management": boolean;
  actions: Operation[];
};

export type OperationalRecords = {
  permissions: OperationPermissions;
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  items: OrderItem[];
  loads: Load[];
  visits: Visit[];
  visitLoads: VisitLoad[];
  receipts: Receipt[];
  invoices: Invoice[];
  resolutions: Resolution[];
  authors: OperationAuthor[];
  routeVersions: RoutingVersion[];
};

type Supabase = Awaited<ReturnType<typeof serverClient>>;

async function projectRows<T extends RecordId>(
  client: Supabase, projectId: string, table: string, columns: string, sortBy?: keyof T,
): Promise<T[]> {
  const size = 500;
  const rows: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const query = client.from(table).select(columns).eq("project_id", projectId).order("id", { ascending: false }).limit(size);
    const { data, error } = await (cursor ? query.lt("id", cursor) : query);
    if (error) throw new Error("Project records are unavailable.");
    const batch = (data ?? []) as unknown as T[];
    rows.push(...batch);
    if (batch.length < size) break;
    cursor = batch.at(-1)?.id;
  }
  return sortBy ? rows.sort((a, b) => String(b[sortBy]).localeCompare(String(a[sortBy]))) : rows;
}

/** The caller uses the user's SSR client so database scope is also enforced for exports. */
export async function readOperationalRecords(
  client: Supabase, projectId: string, resource: OperationalResource,
): Promise<OperationalRecords | null> {
  return readProjectRecords(client, projectId, resource);
}

export async function readOperationalReportRecords(
  client: Supabase, projectId: string, includeInvoices: boolean,
): Promise<OperationalRecords | null> {
  return readProjectRecords(client, projectId, "report", includeInvoices);
}

async function readProjectRecords(
  client: Supabase, projectId: string, resource: OperationalResource | "report", includeInvoices = false,
): Promise<OperationalRecords | null> {
  if (!isOperationId(projectId)) return null;
  const { data, error } = await client.rpc("project_operations_permissions", { target_project_id: projectId });
  if (error) throw new Error("Project permissions are unavailable.");
  const permissions = data as OperationPermissions | null;
  if (!permissions?.project_readable || (resource !== "report" && !permissions[resource === "reconciliation" ? "invoices" : resource])) return null;

  const finance = resource === "reconciliation" || resource === "invoices" || (resource === "report" && includeInvoices);
  const orders = finance || resource === "orders" || resource === "report";
  const visits = finance || resource === "gate" || resource === "receipts" || resource === "site-management" || resource === "report";
  const receiving = resource === "site-management" || resource === "receipts";
  const visitColumns = "id,reference,load_id,vehicle_plate,purpose,gate,notes,arrived_at,departed_at" + (receiving ? ",evidence_reference" : "");
  const [supplierRows, orderRows, items, loads, visitRows, receipts, invoices, resolutions, authors, routeVersions, visitLoads] = await Promise.all([
    orders && permissions.orders
      ? projectRows<Supplier>(client, projectId, "op_suppliers", "id,name") : [],
    orders && permissions.orders
      ? projectRows<PurchaseOrder>(client, projectId, "op_orders", "id,supplier_id,reference,created_at,activity_type", "created_at") : [],
    orders && permissions.orders
      ? projectRows<OrderItem>(client, projectId, "op_order_items", "id,order_id,material,specification,quantity,unit,unit_rate_pence") : [],
    permissions.gate ? projectRows<Load>(client, projectId, "op_loads",
      "id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,activity_type,scheduled_date,scheduled_for,driver_name,vehicle_registration,gate,unloading_location,marshal_instructions,site_contact,created_at,created_by,approved_at,approved_by",
      "scheduled_date") : [],
    visits && permissions.gate
      ? projectRows<Visit>(client, projectId, "op_visits", visitColumns, "arrived_at") : [],
    resource !== "gate" && permissions.receipts
      ? projectRows<Receipt>(client, projectId, "op_receipts",
        "id,order_id,item_id,load_id,visit_id,reference,scheduled_quantity,delivered_quantity,accepted_quantity,rejected_quantity,shortage_quantity,damage,evidence_reference,exception_note,approved_at,approved_by", "approved_at") : [],
    finance && permissions.invoices
      ? projectRows<Invoice>(client, projectId, "op_invoices",
        "id,order_id,item_id,receipt_id,reference,invoice_date,quantity,unit_rate_pence,accepted_quantity,ordered_unit_rate_pence,subtotal_pence,accepted_value_pence,variance_pence,matched"
          + (resource === "report" ? "" : ",op_invoice_document_lines(op_invoice_documents(reference))"),
        "invoice_date") : [],
    finance && permissions.invoices
      ? projectRows<Resolution>(client, projectId, "op_invoice_resolutions", "id,invoice_id,decision,credit_pence,details,resolved_at", "resolved_at") : [],
    resource === "site-management" ? readOperationAuthors(client, projectId) : [],
    resource === "site-management"
      ? projectRows<RoutingVersion>(client, projectId, "op_routing_versions",
        "id,load_id,version,gate,unloading_location,marshal_instructions,site_contact,published_at,published_by", "published_at") : [],
    (resource === "site-management" || resource === "report") && permissions.gate ? readVisitLoads(client, projectId) : [],
  ]);

  return { permissions, suppliers: supplierRows, orders: orderRows, items, loads, visits: visitRows, visitLoads, receipts, invoices, resolutions, authors, routeVersions };
}

async function readVisitLoads(client: Supabase, projectId: string): Promise<VisitLoad[]> {
  const rows: VisitLoad[] = [];
  let cursor: string | undefined;
  for (;;) {
    const query = client.from("op_visit_loads").select("visit_id,load_id").eq("project_id", projectId)
      .order("load_id", { ascending: false }).limit(500);
    const { data, error } = await (cursor ? query.lt("load_id", cursor) : query);
    if (error) throw new Error("Project visit lines are unavailable.");
    const batch = (data ?? []) as VisitLoad[];
    rows.push(...batch);
    if (batch.length < 500) return rows;
    cursor = batch.at(-1)?.load_id;
  }
}

async function readOperationAuthors(client: Supabase, projectId: string): Promise<OperationAuthor[]> {
  const { data, error } = await client.rpc("project_operation_authors", { target_project_id: projectId });
  if (error) throw new Error("Project operation authors are unavailable.");
  return (data ?? []) as OperationAuthor[];
}

export function invoiceSource(records: OperationalRecords, invoice: Invoice) {
  const order = records.orders.find(row => row.id === invoice.order_id);
  const receipt = records.receipts.find(row => row.id === invoice.receipt_id);
  return {
    order,
    receipt,
    item: records.items.find(row => row.id === invoice.item_id),
    load: records.loads.find(row => row.id === receipt?.load_id),
    visit: records.visits.find(row => row.id === receipt?.visit_id),
    supplier: records.suppliers.find(row => row.id === order?.supplier_id),
    resolution: records.resolutions.find(row => row.invoice_id === invoice.id),
  };
}

type CsvCell = string | number | boolean | null | undefined;

function csvCell(input: CsvCell) {
  let value = String(input ?? "");
  if (typeof input === "string" && /^[\u0000-\u0020]*[=+@-]/.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}

function csv(columns: string[], records: CsvCell[][]) {
  return [columns, ...records].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function operationalCsv(rows: OperationalRecords, resource: OperationalResource) {
  if (resource === "orders") {
    const fulfilment = orderLineFulfilment(rows.items, rows.loads, rows.receipts);
    return csv(["Order", "Supplier", "Material", "Specification", "Ordered quantity", "Unit", "Unit rate (pence)",
      "Accepted quantity", "Outstanding fulfilment", "Scheduled and awaiting receipt", "Available to schedule"],
      rows.items.map(item => {
        const order = rows.orders.find(row => row.id === item.order_id);
        const line = fulfilment.get(item.id);
        return [order?.reference, rows.suppliers.find(supplier => supplier.id === order?.supplier_id)?.name,
          item.material, item.specification, item.quantity, item.unit, item.unit_rate_pence,
          line?.received, line?.remaining, line?.awaiting, line?.toSchedule];
      }));
  }
  if (resource === "gate") {
    return csv(["Vehicle", "Purpose", "Order", "Load", "Gate", "Unloading location", "Arrived at", "Departed at", "Turnaround (minutes)", "Notes"],
      rows.visits.map(visit => {
        const load = rows.loads.find(row => row.id === visit.load_id);
        return [visit.vehicle_plate, visit.purpose, load?.order_reference, load?.reference, visit.gate,
          load?.unloading_location, visit.arrived_at, visit.departed_at, turnaroundMinutes(visit), visit.notes];
      }));
  }
  if (resource === "receipts" || resource === "site-management") {
    return csv(["Receipt", "Order", "Load", "Vehicle registration", "Scheduled", "Delivered", "Accepted", "Rejected", "Shortage", "Unit", "Damage", "Evidence reference", "Exception", "Approved at"],
      rows.receipts.map(receipt => {
        const load = rows.loads.find(row => row.id === receipt.load_id);
        const vehicle = rows.visits.find(visit => visit.id === receipt.visit_id)?.vehicle_plate;
        return [goodsReceiptNumber(receipt), load?.order_reference, load?.reference, vehicle, receipt.scheduled_quantity,
          receipt.delivered_quantity, receipt.accepted_quantity, receipt.rejected_quantity, receipt.shortage_quantity,
          load?.unit, receipt.damage, receipt.evidence_reference, receipt.exception_note, receipt.approved_at];
      }));
  }

  return csv(["Invoice", "Date", "Supplier", "Order", "Load", "Visit ID", "Receipt", "Invoiced quantity", "Invoiced rate (pence)", "Accepted quantity",
    "Order rate (pence)", "Subtotal (pence)", "Accepted value (pence)", "Variance (pence)", "Status", "Decision", "Credit (pence)", "Resolution note"],
    rows.invoices.map(invoice => {
      const { order, load, receipt, supplier, resolution } = invoiceSource(rows, invoice);
      const deliveryReference = receipt ? receipt.evidence_reference || goodsReceiptNumber(receipt) : undefined;
      return [supplierInvoiceReference(invoice), invoice.invoice_date, supplier?.name, order?.reference,
        load?.reference, null, deliveryReference,
        invoice.quantity, invoice.unit_rate_pence, invoice.accepted_quantity, invoice.ordered_unit_rate_pence, invoice.subtotal_pence,
        invoice.accepted_value_pence, invoice.variance_pence, invoice.matched ? "Matched" : resolution ? "Resolved" : "Open discrepancy",
        resolution?.decision, resolution?.credit_pence, resolution?.details];
    }));
}
