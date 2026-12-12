import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Records } from "@/app/owner/_ui";
import { Badge, Button, Card, DetailList, EmptyState, Field, Metrics, Notice, PageTitle } from "@/components/ui";
import { formatDate, gbp } from "@/lib/calculations";
import { requireUser } from "@/lib/saas/access";
import { orderActivityLabels } from "@/lib/saas/order-activity";
import type { AllocationWorkspace } from "./saas-bulk-allocation/model";
import { saveOperation } from "./saas-operations-actions";
import { latestPublishedRouting, orderLineFulfilment, rankedRoutingSuggestions } from "./saas-procurement-data";
import {
  goodsReceiptNumber, operationsPath, readOperationalRecords, type Load, type OperationalRecords, type OperationalResource, type Operation,
} from "./saas-operations-data";
import { RoutingApprovalForm, type RoutingDraft } from "./saas-routing-approval";

type Query = { error?: string; saved?: string };
type PageProps = { projectId: string; query?: Query };
type PageScope = { projectId: string; resource: OperationalResource };
type FormProps = PageScope & { operation: Operation; submit: string; children: ReactNode };

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const formatter = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const dateAndTime = (value: string) => dateTime.format(new Date(value));
const amount = (quantity: number, unit?: string) => formatter.format(quantity) + (unit ? " " + unit : "");
const arrival = (load: Load) => formatDate(load.scheduled_date);
const can = (rows: OperationalRecords, action: Operation) => rows.permissions.actions.includes(action);
const displayLine = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

const success: Partial<Record<Operation, string>> = {
  create_supplier: "Supplier saved",
  create_order: "Purchase order saved",
  add_order_item: "Order item saved",
  schedule_load: "Schedule saved for Site Management",
  approve_load: "Routing published to the gate",
  revise_load_routing: "Revised routing published to the gate",
  record_receipt: "Receipt approved",
};
const errors: Record<string, string> = {
  permission: "This change is unavailable to your project role or subscription.",
  duplicate: "A record with this reference or source already exists.",
  invalid: "Check the selected record and required details, then try again.",
  "routing-conflict": "Routing changed while you were reviewing it. Check the latest instructions before publishing.",
  unavailable: "The change could not be saved. Try again.",
};

function Feedback({ records, query }: { records: OperationalRecords; query?: Query }) {
  const message = query?.saved && Object.hasOwn(success, query.saved) ? success[query.saved as Operation] : null;
  const error = query?.error && Object.hasOwn(errors, query.error) ? errors[query.error] : null;
  return <>
    {!records.permissions.project_writable && <Notice title="Read-only project">Authorised users can view historical records.</Notice>}
    {message && <Notice title={message} tone="positive" />}
    {error && <Notice title="Change not saved" tone="negative">{error}</Notice>}
  </>;
}

function Text({ name, label, optional, max = 150, type = "text", defaultValue }: {
  name: string; label: string; optional?: boolean; max?: number; type?: string; defaultValue?: string;
}) {
  return <Field label={label}><input name={name} type={type} required={!optional} maxLength={max} defaultValue={defaultValue} /></Field>;
}

