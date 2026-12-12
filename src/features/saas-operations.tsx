import Link from "next/link";
import { notFound } from "next/navigation";
import { type ReactNode } from "react";
import { Badge, Button, Card, DetailList, EmptyState, Field, Metrics, Notice, PageTitle } from "@/components/ui";
import { formatDate, gbp, purposeLabels } from "@/lib/calculations";
import { requireUser } from "@/lib/saas/access";
import { saveOperation } from "./saas-operations-actions";
import {
  goodsReceiptLabel, invoiceSource, operationalResource, operationsPath, readOperationalRecords, resourceTitles, supplierInvoiceReference, turnaroundMinutes,
  type Invoice, type OperationalRecords, type OperationalResource, type Operation,
} from "./saas-operations-data";

type Query = { error?: string; saved?: string; record?: string };

type OperationsProps = {
  projectId: string;
  resource?: string;
  query?: Query;
};

type PanelProps = {
  projectId: string;
  resource: OperationalResource;
  rows: OperationalRecords;
};

const goodMessages: Record<Operation, string> = {
  create_supplier: "Supplier added",
  create_order: "Purchase order saved",
  add_order_item: "Order item added",
  schedule_load: "Load scheduled for routing approval",
  approve_load: "Load approved for the gate",
  revise_load_routing: "Revised routing published to the gate",
  record_arrival: "Vehicle arrival recorded",
  record_departure: "Vehicle departure recorded",
  record_receipt: "Goods receipt approved",
  record_invoice: "Supplier invoice recorded",
  resolve_invoice: "Discrepancy resolution saved",
};

const problemMessages: Record<string, string> = {
  permission: "Your project role or subscription no longer permits the change.",
  invalid: "Check the references, quantities and required fields, then try again.",
  duplicate: "A record with this reference or linked record already exists.",
  "routing-conflict": "Routing changed while you were reviewing it. Check the latest instructions before publishing.",
  unavailable: "The operation could not be saved. Try again.",
};

const datetime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const quantityFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const money = (pence: number) => gbp(pence / 100);
const time = (value: string | null) => value ? datetime.format(new Date(value)) + " UTC" : "—";
const quantity = (amount: number, unit = "") => quantityFormat.format(amount) + (unit ? " " + unit : "");
const purpose = (value: string) => Object.hasOwn(purposeLabels, value) ? purposeLabels[value as keyof typeof purposeLabels] : value;
const can = (rows: OperationalRecords, operation: Operation) => rows.permissions.actions.includes(operation);
const invoiceStatus = (rows: OperationalRecords, invoice: Invoice) =>
  invoice.matched ? "Matched" : rows.resolutions.some(row => row.invoice_id === invoice.id) ? "Resolved" : "Open discrepancy";

function Text({
  name, label, required = true, max = 150, type = "text", step, min, hint,
}: {
  name: string; label: string; required?: boolean; max?: number; type?: string; step?: string;
  min?: string; hint?: string;
}) {
  return <Field label={label} hint={hint}><input name={name} type={type} required={required} maxLength={max} step={step} min={min} /></Field>;
}

function Notes({ name, label, required = false }: { name: string; label: string; required?: boolean }) {
  return <Field label={label}><textarea name={name} rows={3} maxLength={2000} required={required} /></Field>;
}