function Pick({ name, label, items }: { name: string; label: string; items: { id: string; label: string }[] }) {
  return <Field label={label}><select name={name} required defaultValue="">
    <option value="" disabled>Select an option</option>
    {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
  </select></Field>;
}

function Quantity({ label, name, positive = false }: { label: string; name: string; positive?: boolean }) {
  return <Field label={label}><input name={name} type="number" step="0.001" min={positive ? "0.001" : "0"} required /></Field>;
}

function Notes({ label, name }: { label: string; name: string }) {
  return <Field label={label}><textarea name={name} rows={3} maxLength={2000} /></Field>;
}

function WorkForm({ projectId, resource, operation, submit, children }: FormProps) {
  return <form action={saveOperation.bind(null, projectId, resource, operation)} className="stack">
    <div className="form-grid">{children}</div>
    <div className="actions"><Button type="submit">{submit}</Button></div>
  </form>;
}

function OrderLineFields() {
  return <>
    <Text name="material" label="Material, equipment or service" />
    <Notes name="specification" label="Specification or scope" />
    <Quantity name="quantity" label="Ordered quantity" positive />
    <Text name="unit" label="Unit" max={30} />
    <Field label="Unit rate (£)"><input name="unit_price" type="number" min="0" step="0.01" required /></Field>
  </>;
}

export async function SaasProcurement({ projectId, query }: PageProps) {
  const scope: PageScope = { projectId, resource: "orders" };
  const { client } = await requireUser();
  let rows: OperationalRecords | null;
  try {
    rows = await readOperationalRecords(client, projectId, scope.resource);
  } catch {
    return <><PageTitle title="Purchase orders" /><Notice title="Purchase orders are temporarily unavailable." tone="negative" /></>;
  }
  if (!rows) notFound();

  const rowsByOrder = new Map<string, typeof rows.items>();
  for (const item of rows.items) {
    if (!rowsByOrder.has(item.order_id)) rowsByOrder.set(item.order_id, []);
    rowsByOrder.get(item.order_id)?.push(item);
  }
  const loadsByOrder = new Map<string, Load[]>();
  for (const load of rows.loads) {
    if (!loadsByOrder.has(load.order_id)) loadsByOrder.set(load.order_id, []);
    loadsByOrder.get(load.order_id)?.push(load);
  }
  const lineFulfilment = orderLineFulfilment(rows.items, rows.loads, rows.receipts);
  const itemsToSchedule = rows.items.filter(item => (lineFulfilment.get(item.id)?.toSchedule ?? 0) > 0);
  const supplierName = new Map(rows.suppliers.map(supplier => [supplier.id, supplier.name]));
  const orderById = new Map(rows.orders.map(order => [order.id, order]));
  const unscheduled = rows.orders.filter(order => !loadsByOrder.has(order.id));
  const orderTitle = (order: OperationalRecords["orders"][number]) => {
    const names = [...new Set(rowsByOrder.get(order.id)?.map(item => item.material) ?? [])];
    const activity = orderActivityLabels[order.activity_type];
    const orderedItem = names.slice(0, 2).join(", ") + (names.length > 2 ? ` + ${names.length - 2} more` : "");
    return displayLine(orderedItem, supplierName.get(order.supplier_id), activity);
  };

  return <>
    <PageTitle title="Purchase orders" action={<a className="button button-secondary" href={operationsPath(projectId, "orders") + "/export"}>Export orders</a>} />
    <Feedback records={rows} query={query} />
    <Metrics items={[
      { label: "Purchase orders", value: rows.orders.length },
      { label: "Schedules", value: rows.loads.length },
      { label: "Awaiting routing", value: rows.loads.filter(load => !load.approved_at).length },
    ]} />

    <Card title="Orders and schedules">
      {!rows.orders.length ? <EmptyState title="No purchase orders yet" /> : <div className="stack">
        {rows.orders.map(order => {
          const loads = loadsByOrder.get(order.id) ?? [];
          const items = rowsByOrder.get(order.id) ?? [];
          return <details key={order.id}>
            <summary>{orderTitle(order)}</summary>
            <div className="stack pt-3">
              <DetailList label="Purchase order details" items={[{ label: "Purchase order number", value: order.reference }]} />
              {items.map(item => {
                const progress = lineFulfilment.get(item.id);
                return <DetailList key={item.id} label={item.material} items={[
                  { label: "Description", value: item.material },
                  { label: "Specification or scope", value: item.specification || "—" },
                  { label: "Ordered", value: amount(item.quantity, item.unit) },
                  { label: "Accepted", value: amount(progress?.received ?? 0, item.unit) },
                  { label: "Outstanding fulfilment", value: amount(progress?.remaining ?? item.quantity, item.unit) },
                  { label: "Scheduled and awaiting receipt", value: amount(progress?.awaiting ?? 0, item.unit) },
                  { label: "Available to schedule", value: amount(progress?.toSchedule ?? item.quantity, item.unit) },
                  { label: "Unit rate", value: gbp(item.unit_rate_pence / 100) },
                ]} />;
              })}
              {loads.length ? <div className="stack">
                <h3>Schedules</h3>
                {loads.map(load => <DetailList key={load.id} label={"Schedule " + load.reference} items={[
                  { label: "Ordered item", value: load.material },
                  { label: "Expected arrival", value: arrival(load) },
                  { label: "Quantity", value: amount(load.quantity, load.unit) },
                  { label: "Expected driver", value: load.driver_name },
                  { label: "Expected vehicle", value: load.vehicle_registration },
                  { label: "Routing", value: load.approved_at
                    ? <Badge tone="positive">Published</Badge>
                    : <Badge tone="warning">Awaiting Site Management</Badge> },
                  ...(load.approved_at ? [{ label: "Unloading or work location", value: load.unloading_location }] : []),
                  { label: "Schedule reference", value: load.reference },
                ]} />)}
              </div> : <p className="subtle">No schedules on this order.</p>}
            </div>
          </details>;
        })}
      </div>}
    </Card>

    {can(rows, "create_order") && rows.suppliers.length > 0 && <Card title="Create purchase order">
      <WorkForm {...scope} operation="create_order" submit="Save purchase order">
        <Text name="reference" label="Purchase order number" max={70} />
        <Pick name="supplier_id" label="Supplier" items={rows.suppliers.map(supplier => ({ id: supplier.id, label: supplier.name }))} />
        <Pick name="activity_type" label="Order activity" items={Object.entries(orderActivityLabels).map(([id, label]) => ({ id, label }))} />
        <OrderLineFields />
      </WorkForm>
    </Card>}

    {can(rows, "add_order_item") && unscheduled.length > 0 && <Card title="Add an order item">
      <WorkForm {...scope} operation="add_order_item" submit="Save order item">
        <Pick name="order_id" label="Purchase order" items={unscheduled.map(order => ({ id: order.id, label: displayLine(orderTitle(order), order.reference) }))} />
        <OrderLineFields />
      </WorkForm>
    </Card>}

    {can(rows, "schedule_load") && itemsToSchedule.length > 0 && <Card title="Schedule an ordered activity">
      <WorkForm {...scope} operation="schedule_load" submit="Send schedule to Site Management">
        <Pick name="item_id" label="Order item" items={itemsToSchedule.map(item => {
          const order = orderById.get(item.order_id);
          return { id: item.id, label: displayLine(item.material, order && supplierName.get(order.supplier_id),
            amount(lineFulfilment.get(item.id)?.toSchedule ?? 0, item.unit) + " available", order?.reference) };
        })} />
        <Text name="reference" label="Schedule reference" max={70} />
        <Quantity name="quantity" label="Scheduled quantity" positive />
        <Text name="scheduled_date" label="Expected date" type="date" />
        <Text name="driver_name" label="Expected driver (optional)" max={120} optional />
        <Text name="vehicle_registration" label="Expected vehicle registration (optional)" max={16} optional />
      </WorkForm>
    </Card>}

    <Card title="Suppliers">
      <div className="stack">
        <Records caption="Project suppliers" columns={["Supplier"]}
          rows={rows.suppliers.map(supplier => ({ id: supplier.id, cells: [supplier.name] }))}
          empty="No project suppliers" />
        {can(rows, "create_supplier") && <WorkForm {...scope} operation="create_supplier" submit="Save supplier">
          <Text name="name" label="Supplier name" />
        </WorkForm>}
      </div>
    </Card>
  </>;
}

export async function SaasSiteManagement({ projectId, query }: PageProps) {
  const scope: PageScope = { projectId, resource: "site-management" };
  const { client } = await requireUser();
  let rows: OperationalRecords | null;
  const bulkWorkspace = client.rpc("bulk_routing_workspace", { p_project_id: projectId });
  try {
    rows = await readOperationalRecords(client, projectId, scope.resource);
  } catch {
    return <><PageTitle title="Site Management" /><Notice title="Site Management is temporarily unavailable." tone="negative" /></>;
  }
  if (!rows) notFound();
  const { data: allocations } = await bulkWorkspace;
  const bulkLoadIds = new Set((allocations as AllocationWorkspace | null)?.portions.map(portion => portion.load_id) ?? []);

  const loadById = new Map(rows.loads.map(load => [load.id, load]));
  const approvedRouting = latestPublishedRouting(rows.routeVersions);
  const authors = new Map(rows.authors.map(author => [author.user_id, author.full_name]));
  const author = (id: string | null) => id ? authors.get(id) ?? "Name unavailable" : "—";
  const visitById = new Map(rows.visits.map(visit => [visit.id, visit]));
  const received = new Set(rows.receipts.map(receipt => receipt.load_id));
  const pendingReceipt = rows.visitLoads.flatMap(assignment => {
    const visit = visitById.get(assignment.visit_id);
    const load = loadById.get(assignment.load_id);
    return visit && load && !received.has(load.id) ? [{ visit, load }] : [];
  });
  const pendingRouting = rows.loads.filter(load => !load.approved_at && !bulkLoadIds.has(load.id))
    .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date) || a.reference.localeCompare(b.reference));
  const today = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "Europe/London" }).format(new Date());

  function routingEditor(load: Load, operation: "approve_load" | "revise_load_routing") {
    if (!rows || !can(rows, operation)) return null;
    const current = approvedRouting.get(load.id);
    if (operation === "revise_load_routing" && !current) return null;
    const initial: RoutingDraft = {
      gate: current?.gate ?? load.gate ?? "", unloading_location: current?.unloading_location ?? load.unloading_location ?? "",
      marshal_instructions: current?.marshal_instructions ?? load.marshal_instructions ?? "", site_contact: current?.site_contact ?? load.site_contact,
    };
    return <RoutingApprovalForm key={load.id + ":" + operation}
      action={saveOperation.bind(null, projectId, "site-management", operation)}
      loadId={load.id} initial={initial} version={current?.version ?? 0}
      suggestions={rankedRoutingSuggestions(load, loadById, approvedRouting)}
      published={operation === "revise_load_routing"} />;
  }

  return <>
    <PageTitle title="Site Management"
      action={<div className="actions">
        <a className="button button-secondary" href={operationsPath(projectId, "site-management") + "/export"}>Export receipts</a>
        <a className="button button-secondary" href={"/app/projects/" + projectId + "/allocation"}>Bulk routing</a>
      </div>} />
    <Feedback records={rows} query={query} />
    <Metrics items={[
      { label: "Awaiting routing", value: pendingRouting.length },
      { label: "Lines awaiting receipt", value: pendingReceipt.length },
      { label: "Approved receipts", value: rows.receipts.length },
    ]} />

    <Card title="Routing approvals">
      {!pendingRouting.length ? <EmptyState title="No schedules awaiting routing" /> : <div className="stack">
        {pendingRouting.map(load => <details key={load.id} id={"routing-" + load.id}>
          <summary>{displayLine(load.material, load.supplier_name, arrival(load))}
            {load.scheduled_date <= today && <> · <Badge tone="warning">{load.scheduled_date === today ? "Due today" : "Past expected date"}</Badge></>}
          </summary>
          <div className="stack pt-3">
            <DetailList label={"Schedule " + load.reference} items={[
              { label: "Activity", value: orderActivityLabels[load.activity_type] },
              { label: "Supplier", value: load.supplier_name },
              { label: "Scheduled quantity", value: amount(load.quantity, load.unit) },
              { label: "Expected driver", value: load.driver_name },
              { label: "Expected vehicle", value: load.vehicle_registration },
              { label: "Scheduled by", value: author(load.created_by) },
              { label: "Purchase order number", value: load.order_reference },
              { label: "Schedule reference", value: load.reference },
            ]} />
            {routingEditor(load, "approve_load")}
          </div>
        </details>)}
      </div>}
    </Card>

    <Card title="Published routing">
      {!rows.loads.some(load => load.approved_at) ? <EmptyState title="No routing published" /> : <div className="stack">
        {rows.loads.flatMap(load => load.approved_at ? [<details key={load.id}>
          <summary>{displayLine(load.material, load.supplier_name, load.unloading_location)}</summary>
          <div className="stack pt-3">
            <DetailList label={"Published routing for " + load.reference} items={[
              { label: "Entry gate", value: load.gate },
              { label: "Instructions for Traffic Marshal", value: load.marshal_instructions },
              { label: "Site contact", value: load.site_contact || "—" },
              { label: "Published by", value: author(load.approved_by) },
              { label: "Published at", value: dateAndTime(load.approved_at) },
              { label: "Purchase order number", value: load.order_reference },
              { label: "Schedule reference", value: load.reference },
            ]} />
            {rows.routeVersions.filter(version => version.load_id === load.id && version.version !== approvedRouting.get(load.id)?.version).map(version => <details key={version.id}>
              <summary>Version {version.version} · {dateAndTime(version.published_at)}</summary>
              <DetailList label={"Published routing version " + version.version} items={[
                { label: "Published by", value: author(version.published_by) },
                { label: "Entry gate", value: version.gate },
                { label: "Unloading or work location", value: version.unloading_location },
                { label: "Instructions for Traffic Marshal", value: version.marshal_instructions },
                { label: "Site contact", value: version.site_contact || "—" },
              ]} />
            </details>)}
            {can(rows, "revise_load_routing") && <details>
              <summary>Edit published routing</summary>
              {routingEditor(load, "revise_load_routing")}
            </details>}
          </div>
        </details>] : [])}
      </div>}
    </Card>

    <Card title="Receipt approvals">
      {!pendingReceipt.length ? <EmptyState title="No arrivals awaiting receipt" /> : <div className="stack">
        {pendingReceipt.map(({ visit, load }) => <details key={load.id}>
          <summary>{displayLine(load.material, load.supplier_name, visit.vehicle_plate)}</summary>
          <div className="stack pt-3">
            <DetailList label={"Arrival for " + visit.vehicle_plate} items={[
              { label: "Scheduled quantity", value: amount(load.quantity, load.unit) },
              { label: "Arrival recorded", value: dateAndTime(visit.arrived_at) },
              { label: "Location", value: load.unloading_location },
              { label: "Vehicle registration", value: visit.vehicle_plate },
              { label: "Purchase order number", value: load.order_reference },
              { label: "Schedule reference", value: load.reference },
            ]} />
            {can(rows, "record_receipt") && <WorkForm {...scope} operation="record_receipt" submit="Approve receipt">
              <input type="hidden" name="visit_id" value={visit.id} />
              <input type="hidden" name="load_id" value={load.id} />
              <Quantity name="delivered_quantity" label="Delivered or completed quantity" />
              <Quantity name="accepted_quantity" label="Accepted quantity" />
              <Quantity name="rejected_quantity" label="Rejected quantity" />
              <Notes name="damage" label="Damage or quality issue" />
              <Notes name="exception_note" label="Shortage or exception reason" />
              <Text name="evidence_reference" label="Delivery note or ticket number" max={250} optional defaultValue={visit.evidence_reference} />
            </WorkForm>}
          </div>
        </details>)}
      </div>}
    </Card>

    <Card title="Approved receipts">
      {!rows.receipts.length ? <EmptyState title="No receipts approved" /> : <div className="stack">
        {rows.receipts.map(receipt => {
          const load = loadById.get(receipt.load_id);
          const receiptNumber = goodsReceiptNumber(receipt);
          return <details key={receipt.id}>
            <summary>{displayLine(load?.material || "Approved receipt", load?.supplier_name, amount(receipt.accepted_quantity, load?.unit) + " accepted")}</summary>
            <DetailList label={"Approved receipt for " + (load?.material || "delivery")} items={[
              { label: "Delivered or completed", value: amount(receipt.delivered_quantity, load?.unit) },
              { label: "Accepted", value: amount(receipt.accepted_quantity, load?.unit) },
              { label: "Rejected", value: amount(receipt.rejected_quantity, load?.unit) },
              { label: "Shortage", value: amount(receipt.shortage_quantity, load?.unit) },
              { label: "Damage or quality issue", value: receipt.damage || "—" },
              { label: "Exception reason", value: receipt.exception_note || "—" },
              { label: "Delivery note or ticket number", value: receipt.evidence_reference || "—" },
              { label: "Approved by", value: author(receipt.approved_by) },
              { label: "Approved at", value: dateAndTime(receipt.approved_at) },
              { label: "Vehicle registration", value: visitById.get(receipt.visit_id)?.vehicle_plate },
              { label: "Schedule reference", value: load?.reference },
              { label: "Purchase order number", value: load?.order_reference },
              ...(receiptNumber ? [{ label: "Goods receipt number", value: receiptNumber }] : []),
            ]} />
          </details>;
        })}
      </div>}
    </Card>
  </>;
}