function Select({
  name, label, items, required = true,
}: {
  name: string; label: string; items: { id: string; label: string }[]; required?: boolean;
}) {
  return <Field label={label}><select name={name} required={required} defaultValue="">
    <option value="">{required ? "Select an option" : "None"}</option>
    {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
  </select></Field>;
}

function RecordTable({ label, headings, entries, empty }: {
  label: string; headings: string[]; entries: { id: string; cells: ReactNode[] }[]; empty: string;
}) {
  if (!entries.length) return <EmptyState title={empty} />;
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{entries.map(({ id, cells }) => <tr key={id}>
        {cells.map((cell, index) => <td key={headings[index]}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Form({ panel, operation, title, submit, children }: {
  panel: PanelProps; operation: Operation; title: string; submit: string; children: ReactNode;
}) {
  return <Card title={title}>
    <form action={saveOperation.bind(null, panel.projectId, panel.resource, operation)} className="stack">
      <div className="form-grid">{children}</div>
      <div className="actions"><Button type="submit">{submit}</Button></div>
    </form>
  </Card>;
}

function OrderItemFields() {
  return <>
    <Text name="material" label="Material" />
    <Notes name="specification" label="Specification" />
    <Text name="quantity" label="Ordered quantity" type="number" step="0.001" min="0.001" />
    <Text name="unit" label="Unit" max={30} />
    <Text name="unit_price" label="Unit rate (£)" type="number" step="0.01" min="0" />
  </>;
}

function Orders(panel: PanelProps) {
  const { rows } = panel;
  const ordersWithoutLoads = rows.orders.filter(order => !rows.loads.some(load => load.order_id === order.id));
  const itemOrders = new Map(rows.orders.map(order => [order.id, order]));
  const supplierNames = new Map(rows.suppliers.map(row => [row.id, row.name]));
  const acceptedByItem = new Map<string, number>();
  for (const receipt of rows.receipts) {
    acceptedByItem.set(receipt.item_id, (acceptedByItem.get(receipt.item_id) ?? 0) + receipt.accepted_quantity);
  }
  const loadSelections = rows.items.map(item => ({
    id: item.id, label: (itemOrders.get(item.order_id)?.reference ?? "Order") + " · " + item.material,
  }));
  return <>
    <Metrics items={[
      { label: "Purchase orders", value: rows.orders.length },
      { label: "Scheduled loads", value: rows.loads.length },
      { label: "Routing approvals pending", value: rows.loads.filter(load => !load.approved_at).length },
    ]} />
    <Card title="Orders and items">
      <RecordTable label="Purchase orders and items" empty="No purchase orders yet"
        headings={["Order", "Supplier", "Material and specification", "Ordered", "Accepted", "Outstanding", "Unit rate", "Order value"]}
        entries={rows.items.map(item => {
          const order = itemOrders.get(item.order_id);
          const accepted = acceptedByItem.get(item.id) ?? 0;
          return {
            id: item.id,
            cells: [order?.reference, supplierNames.get(order?.supplier_id ?? ""),
              <>{item.material}{item.specification && <p className="subtle">{item.specification}</p>}</>,
              quantity(item.quantity, item.unit), quantity(accepted, item.unit), quantity(item.quantity - accepted, item.unit),
              money(item.unit_rate_pence), money(Math.round(item.quantity * item.unit_rate_pence))],
          };
        })} />
    </Card>
    <Card title="Load schedule">
      <RecordTable label="Load schedule" empty="No loads scheduled"
        headings={["Load", "Order", "Scheduled", "Quantity", "Routing", "Approval"]}
        entries={rows.loads.map(load => ({
          id: load.id, cells: [load.reference, load.order_reference, load.scheduled_for ? time(load.scheduled_for) : formatDate(load.scheduled_date), quantity(load.quantity, load.unit),
            <details key="routing">
              <summary>{load.unloading_location}</summary>
              <p>Entry gate {load.gate}</p>
              {load.site_contact && <p>Site contact {load.site_contact}</p>}
              <p>{load.marshal_instructions}</p>
            </details>, load.approved_at
              ? <Badge tone="positive">Approved</Badge>
              : rows.permissions["site-management"]
                ? <Link href={operationsPath(panel.projectId, "site-management") + "#routing-" + load.id}>Review routing</Link>
                : <Badge tone="warning">Pending approval</Badge>],
        }))} />
    </Card>
    <Card title="Project suppliers">
      <RecordTable label="Project suppliers" headings={["Supplier"]} empty="No project suppliers"
        entries={rows.suppliers.map(supplier => ({ id: supplier.id, cells: [supplier.name] }))} />
    </Card>
    {can(rows, "create_supplier") && <Form panel={panel} operation="create_supplier" title="Add supplier" submit="Save supplier">
      <Text name="name" label="Supplier name" />
    </Form>}
    {can(rows, "create_order") && rows.suppliers.length > 0 && <Form panel={panel} operation="create_order" title="Create purchase order" submit="Save purchase order">
      <Select name="supplier_id" label="Supplier" items={rows.suppliers.map(supplier => ({ id: supplier.id, label: supplier.name }))} />
      <Text name="reference" label="Order reference" max={70} />
      <OrderItemFields />
    </Form>}
    {can(rows, "add_order_item") && ordersWithoutLoads.length > 0 && <Form panel={panel} operation="add_order_item" title="Add another order item" submit="Add order item">
      <Select name="order_id" label="Order" items={ordersWithoutLoads.map(order => ({ id: order.id, label: order.reference }))} />
      <OrderItemFields />
    </Form>}
    {can(rows, "schedule_load") && loadSelections.length > 0 && <Form panel={panel} operation="schedule_load" title="Schedule a vehicle load" submit="Submit routing for approval">
      <Select name="item_id" label="Order item" items={loadSelections} />
      <Text name="reference" label="Load reference" max={70} />
      <Text name="quantity" label="Load quantity" type="number" step="0.001" min="0.001" />
      <Text name="scheduled_date" label="Expected date" type="date" />
    </Form>}
  </>;
}

function Gate(panel: PanelProps) {
  const { rows } = panel;
  const seenLoads = new Set(rows.visits.map(visit => visit.load_id));
  const loadById = new Map(rows.loads.map(load => [load.id, load]));
  const expected = rows.loads.filter(load => load.approved_at && !seenLoads.has(load.id));
  return <>
    <Metrics items={[
      { label: "Expected loads", value: expected.length },
      { label: "Vehicles on site", value: rows.visits.filter(visit => !visit.departed_at).length },
      { label: "Departed visits", value: rows.visits.filter(visit => visit.departed_at).length },
    ]} />
    <Card title="Expected deliveries">
      {!expected.length ? <EmptyState title="No approved loads awaiting arrival" /> : <div className="stack">
        {expected.map(load => <details key={load.id}>
          <summary>{load.reference} · {load.material} · {load.scheduled_for ? time(load.scheduled_for) : formatDate(load.scheduled_date)}</summary>
          <DetailList label={"Routing for " + load.reference} items={[
            { label: "Order", value: load.order_reference }, { label: "Supplier", value: load.supplier_name },
            { label: "Quantity", value: quantity(load.quantity, load.unit) }, { label: "Entry gate", value: load.gate },
            { label: "Unloading location", value: load.unloading_location },
            { label: "Instructions for traffic marshal", value: load.marshal_instructions },
            { label: "Site contact", value: load.site_contact || "—" },
          ]} />
        </details>)}
      </div>}
    </Card>
    {can(rows, "record_arrival") && expected.length > 0 && <Form panel={panel} operation="record_arrival" title="Record expected arrival" submit="Record arrival">
      <Select name="load_id" label="Scheduled load" items={expected.map(load => ({ id: load.id, label: load.reference + " · " + load.unloading_location }))} />
      <Text name="vehicle_plate" label="Vehicle registration" max={16} />
      <Notes name="notes" label="Arrival notes" />
    </Form>}
    {can(rows, "record_arrival") && <Form panel={panel} operation="record_arrival" title="Log unexpected vehicle" submit="Record unexpected arrival">
      <Select name="purpose" label="Operational purpose" items={Object.entries(purposeLabels).map(([id, label]) => ({ id, label }))} />
      <Text name="vehicle_plate" label="Vehicle registration" max={16} />
      <Text name="gate" label="Entry gate" />
      <Notes name="notes" label="Arrival notes" />
    </Form>}
    <Card title="Visit history">
      <RecordTable label="Vehicle visit history" headings={["Vehicle", "Purpose", "Load", "Arrival", "Departure", "Turnaround", "Action"]}
        empty="No vehicle visits recorded" entries={rows.visits.map(visit => {
          const duration = turnaroundMinutes(visit);
          return { id: visit.id, cells: [visit.vehicle_plate, purpose(visit.purpose),
            visit.load_id ? loadById.get(visit.load_id)?.reference : <Badge tone="warning">Unexpected</Badge>,
            time(visit.arrived_at), time(visit.departed_at), duration === null ? "—" : duration + " min",
            !visit.departed_at && can(rows, "record_departure")
              ? <form action={saveOperation.bind(null, panel.projectId, panel.resource, "record_departure")}>
                <input type="hidden" name="visit_id" value={visit.id} /><Button type="submit">Record departure</Button>
              </form>
              : visit.departed_at ? "Departed" : "On site"] };
        })} />
    </Card>
  </>;
}

function Receipts(panel: PanelProps) {
  const { rows } = panel;
  const loadById = new Map(rows.loads.map(load => [load.id, load]));
  const visitById = new Map(rows.visits.map(visit => [visit.id, visit]));
  const receiptsForVisit = new Set(rows.receipts.map(receipt => receipt.visit_id));
  const visits = rows.visits.filter(visit => visit.load_id && !receiptsForVisit.has(visit.id));
  return <>
    <Card title="Receiving queue">
      <RecordTable label="Receiving queue" headings={["Load", "Order", "Material", "Expected quantity", "Status"]} empty="No pending goods receipts"
        entries={rows.loads.filter(load => load.approved_at && !rows.receipts.some(receipt => receipt.load_id === load.id))
          .map(load => ({ id: load.id, cells: [load.reference, load.order_reference, load.material,
            quantity(load.quantity, load.unit), visits.some(visit => visit.load_id === load.id) ? "Arrived" : "Expected"] }))} />
    </Card>
    {can(rows, "record_receipt") && visits.length > 0 && <Form panel={panel} operation="record_receipt" title="Approve goods receipt" submit="Record approved receipt">
      <Select name="visit_id" label="Arrived load" items={visits.map(visit => ({
        id: visit.id, label: (loadById.get(visit.load_id ?? "")?.reference ?? "Load") + " · " + visit.vehicle_plate,
      }))} />
      <Text name="delivered_quantity" label="Delivered quantity" type="number" step="0.001" min="0" />
      <Text name="accepted_quantity" label="Accepted quantity" type="number" step="0.001" min="0" />
      <Text name="rejected_quantity" label="Rejected quantity" type="number" step="0.001" min="0" />
      <Notes name="damage" label="Damage" />
      <Notes name="exception_note" label="Exception reason" />
      <Text name="evidence_reference" label="Delivery note or ticket number" required={false} max={250} />
    </Form>}
    <Card title="Approved receipts">
      {!rows.receipts.length ? <EmptyState title="No approved receipts" /> : <div className="stack">
        {rows.receipts.map(receipt => {
          const load = loadById.get(receipt.load_id);
          const visit = visitById.get(receipt.visit_id);
          return <details key={receipt.id}>
            <summary>{load?.material ?? "Approved receipt"} · {load?.supplier_name} · {quantity(receipt.accepted_quantity, load?.unit)} accepted</summary>
            <DetailList label={"Approved receipt for " + (load?.material ?? "delivery")} items={[
              { label: "Purchase order", value: load?.order_reference },
              { label: "Load", value: load?.reference }, { label: "Vehicle", value: visit?.vehicle_plate },
              { label: "Gate arrival", value: time(visit?.arrived_at ?? null) },
              { label: "Scheduled", value: quantity(receipt.scheduled_quantity, load?.unit) },
              { label: "Delivered", value: quantity(receipt.delivered_quantity, load?.unit) },
              { label: "Accepted", value: quantity(receipt.accepted_quantity, load?.unit) },
              { label: "Rejected", value: quantity(receipt.rejected_quantity, load?.unit) },
              { label: "Shortage", value: quantity(receipt.shortage_quantity, load?.unit) },
              { label: "Damage", value: receipt.damage || "—" },
              { label: "Delivery note or ticket number", value: receipt.evidence_reference || "—" },
              { label: "Exception reason", value: receipt.exception_note || "—" },
            ]} />
          </details>;
        })}
      </div>}
    </Card>
  </>;
}

function Invoices(panel: PanelProps) {
  const { rows, projectId } = panel;
  const recordedReceipts = new Set(rows.invoices.map(invoice => invoice.receipt_id));
  const availableReceipts = rows.receipts.filter(receipt => !recordedReceipts.has(receipt.id));
  return <>
    <Card title="Invoice register">
      <RecordTable label="Supplier invoice register" empty="No supplier invoices"
        headings={["Ordered item", "Supplier", "Invoice reference", "Date", "Order reference", "Delivery note or receipt", "Subtotal", "Status"]}
        entries={rows.invoices.map(invoice => {
          const source = invoiceSource(rows, invoice);
          return { id: invoice.id, cells: [
            <Link key="reference" href={operationsPath(projectId, "reconciliation") + "?record=" + invoice.id}>
              {source.item?.material || source.load?.material || source.supplier?.name || "Supplier invoice"}
            </Link>,
            source.supplier?.name, supplierInvoiceReference(invoice), formatDate(invoice.invoice_date), source.order?.reference,
            source.receipt ? goodsReceiptLabel(source.receipt) : undefined,
            money(invoice.subtotal_pence), <Badge key="status" tone={invoiceStatus(rows, invoice) === "Open discrepancy" ? "warning" : "positive"}>{invoiceStatus(rows, invoice)}</Badge>,
          ] };
        })} />
    </Card>
    {can(rows, "record_invoice") && availableReceipts.length > 0 && <Form panel={panel} operation="record_invoice" title="Enter supplier invoice" submit="Record invoice">
      <Select name="receipt_id" label="Approved goods receipt" items={availableReceipts.map(receipt => {
        const load = rows.loads.find(load => load.id === receipt.load_id);
        const item = rows.items.find(item => item.id === receipt.item_id);
        return {
          id: receipt.id,
          label: [item?.material || load?.material || "Approved receipt", load?.supplier_name,
            goodsReceiptLabel(receipt), load?.order_reference].filter(Boolean).join(" · "),
        };
      })} />
      <Text name="reference" label="Supplier invoice reference" max={70} />
      <Text name="invoice_date" label="Invoice date" type="date" />
      <Text name="quantity" label="Invoiced quantity" type="number" step="0.001" min="0.001" />
      <Text name="unit_price" label="Invoiced unit rate (£)" type="number" step="0.01" min="0" />
    </Form>}
    {can(rows, "record_invoice") && availableReceipts.length === 0 && <Notice title="No approved receipts awaiting an invoice" />}
  </>;
}

function Reconciliation({ panel, record }: { panel: PanelProps; record?: string }) {
  const { rows, projectId } = panel;
  const selected = record ? rows.invoices.find(invoice => invoice.id === record) : undefined;
  const invoices = selected ? [selected] : rows.invoices;
  if (!invoices.length) return <Card title="Three-way matching"><EmptyState title="No invoices to reconcile" /></Card>;
  return <>
    <div className="actions"><Link className="button button-secondary" href={operationsPath(projectId, "invoices")}>Invoice register</Link>
      {selected && <Link className="button button-secondary" href={operationsPath(projectId, "reconciliation")}>All invoices</Link>}
    </div>
    {invoices.map(invoice => {
      const { supplier, order, item, load, visit, receipt, resolution } = invoiceSource(rows, invoice);
      const unit = item?.unit;
      const status = invoiceStatus(rows, invoice);
      const material = item?.material || load?.material;
      const supplierReference = supplierInvoiceReference(invoice);
      return <Card key={invoice.id} title={material || supplier?.name || "Supplier invoice"} subtitle={material ? supplier?.name : undefined}
        action={<Badge tone={status === "Open discrepancy" ? "warning" : "positive"}>{status}</Badge>}>
        <div className="stack">
          <Metrics items={[
            { label: "Accepted value", value: money(invoice.accepted_value_pence) },
            { label: "Invoiced subtotal", value: money(invoice.subtotal_pence) },
            { label: "Variance", value: money(invoice.variance_pence) },
          ]} />
          <DetailList label={supplierReference ? "Source records for " + supplierReference : "Source records"} items={[
            { label: "Ordered item", value: material },
            { label: "Purchase order reference", value: order?.reference },
            { label: "Ordered quantity", value: item && quantity(item.quantity, unit) },
            { label: "Schedule reference", value: load?.reference },
            { label: "Scheduled quantity", value: load && quantity(load.quantity, unit) },
            { label: "Gate visit", value: visit && visit.vehicle_plate + " · " + time(visit.arrived_at) },
            { label: "Delivery note or receipt", value: receipt ? goodsReceiptLabel(receipt) : undefined },
            { label: "Accepted quantity", value: quantity(invoice.accepted_quantity, unit) },
            { label: "Ordered unit rate", value: money(invoice.ordered_unit_rate_pence) },
            { label: "Supplier invoice reference", value: supplierReference },
            { label: "Invoiced quantity", value: quantity(invoice.quantity, unit) },
            { label: "Invoiced unit rate", value: money(invoice.unit_rate_pence) },
          ]} />
          {resolution && <Notice title={resolution.decision === "supplier_credit" ? "Supplier credit recorded" : "Variance accepted"} tone="positive">
            <p>{resolution.details}</p>
            {resolution.credit_pence > 0 && <p>Credit {money(resolution.credit_pence)}</p>}
          </Notice>}
          {status === "Open discrepancy" && can(rows, "resolve_invoice") &&
            <Form panel={panel} operation="resolve_invoice" title="Record discrepancy resolution" submit="Save resolution">
              <input name="invoice_id" type="hidden" value={invoice.id} />
              <Select name="decision" label="Decision" items={[
                ...(invoice.variance_pence > 0 ? [{ id: "supplier_credit", label: "Record supplier credit" }] : []),
                { id: "accepted_variance", label: "Accept variance" },
              ]} />
              <Text name="credit" label="Supplier credit (£)" required={false} type="number" step="0.01" min="0" />
              <Notes name="details" label="Resolution note" required />
            </Form>}
        </div>
      </Card>;
    })}
  </>;
}

export async function SaasOperations({ projectId, resource: requested = "orders", query }: OperationsProps) {
  const resource = operationalResource(requested);
  if (!resource) notFound();
  const { client } = await requireUser();
  let rows: OperationalRecords | null;
  try {
    rows = await readOperationalRecords(client, projectId, resource);
  } catch {
    return <div className="stack"><PageTitle title={resourceTitles[resource]} />
      <Notice tone="negative" title="Project records are temporarily unavailable" /></div>;
  }
  if (!rows) notFound();
  const panel = { projectId, resource, rows };
  const path = operationsPath(projectId, resource);
  const saved = query?.saved && Object.hasOwn(goodMessages, query.saved) ? goodMessages[query.saved as Operation] : undefined;
  const error = query?.error && Object.hasOwn(problemMessages, query.error) ? problemMessages[query.error] : undefined;
  return <div className="stack">
    <PageTitle title={resourceTitles[resource]} action={<a href={path + "/export"} className="button button-secondary">Export CSV</a>} />
    {!rows.permissions.project_writable && <Notice title="Read-only project">Historical records and CSV exports are available to authorised roles.</Notice>}
    {saved && <Notice title={saved} tone="positive" />}
    {error && <Notice title="Unable to save this record" tone="negative">{error}</Notice>}
    {resource === "orders" ? <Orders {...panel} /> : resource === "gate" ? <Gate {...panel} /> : resource === "receipts" ? <Receipts {...panel} />
      : resource === "invoices" ? <Invoices {...panel} /> : <Reconciliation panel={panel} record={query?.record} />}
  </div>;
}
