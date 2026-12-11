"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState, Field,
  Metrics, Notice, PageTitle,
} from "@/components/ui";
import { DEMO_DATE, formatDate, gbp, newId, orderValue, purposeLabels, turnaround, useDemo } from "@/lib/demo";
import type { Delivery, DemoData, OrderItem, PurchaseOrder, Purpose, Role, Supplier, VehicleVisit } from "@/lib/models";

const procurement = "/demo/procurement";
const gate = "/demo/traffic-marshal";
const site = "/demo/site-manager";
const operationsPurposes: Purpose[] = ["material-delivery", "material-collection", "plant-delivery", "plant-collection", "service"];

function page(base: string, view: string, id?: string) {
  return base + "/" + view + (id ? "?id=" + encodeURIComponent(id) : "");
}

function value(form: FormData, name: string) {
  return String(form.get(name) ?? "").trim();
}

function selectRecord<T extends { id: string }>(records: T[], id: string | null) {
  return id ? records.find((record) => record.id === id) : records[0];
}

function nextNumber(references: string[], prefix: string, initial: number, width = 4) {
  const greatest = references.reduce((max, reference) => {
    if (!reference.startsWith(prefix + "-")) return max;
    const number = Number(reference.slice(prefix.length + 1));
    return Number.isInteger(number) ? Math.max(max, number) : max;
  }, initial - 1);
  return prefix + "-" + String(greatest + 1).padStart(width, "0");
}

function time(value: string) {
  const clock = value.match(/T(\d{2}:\d{2})/);
  return clock?.[1] ?? "—";
}

function when(value: string) {
  return formatDate(value) + (value.includes("T") ? " · " + time(value) : "");
}

function quantity(value: number, unit = "t") {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 3 }) + " " + unit;
}

function loadUnit(data: DemoData, load: Delivery) {
  const item = data.orders.find((order) => order.id === load.orderId)?.items.find((line) => line.id === load.itemId);
  return item?.unit ?? (load.purpose.startsWith("plant") ? "unit" : "t");
}

function registration(value: string) {
  const plate = value.trim().toUpperCase().replace(/\s+/g, " ");
  if (!/^[A-Z0-9][A-Z0-9 -]{1,13}[A-Z0-9]$/.test(plate)) {
    throw new Error("Enter a valid vehicle registration.");
  }
  return plate;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "The demonstration could not save this change.";
}

function orderProgress(data: DemoData, order: PurchaseOrder) {
  const loads = data.deliveries.filter((load) => load.projectId === order.projectId && load.orderId === order.id);
  const receipts = data.receipts.filter((receipt) => receipt.projectId === order.projectId && loads.some((load) => load.id === receipt.deliveryId));
  const item = order.items[0];
  const accepted = receipts.reduce((total, receipt) => total + receipt.accepted, 0);
  const shortage = receipts.reduce((total, receipt) => total + receipt.shortage, 0);
  const expected = loads.filter((load) => load.status === "expected");
  const scheduled = expected.reduce((total, load) => total + load.quantity, 0);
  const ordered = order.items.reduce((total, item) => total + item.quantity, 0);
  const unit = new Set(order.items.map((line) => line.unit)).size > 1 ? "mixed units" : item?.unit ?? "t";
  let status = "Unscheduled";
  if (order.status === "draft") status = "Draft";
  else if (order.status === "completed" || (ordered > 0 && accepted >= ordered)) status = "Completed";
  else if (accepted > 0) status = "Part received";
  else if (loads.some((load) => load.routing === "pending")) status = "Awaiting routing";
  else if (loads.length) status = "Scheduled";
  return { loads, receipts, accepted, shortage, scheduled, status, unit, ordered, expected, balance: Math.max(ordered - accepted, 0) };
}

function OrderStatus({ status }: { status: string }) {
  return <Badge tone={status === "Completed" ? "positive" : status === "Awaiting routing" ? "warning" : "neutral"}>{status}</Badge>;
}

function Missing({ title, base, view, label }: { title: string; base: string; view: string; label: string }) {
  return (
    <>
      <PageTitle title={title} />
      <Card>
        <EmptyState title="Record unavailable" action={<ActionLink href={page(base, view)}>{label}</ActionLink>} />
      </Card>
    </>
  );
}

function SubmitError({ error }: { error: string }) {
  return error ? <Notice title="Unable to save" tone="negative">{error}</Notice> : null;
}

function ProcurementFeature({ view, id }: { view: string; id: string | null }) {
  const { data, projectId } = useDemo();
  const project = data.projects.find((entry) => entry.id === projectId);
  const orders = data.orders.filter((order) => order.projectId === projectId);
  const suppliers = data.suppliers.filter((supplier) => supplier.companyId === project?.companyId);
  if (!project) return <Missing title="Orders" base="/demo/main-manager" view="dashboard" label="Projects" />;

  if (view === "suppliers") return <SupplierDirectory suppliers={suppliers} />;
  if (view === "supplierNew") return <SupplierForm projectId={project.id} />;
  if (view === "supplier" || view === "supplierSaved") {
    const supplier = selectRecord(suppliers, id);
    if (!supplier) return <Missing title="Supplier" base={procurement} view="suppliers" label="Go to suppliers" />;
    return <SupplierDetails supplier={supplier} orders={orders} saved={view === "supplierSaved"} />;
  }
  if (view === "newOrder" || view === "new" || view === "create") {
    return <OrderForm projectId={project.id} suppliers={suppliers} />;
  }
  if (["orderDetail", "order", "schedule", "routing", "routeTwo", "scheduled", "loadNew"].includes(view)) {
    const order = selectRecord(orders, id);
    if (!order) return <Missing title="Purchase order" base={procurement} view="orders" label="Go to purchase orders" />;
    if (["schedule", "routing", "routeTwo", "scheduled", "loadNew"].includes(view)) {
      return <OrderSchedule key={order.id} order={order} expanded={view === "loadNew"} saved={view === "scheduled"} />;
    }
    return <OrderDetails order={order} />;
  }
  return <OrderDirectory mode={view === "completed" ? "completed" : view === "outstanding" ? "outstanding" : "all"} orders={orders} />;
}

function OrderDirectory({ mode, orders }: { mode: "all" | "outstanding" | "completed"; orders: PurchaseOrder[] }) {
  const { data } = useDemo();
  const [status, setStatus] = useState("");
  const stats = orders.map((order) => ({
    order,
    ...orderProgress(data, order),
    supplier: data.suppliers.find((supplier) => supplier.id === order.supplierId)?.name ?? "—",
  }));
  const rows = stats.filter((row) => (mode === "completed" ? row.status === "Completed" : mode === "outstanding" ? row.status !== "Completed" : true) && (!status || row.status === status));
  const title = mode === "completed" ? "Completed orders" : mode === "outstanding" ? "Outstanding orders" : "Orders";
  return (
    <div className="stack">
      <PageTitle title={title} action={<ActionLink href={page(procurement, "newOrder")}>New order</ActionLink>} />
      <Metrics items={[
        { label: "Open orders", value: stats.filter((row) => row.status !== "Completed").length },
        { label: "Scheduled loads", value: stats.reduce((total, row) => total + row.expected.length, 0) },
        { label: "Delivery exceptions", value: stats.reduce((total, row) => total + row.receipts.filter((receipt) => receipt.status === "exception").length, 0) },
      ]} />
      <Card title={mode === "outstanding" ? "Open commitments" : undefined}>
        <div className="toolbar">
          <Field label="Status">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {["Draft", "Unscheduled", "Awaiting routing", "Scheduled", "Part received", "Completed"].map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
        </div>
        <DataTable
          label="Purchase orders"
          rows={rows}
          rowKey={(row) => row.order.id}
          placeholder="Search orders"
          empty={mode === "completed" ? "No matching completed orders." : "No matching orders."}
          columns={[
            { key: "reference", label: "Order", minWidth: "6.5rem", wrap: "nowrap", sortValue: (row) => row.order.reference, render: (row) => <ActionLink href={page(procurement, "orderDetail", row.order.id)} variant="ghost">{row.order.reference}</ActionLink> },
            { key: "supplier", label: "Supplier", minWidth: "13rem", wrap: "words", sortValue: (row) => row.supplier, render: (row) => row.supplier },
            { key: "total", label: "Order value", minWidth: "7rem", wrap: "nowrap", sortValue: (row) => orderValue(row.order), render: (row) => gbp(orderValue(row.order)) },
            { key: "balance", label: "Outstanding", minWidth: "8rem", wrap: "nowrap", sortValue: (row) => row.balance, render: (row) => quantity(row.balance, row.unit) },
            { key: "status", label: "Status", minWidth: "9rem", wrap: "nowrap", sortValue: (row) => row.status, render: (row) => <OrderStatus status={row.status} /> },
          ]}
        />
      </Card>
      {mode === "outstanding" && <Card title="Scheduled balances">
        <DataTable label="Scheduled balances" rows={rows} rowKey={(row) => row.order.id} columns={[
          { key: "order", label: "Order", minWidth: "6.5rem", wrap: "nowrap", render: (row) => row.order.reference },
          { key: "accepted", label: "Accepted", wrap: "nowrap", sortValue: (row) => row.accepted, render: (row) => quantity(row.accepted, row.unit) },
          { key: "scheduled", label: "Scheduled to arrive", minWidth: "9.5rem", wrap: "nowrap", sortValue: (row) => row.scheduled, render: (row) => quantity(row.scheduled, row.unit) },
          { key: "shortage", label: "Shortage", wrap: "nowrap", sortValue: (row) => row.shortage, render: (row) => quantity(row.shortage, row.unit) },
        ]} />
      </Card>}
    </div>
  );
}

function OrderForm({ projectId, suppliers }: { projectId: string; suppliers: Supplier[] }) {
  const { data, update } = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const [lines, setLines] = useState([0]);
  const [amounts, setAmounts] = useState<Record<number, { quantity?: number; unitPrice?: number }>>({});
  const defaultReference = nextNumber(data.orders.map((order) => order.reference), "PO", 1042);
  const subtotal = lines.reduce((total, line) => total + (amounts[line]?.quantity ?? 0) * (amounts[line]?.unitPrice ?? 0), 0);
  function calculate(line: number, key: "quantity" | "unitPrice", raw: string) {
    const amount = Number(raw);
    setAmounts((previous) => ({ ...previous, [line]: { ...previous[line], [key]: Number.isFinite(amount) ? amount : 0 } }));
  }
  function removeLine(line: number) {
    setLines((previous) => previous.filter((key) => key !== line));
    setAmounts((previous) => {
      const remaining = { ...previous };
      delete remaining[line];
      return remaining;
    });
  }
  if (!suppliers.length) {
    return <><PageTitle title="New order" /><Card><EmptyState title="A supplier is required" action={<ActionLink href={page(procurement, "supplierNew")}>Add supplier</ActionLink>} /></Card></>;
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("po");
    try {
      const reference = value(form, "reference").toUpperCase();
      const supplierId = value(form, "supplier");
      const items: OrderItem[] = lines.map((line) => ({
        id: newId("item"),
        material: value(form, "material-" + line),
        specification: value(form, "specification-" + line),
        quantity: Number(value(form, "quantity-" + line)),
        unit: value(form, "unit-" + line),
        unitPrice: Number(value(form, "unitPrice-" + line)),
      }));
      if (!reference || !items.length || items.some((item) => !item.material || !Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unitPrice) || item.unitPrice < 0)) {
        throw new Error("Add a material, a positive quantity and a valid unit price for each item.");
      }
      update((draft) => {
        if (draft.orders.some((order) => order.projectId === projectId && order.reference.toUpperCase() === reference)) {
          throw new Error("An order with this reference already exists in this project.");
        }
        if (!draft.suppliers.some((supplier) => supplier.id === supplierId && supplier.companyId === draft.company.id)) {
          throw new Error("Select a supplier in this company.");
        }
        draft.orders.push({
          id, projectId, reference, supplierId, orderedAt: value(form, "date"), status: "ordered", items,
          notes: value(form, "notes") || undefined,
        });
      });
      router.push(page(procurement, "schedule", id));
    } catch (error) { setError(errorText(error)); }
  }
  return (
    <div className="stack">
      <PageTitle title="New order" />
      <form className="stack" onSubmit={save}>
        <div className="detail-grid">
          <Card title="Order details">
            <div className="stack">
              <Field label="Order reference"><input name="reference" defaultValue={defaultReference} required /></Field>
              <Field label="Supplier">
                <select name="supplier" required defaultValue={suppliers.find((supplier) => supplier.id === "supplier-fenwick")?.id ?? ""}>
                  <option value="" disabled>Select supplier</option>
                  {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </select>
              </Field>
              <Field label="Order date"><input name="date" type="date" defaultValue={DEMO_DATE} required /></Field>
              <Field label="Order notes"><textarea name="notes" rows={3} /></Field>
            </div>
          </Card>
          <Card title="Order items">
            <div className="stack">
              {lines.map((line, index) => <fieldset key={line} className="stack">
                {lines.length > 1 && <legend className="mb-2 text-sm font-semibold">Item {index + 1}</legend>}
                <Field label="Material"><input name={"material-" + line} placeholder="6F5 recycled aggregate" required /></Field>
                <Field label="Material specification"><textarea name={"specification-" + line} rows={2} placeholder="0–75 mm graded recycled aggregate" /></Field>
                <div className="form-grid">
                  <Field label="Ordered quantity"><input name={"quantity-" + line} type="number" min="0.01" step="0.01" onChange={(event) => calculate(line, "quantity", event.target.value)} required /></Field>
                  <Field label="Unit">
                    <select name={"unit-" + line} defaultValue="t">
                      <option value="t">Tonnes (t)</option><option value="kg">Kilograms (kg)</option><option value="m³">Cubic metres (m³)</option><option value="unit">Units</option>
                    </select>
                  </Field>
                  <Field label="Unit price (£)"><input name={"unitPrice-" + line} type="number" min="0" step="0.01" onChange={(event) => calculate(line, "unitPrice", event.target.value)} required /></Field>
                </div>
                {lines.length > 1 && <Button type="button" variant="ghost" onClick={() => removeLine(line)}>Remove item {index + 1}</Button>}
              </fieldset>)}
              <Button type="button" variant="secondary" onClick={() => setLines((previous) => [...previous, Math.max(...previous) + 1])}>Add item</Button>
              <DetailList items={[{ label: "Subtotal excluding VAT", value: gbp(subtotal) }]} />
            </div>
          </Card>
        </div>
        <SubmitError error={error} />
        <div className="actions">
          <Button type="submit">Save and schedule loads</Button>
          <ActionLink href={page(procurement, "orders")} variant="secondary">Back to orders</ActionLink>
        </div>
      </form>
    </div>
  );
}

function OrderDetails({ order }: { order: PurchaseOrder }) {
  const { data } = useDemo();
  const progress = orderProgress(data, order);
  const supplier = data.suppliers.find((entry) => entry.id === order.supplierId);
  return <div className="stack">
    <PageTitle title={order.reference} action={<ActionLink href={page(procurement, "schedule", order.id)}>Load schedule</ActionLink>} />
    <Metrics items={[
      { label: "Order value", value: gbp(orderValue(order)), detail: "Excluding VAT" },
      { label: "Accepted", value: quantity(progress.accepted, progress.unit) },
      { label: "Outstanding", value: quantity(progress.balance, progress.unit) },
    ]} />
    <div className="detail-grid">
      <Card title="Order details"><DetailList items={[
        { label: "Order reference", value: order.reference },
        { label: "Supplier", value: supplier?.name ?? "—" },
        { label: "Order date", value: formatDate(order.orderedAt) },
        { label: "Status", value: <OrderStatus status={progress.status} /> },
        { label: "Notes", value: order.notes || "—" },
      ]} /></Card>
      <Card title="Schedule and balances"><DetailList items={[
        { label: "Ordered", value: quantity(progress.ordered, progress.unit) },
        { label: "Scheduled to arrive", value: quantity(progress.scheduled, progress.unit) },
        { label: "Shortage", value: quantity(progress.shortage, progress.unit) },
      ]} /></Card>
    </div>
    <Card title="Order items"><DataTable label="Order items" rows={order.items} rowKey={(item) => item.id} columns={[
      { key: "material", label: "Material", minWidth: "min(36vw, 12.5rem)", wrap: "words", render: (item) => item.material, sortValue: (item) => item.material },
      { key: "specification", label: "Specification", minWidth: "16rem", wrap: "words", render: (item) => item.specification || "—" },
      { key: "quantity", label: "Ordered", wrap: "nowrap", render: (item) => quantity(item.quantity, item.unit), sortValue: (item) => item.quantity },
      { key: "price", label: "Unit price", wrap: "nowrap", render: (item) => gbp(item.unitPrice), sortValue: (item) => item.unitPrice },
    ]} /></Card>
    <Card title="Goods receipts">
      <DataTable label="Order goods receipts" rows={progress.receipts.map((receipt) => {
        const load = progress.loads.find((entry) => entry.id === receipt.deliveryId);
        return { ...receipt, loadReference: load?.reference ?? "—", unit: load ? loadUnit(data, load) : "" };
      })} rowKey={(receipt) => receipt.id} search={false} empty="No receipts recorded." columns={[
        { key: "reference", label: "Receipt", minWidth: "6.5rem", wrap: "nowrap" },
        { key: "loadReference", label: "Load", minWidth: "5.5rem", wrap: "nowrap" },
        { key: "delivered", label: "Delivered", wrap: "nowrap", sortValue: (receipt) => receipt.delivered, render: (receipt) => quantity(receipt.delivered, receipt.unit) },
        { key: "accepted", label: "Accepted", wrap: "nowrap", sortValue: (receipt) => receipt.accepted, render: (receipt) => quantity(receipt.accepted, receipt.unit) },
        { key: "rejected", label: "Rejected", wrap: "nowrap", sortValue: (receipt) => receipt.rejected, render: (receipt) => quantity(receipt.rejected, receipt.unit) },
        { key: "shortage", label: "Shortage", wrap: "nowrap", sortValue: (receipt) => receipt.shortage, render: (receipt) => quantity(receipt.shortage, receipt.unit) },
        { key: "status", label: "Status", minWidth: "7rem", wrap: "nowrap", sortValue: (receipt) => receipt.status, render: (receipt) => <Badge tone={receipt.status === "exception" ? "warning" : "positive"}>{receipt.status === "exception" ? "Exception" : "Approved"}</Badge> },
        { key: "open", label: "Details", render: (receipt) => <ActionLink href={page("/demo/supervisor", "receipt", receipt.id)} variant="ghost">Open receipt</ActionLink> },
      ]} />
    </Card>
    <div className="actions">
      <ActionLink href={page(procurement, "orders")} variant="secondary">Back to orders</ActionLink>
    </div>
  </div>;
}

function OrderSchedule({ order, expanded, saved }: { order: PurchaseOrder; expanded: boolean; saved: boolean }) {
  const { data, update } = useDemo();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(expanded);
  const [editing, setEditing] = useState<Delivery>();
  const [message, setMessage] = useState(saved ? "Routing approved" : "");
  const loadRows = data.deliveries.filter((entry) => entry.projectId === order.projectId && entry.orderId === order.id);
  const routedLoads = loadRows.filter((load) => load.instructions);
  const totalOrdered = order.items.reduce((total, item) => total + item.quantity, 0);
  const totalScheduled = loadRows.reduce((total, entry) => total + entry.quantity, 0);
  const unit = order.items.length === 1 ? order.items[0].unit : "";
  const defaultRef = nextNumber(loadRows.map((load) => load.reference), "L", 1, 2);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const reference = value(form, "reference").toUpperCase();
      const itemId = value(form, "item");
      const item = order.items.find((entry) => entry.id === itemId);
      const planned = Number(value(form, "quantity"));
      const scheduledAt = value(form, "at");
      const unloadingLocation = value(form, "location");
      const instructions = value(form, "instructions");
      if (!reference || !item || !Number.isFinite(planned) || planned <= 0 || !scheduledAt || !unloadingLocation || !instructions) {
        throw new Error("Enter a load reference, date, quantity, unloading location and marshal instructions.");
      }
      const id = editing?.id ?? newId("load");
      update((draft) => {
        const siblings = draft.deliveries.filter((load) => load.projectId === order.projectId && load.orderId === order.id && load.id !== id);
        if (siblings.some((load) => load.reference.toUpperCase() === reference)) throw new Error("This load reference is already in the schedule.");
        const total = siblings.filter((load) => load.itemId === item.id).reduce((sum, load) => sum + load.quantity, 0);
        if (total + planned > item.quantity + 0.00001) throw new Error("Scheduled quantity would exceed this order item's quantity.");
        const record: Delivery = {
          id, projectId: order.projectId, orderId: order.id, itemId, reference, scheduledAt, quantity: planned,
          gate: value(form, "gate") || "Gate 1", unloadingLocation, instructions, routing: "pending", status: "expected", purpose: "material-delivery",
        };
        const prior = draft.deliveries.findIndex((load) => load.id === id);
        if (prior < 0) draft.deliveries.push(record);
        else if (draft.deliveries[prior].status === "expected") draft.deliveries[prior] = record;
        else throw new Error("A load can only be rescheduled before arrival.");
      });
      setMessage(reference + " saved · Routing pending");
      setOpen(false);
      setEditing(undefined);
      setError("");
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="Load schedule" subtitle={order.reference} action={<Button onClick={() => { setOpen(true); setEditing(undefined); setError(""); }}>Add load</Button>} />
    {message && <Notice title={message} tone="positive" />}
    <Card title="Quantities"><DetailList items={[
      { label: "Ordered", value: quantity(totalOrdered, unit || "across order items") },
      { label: "Scheduled", value: quantity(totalScheduled, unit || "across order items") },
      { label: "Unscheduled", value: quantity(Math.max(0, totalOrdered - totalScheduled), unit || "across order items") },
    ]} /></Card>
    {open && <Card title={editing ? "Edit load" : "New load"}>
      <form key={editing?.id ?? "new"} className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="Load reference"><input name="reference" defaultValue={editing?.reference ?? defaultRef} required /></Field>
          <Field label="Order item">
            <select name="item" defaultValue={editing?.itemId ?? order.items[0]?.id} required>
              {order.items.map((item) => <option key={item.id} value={item.id}>{item.material} ({item.unit})</option>)}
            </select>
          </Field>
          <Field label="Expected arrival"><input name="at" type="datetime-local" defaultValue={editing?.scheduledAt.slice(0, 16) ?? DEMO_DATE + "T08:30"} required /></Field>
          <Field label="Planned quantity"><input name="quantity" type="number" min="0.01" step="0.01" defaultValue={editing?.quantity} required /></Field>
          <Field label="Gate"><input name="gate" defaultValue={editing?.gate ?? "Gate 1"} required /></Field>
          <Field label="Unloading location"><input name="location" placeholder="Zone B · Plot 45" defaultValue={editing?.unloadingLocation} required /></Field>
        </div>
        <Field label="Instructions for traffic marshal"><textarea name="instructions" placeholder="Direct the vehicle to Zone B, Plot 45." defaultValue={editing?.instructions} rows={3} required /></Field>
        <SubmitError error={error} />
        <div className="actions">
          <Button type="submit">Save and request approval</Button>
          <Button type="button" variant="secondary" onClick={() => { setOpen(false); setEditing(undefined); setError(""); }}>Cancel</Button>
        </div>
      </form>
    </Card>}
    <Card title="Scheduled loads">
      <DataTable label="Scheduled loads" rows={loadRows} rowKey={(load) => load.id} columns={[
        { key: "load", label: "Load", minWidth: "5.5rem", wrap: "nowrap", sortValue: (load) => load.reference, render: (load) => load.reference },
        { key: "date", label: "Expected arrival", minWidth: "10rem", wrap: "nowrap", sortValue: (load) => load.scheduledAt, render: (load) => when(load.scheduledAt) },
        { key: "quantity", label: "Quantity", wrap: "nowrap", sortValue: (load) => load.quantity, render: (load) => quantity(load.quantity, loadUnit(data, load)) },
        { key: "location", label: "Unloading location", minWidth: "13rem", wrap: "words", render: (load) => load.unloadingLocation || "—" },
        { key: "routing", label: "Routing", minWidth: "8.5rem", wrap: "nowrap", render: (load) => <Badge tone={load.routing === "approved" ? "positive" : "warning"}>{load.routing === "approved" ? "Approved" : "Awaiting routing"}</Badge> },
        { key: "action", label: "Action", render: (load) => <div className="actions">
          {load.status === "expected" && <Button variant="ghost" onClick={() => { setEditing(load); setOpen(true); setError(""); }}>Edit {load.reference}</Button>}
          {load.routing === "approved"
            ? <ActionLink href={page(gate, "load", load.id)} variant="ghost">Gate record</ActionLink>
            : <ActionLink href={page(site, "routing", load.id)} variant="ghost">Review routing</ActionLink>}
        </div> },
      ]} />
    </Card>
    {routedLoads.length > 0 && <Card title="Instructions for traffic marshal">
      <DataTable label="Instructions for traffic marshal" rows={routedLoads} rowKey={(load) => load.id} search={false} columns={[
        { key: "reference", label: "Load", minWidth: "5.5rem", wrap: "nowrap" },
        { key: "instructions", label: "Routing instructions", minWidth: "min(68vw, 23rem)", wrap: "words" },
      ]} />
    </Card>}
    <div className="actions">
      <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Back to order</ActionLink>
      <ActionLink href={page(gate, "gate")} variant="secondary">Gate</ActionLink>
    </div>
  </div>;
}

function SupplierDirectory({ suppliers }: { suppliers: Supplier[] }) {
  return <div className="stack">
    <PageTitle title="Suppliers" action={<ActionLink href={page(procurement, "supplierNew")}>Add supplier</ActionLink>} />
    <Card><DataTable label="Suppliers" rows={suppliers} rowKey={(supplier) => supplier.id}
      placeholder="Search suppliers"
      columns={[
        { key: "name", label: "Supplier", minWidth: "min(36vw, 13rem)", wrap: "words", sortValue: (s) => s.name, render: (s) => <ActionLink href={page(procurement, "supplier", s.id)} variant="ghost">{s.name}</ActionLink> },
        { key: "email", label: "Email", minWidth: "15rem", wrap: "nowrap", render: (s) => s.email, sortValue: (s) => s.email },
        { key: "phone", label: "Phone", minWidth: "9.5rem", wrap: "nowrap", render: (s) => s.phone || "—" },
        { key: "address", label: "Address", minWidth: "15rem", wrap: "words", render: (s) => s.address || "—" },
      ]} /></Card>
    <ActionLink href={page(procurement, "orders")} variant="secondary">Back to orders</ActionLink>
  </div>;
}

function SupplierForm({ projectId }: { projectId: string }) {
  const { update } = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("supplier");
    const name = value(form, "name");
    try {
      update((draft) => {
        const project = draft.projects.find((entry) => entry.id === projectId && entry.companyId === draft.company.id);
        if (!project || !name) throw new Error("Enter a supplier name for this company.");
        if (draft.suppliers.some((supplier) => supplier.companyId === project.companyId && supplier.name.toLowerCase() === name.toLowerCase())) {
          throw new Error("A supplier with this name already exists.");
        }
        draft.suppliers.push({ id, companyId: project.companyId, name, email: value(form, "email"), phone: value(form, "phone") || undefined, address: value(form, "address") || undefined });
      });
      router.push(page(procurement, "supplierSaved", id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="Add supplier" />
    <Card title="Supplier details">
      <form className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="Supplier name"><input name="name" required /></Field>
          <Field label="Work email"><input name="email" type="email" required /></Field>
          <Field label="Phone"><input name="phone" type="tel" /></Field>
          <Field label="Address"><input name="address" /></Field>
        </div>
        <SubmitError error={error} />
        <div className="actions">
          <Button type="submit">Save supplier</Button>
          <ActionLink href={page(procurement, "suppliers")} variant="secondary">Back to suppliers</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function SupplierDetails({ supplier, saved, orders }: { supplier: Supplier; saved: boolean; orders: PurchaseOrder[] }) {
  return <div className="stack">
    <PageTitle title={supplier.name} />
    {saved && <Notice title="Supplier saved" tone="positive" />}
    <Card title="Contact details"><DetailList items={[
      { label: "Work email", value: supplier.email },
      { label: "Phone", value: supplier.phone || "—" }, { label: "Address", value: supplier.address || "—" },
    ]} /></Card>
    <Card title="Project orders"><DataTable label="Supplier orders" rows={orders.filter((order) => order.supplierId === supplier.id)} rowKey={(order) => order.id} columns={[
      { key: "reference", label: "Order", minWidth: "6.5rem", wrap: "nowrap", render: (order) => <ActionLink href={page(procurement, "orderDetail", order.id)} variant="ghost">{order.reference}</ActionLink>, sortValue: (order) => order.reference },
      { key: "date", label: "Order date", minWidth: "8rem", wrap: "nowrap", render: (order) => formatDate(order.orderedAt), sortValue: (order) => order.orderedAt },
      { key: "value", label: "Order value", minWidth: "7rem", wrap: "nowrap", render: (order) => gbp(orderValue(order)), sortValue: (order) => orderValue(order) },
    ]} /></Card>
    <div className="actions"><ActionLink href={page(procurement, "suppliers")} variant="secondary">Back to suppliers</ActionLink><ActionLink href={page(procurement, "newOrder")}>New order</ActionLink></div>
  </div>;
}

function GateFeature({ view, id }: { view: string; id: string | null }) {
  const { data, projectId } = useDemo();
  const project = data.projects.find((entry) => entry.id === projectId);
  const loads = data.deliveries.filter((load) => load.projectId === projectId);
  const visits = data.visits.filter((visit) => visit.projectId === projectId);
  if (!project) return <Missing title="Deliveries" base="/demo/main-manager" view="dashboard" label="Projects" />;

  if (view === "unexpected") return <UnexpectedArrival key={project.id} projectId={project.id} />;
  if (view === "movement" || view === "serviceForm") return <OperationalSchedule key={view} projectId={project.id} service={view === "serviceForm"} />;
  if (view === "hire") return <PlantHireForm projectId={project.id} projectName={project.name} />;
  if (view === "hireSaved" || view === "equipment") {
    const hires = data.orders.filter((order) => order.projectId === projectId && isPlantHire(order));
    const hire = selectRecord(hires, id);
    if (!hire && view === "equipment" && id) {
      const movement = loads.find((load) => load.id === id && load.purpose.startsWith("plant"));
      if (movement) return <EquipmentMovementDetails load={movement} />;
    }
    if (!hire) return <Missing title="Equipment hire" base={gate} view="plant" label="Go to plant and services" />;
    return <PlantHireDetails order={hire} saved={view === "hireSaved"} />;
  }
  if (view === "onSite" && !id) return <div className="stack">
    <PageTitle title="Vehicles" subtitle={project.name} action={<ActionLink href={page(gate, "unexpected")}>Log unexpected vehicle</ActionLink>} />
    <Card title="Vehicles on site"><VisitsTable visits={visits.filter((visit) => !visit.departedAt)} onSiteOnly /></Card>
    <ActionLink href={page(gate, "history")} variant="secondary">Vehicle history</ActionLink>
    <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
  </div>;
  if (["visit", "onSite", "arrivalSaved", "departureSaved", "reviewPending", "reviewSaved", "review", "historyRecord", "departure"].includes(view)) {
    const target = id
      ? selectRecord(visits, id)
      : view === "review" || view === "reviewPending"
        ? visits.find((visit) => visit.reviewStatus === "pending")
        : view === "onSite" || view === "departure"
          ? visits.find((visit) => !visit.departedAt)
          : selectRecord(visits, id);
    if (!target) return <Missing title="Vehicle visit" base={gate} view="gate" label="Go to gate" />;
    return <VisitDetails key={target.id + "-" + view} visit={target} view={view} />;
  }
  if (view === "expected" && !id) {
    return <GateDashboard key={project.id} projectName={project.name} visits={visits} loads={loads} scheduleOnly />;
  }
  if (["load", "scan", "matched", "noRead", "arrival", "expected"].includes(view)) {
    const target = selectRecord(id ? loads : loads.filter((load) => load.routing === "approved" && load.status === "expected"), id);
    if (!target) return <Missing title="Expected load" base={gate} view="gate" label="Go to gate" />;
    if (view === "arrival") return <ExpectedArrival key={target.id} load={target} />;
    return <GateLoad load={target} view={view} />;
  }
  if (["history", "historyEmpty", "visits", "plant", "services"].includes(view)) {
    return <VehicleDirectory key={view} visits={visits} initialView={view} />;
  }
  return <GateDashboard key={project.id} projectName={project.name} visits={visits} loads={loads} />;
}

function gateRouting(load: Delivery | VehicleVisit): ReactNode {
  const routing = "routing" in load ? load.routing : load.reviewStatus;
  if (routing === "pending") return <Badge tone="warning">Awaiting site direction</Badge>;
  return <Badge tone="positive">Approved routing</Badge>;
}

function GateDashboard({ projectName, visits, loads, scheduleOnly = false }: { projectName: string; visits: VehicleVisit[]; loads: Delivery[]; scheduleOnly?: boolean }) {
  const [date, setDate] = useState(DEMO_DATE);
  const [purpose, setPurpose] = useState("");
  const expected = loads
    .filter((load) => load.status === "expected" && (!date || load.scheduledAt.startsWith(date)) && (!purpose || load.purpose === purpose))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const onSite = visits.filter((visit) => !visit.departedAt);
  const departed = visits.filter((visit) => visit.departedAt && (!date || visit.departedAt.startsWith(date)));
  const summary = { expected: expected.length, onSite: onSite.length, departed: departed.length, awaiting: onSite.filter((visit) => visit.reviewStatus === "pending").length };
  return <div className="stack">
    <PageTitle title={scheduleOnly ? "Expected deliveries" : "Deliveries"} subtitle={projectName} action={<ActionLink href={page(gate, "unexpected")}>Log unexpected vehicle</ActionLink>} />
    {!scheduleOnly && <Card title="Gate overview" className="gate-overview">
      <DataTable label="Gate overview" rows={[summary]} rowKey={() => "gate-overview"} search={false} columns={[
        { key: "expected", label: "Expected loads", render: (row) => row.expected },
        { key: "onSite", label: "On site", render: (row) => row.onSite },
        { key: "departed", label: "Departed", render: (row) => row.departed },
        { key: "awaiting", label: "Awaiting direction", render: (row) => row.awaiting },
      ]} />
    </Card>}
    <Card title={date === DEMO_DATE ? "Expected today" : "Expected loads"} action={scheduleOnly ? undefined : <ActionLink href={page(gate, "expected")} variant="secondary">View schedule</ActionLink>}>
      <div className="form-grid">
        <Field label="Schedule date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
        <Field label="Purpose"><select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
          <option value="">All purposes</option>
          {operationsPurposes.map((entry) => <option key={entry} value={entry}>{purposeLabels[entry]}</option>)}
        </select></Field>
      </div>
      <ExpectedLoadsTable loads={expected} />
      <Button variant="ghost" onClick={() => { setDate(""); setPurpose(""); }}>Clear filters</Button>
    </Card>
    {scheduleOnly ? <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink> : <>
      <Card title="Vehicles on site" action={<ActionLink href={page(gate, "onSite")} variant="secondary">Open vehicle register</ActionLink>}>
        <VisitsTable visits={onSite} onSiteOnly />
      </Card>
      <Card title="Departed vehicles" action={<ActionLink href={page(gate, "history")} variant="secondary">Vehicle history</ActionLink>}>
        <VisitsTable visits={departed} label="Departed vehicles" />
      </Card>
    </>}
  </div>;
}

function loadReferences(data: DemoData, load: Delivery) {
  const order = data.orders.find((entry) => entry.id === load.orderId && entry.projectId === load.projectId);
  return {
    order,
    item: order?.items.find((entry) => entry.id === load.itemId),
    supplier: data.suppliers.find((entry) => entry.id === order?.supplierId),
  };
}

function ExpectedLoadsTable({ loads }: { loads: Delivery[] }) {
  const { data } = useDemo();
  const rows = loads.map((load) => {
    const { order, item, supplier } = loadReferences(data, load);
    return { load, order: order?.reference ?? "—", material: item?.material ?? "—", supplier: supplier?.name ?? "—" };
  });
  return <DataTable label="Expected loads" rows={rows} rowKey={({ load }) => load.id} placeholder="Search loads" empty="No matching loads." columns={[
    { key: "reference", label: "Load", minWidth: "5.5rem", wrap: "nowrap", sortValue: ({ load }) => load.reference, render: ({ load }) => <ActionLink href={page(gate, "load", load.id)} variant="ghost">{load.reference}</ActionLink> },
    { key: "scheduled", label: "Expected arrival", minWidth: "10rem", wrap: "nowrap", sortValue: ({ load }) => load.scheduledAt, render: ({ load }) => when(load.scheduledAt) },
    { key: "purpose", label: "Purpose", minWidth: "9rem", wrap: "words", sortValue: ({ load }) => purposeLabels[load.purpose], render: ({ load }) => purposeLabels[load.purpose] },
    { key: "order", label: "Order", minWidth: "6.5rem", wrap: "nowrap" },
    { key: "material", label: "Material", minWidth: "11rem", wrap: "words" },
    { key: "supplier", label: "Supplier", minWidth: "13rem", wrap: "words" },
    { key: "quantity", label: "Expected quantity", minWidth: "9rem", wrap: "nowrap", sortValue: ({ load }) => load.quantity, render: ({ load }) => load.purpose === "service" ? "—" : quantity(load.quantity, loadUnit(data, load)) },
    { key: "gate", label: "Gate", wrap: "nowrap", sortValue: ({ load }) => load.gate, render: ({ load }) => load.gate },
    { key: "location", label: "Unloading or service location", minWidth: "14rem", wrap: "words", sortValue: ({ load }) => load.routing === "approved" ? load.unloadingLocation : "", render: ({ load }) => load.routing === "approved" ? load.unloadingLocation || "—" : "—" },
    { key: "routing", label: "Routing", minWidth: "10rem", wrap: "nowrap", render: ({ load }) => gateRouting(load) },
    { key: "action", label: "Action", render: ({ load }) => <ActionLink href={page(gate, "load", load.id)} variant="secondary">{load.routing === "approved" ? "Open load" : "View routing"}</ActionLink> },
  ]} />;
}

function PurposeSelect({ name, defaultValue }: { name: string; defaultValue?: Purpose }) {
  return <select name={name} defaultValue={defaultValue ?? ""} required>
    <option value="" disabled>Select purpose</option>
    {operationsPurposes.map((purpose) => <option key={purpose} value={purpose}>{purposeLabels[purpose]}</option>)}
  </select>;
}

function GateRecordTable({ label, entries }: { label: string; entries: { label: string; value: ReactNode }[] }) {
  return <DataTable label={label} rows={entries} rowKey={(entry) => entry.label} search={false} columns={[
    { key: "label", label: "Field", minWidth: "min(35vw, 10rem)", wrap: "words", render: (entry) => entry.label },
    { key: "value", label: "Recorded value", minWidth: "min(56vw, 20rem)", wrap: "words", render: (entry) => entry.value ?? "—" },
  ]} />;
}

function GateTiming({ load, visit }: { load?: Delivery; visit?: VehicleVisit }) {
  const difference = load && visit ? Math.round((Date.parse(visit.arrivedAt) - Date.parse(load.scheduledAt)) / 60_000) : null;
  const arrivalStatus = difference === null || !Number.isFinite(difference) ? null : difference === 0 ? "On time" : Math.abs(difference) + (difference > 0 ? " min late" : " min early");
  const minutes = visit ? turnaround(visit) : null;
  const records = [
    { event: "Arrival", planned: load ? when(load.scheduledAt) : "Unscheduled", actual: visit ? when(visit.arrivedAt) : "Not recorded" },
    ...(arrivalStatus ? [{ event: "Arrival variance", planned: "—", actual: arrivalStatus }] : []),
    { event: "Departure", planned: "—", actual: visit?.departedAt ? when(visit.departedAt) : "Not recorded" },
    { event: "Turnaround", planned: "—", actual: minutes === null ? "—" : minutes + " min" },
  ];
  return <Card title="Planned and recorded times">
    <DataTable label="Planned and recorded times" rows={records} rowKey={(record) => record.event} search={false} columns={[
      { key: "event", label: "Event", minWidth: "6.5rem", wrap: "words", render: (record) => record.event },
      { key: "planned", label: "Planned", minWidth: "10rem", wrap: "nowrap", render: (record) => record.planned },
      { key: "actual", label: "Recorded", minWidth: "10rem", wrap: "nowrap", render: (record) => record.actual },
    ]} />
  </Card>;
}

function GateLoad({ load, view }: { load: Delivery; view: string }) {
  const { data } = useDemo();
  const { order, item, supplier } = loadReferences(data, load);
  const priorVisit = data.visits.find((visit) => visit.projectId === load.projectId && visit.deliveryId === load.id);
  const eligible = load.status === "expected" && load.routing === "approved" && !priorVisit;
  const scan = eligible && view === "scan";
  const match = eligible && view === "matched";
  const noRead = eligible && view === "noRead";
  const title = scan ? "Scan number plate" : match ? "Number plate matched" : noRead ? "Number plate not read" : (load.status === "expected" ? "Expected load " : "Load ") + load.reference;
  return <div className="stack">
    <PageTitle title={title} subtitle={load.gate} />
    {scan && <Notice title="Simulated scan" />}
    {noRead && <Notice title="No registration captured" tone="warning">Retry the simulated scan or enter the registration manually.</Notice>}
    {match && <Card title="Plate match">
      <GateRecordTable label="Plate match" entries={[
        { label: "Plate read", value: fakePlate(load) },
        { label: "Capture", value: "Simulated ANPR" },
      ]} />
    </Card>}
    <Card title="Scheduled load"><GateRecordTable label="Scheduled load" entries={[
      { label: "Order / load", value: [order?.reference, load.reference].filter(Boolean).join(" · ") },
      { label: "Supplier", value: supplier?.name ?? "—" },
      { label: "Purpose", value: purposeLabels[load.purpose] },
      { label: "Material", value: item?.material ?? "—" },
      { label: "Expected quantity", value: load.purpose === "service" ? "—" : quantity(load.quantity, loadUnit(data, load)) },
      { label: "Gate", value: load.gate },
    ]} /></Card>
    <GateTiming load={load} visit={priorVisit} />
    <RoutingDetails route={load} />
    <div className="actions">
      {eligible && <>
        {scan ? <>
          <ActionLink href={page(gate, "matched", load.id)}>Simulate matched plate</ActionLink>
          <ActionLink href={page(gate, "noRead", load.id)} variant="secondary">Simulate no read</ActionLink>
        </> : match
          ? <ActionLink href={page(gate, "arrival", load.id) + "&capture=simulated-anpr"}>Review arrival</ActionLink>
          : <ActionLink href={page(gate, "scan", load.id)}>{noRead ? "Retry scan" : "Scan number plate"}</ActionLink>}
        <ActionLink href={page(gate, "arrival", load.id)} variant="secondary">{match ? "Correct registration manually" : "Enter registration manually"}</ActionLink>
      </>}
      {priorVisit && <ActionLink href={page(gate, priorVisit.departedAt ? "historyRecord" : "onSite", priorVisit.id)}>Open vehicle visit</ActionLink>}
      {load.routing === "pending" && <ActionLink href={page(site, "routing", load.id)}>Review routing</ActionLink>}
      {order && <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Purchase order</ActionLink>}
      <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
    </div>
  </div>;
}

function RoutingDetails({ route }: { route: Delivery | VehicleVisit }) {
  const awaiting = "routing" in route ? route.routing === "pending" : route.reviewStatus === "pending";
  return <Card title="Instructions for traffic marshal"><GateRecordTable label="Routing record" entries={[
    { label: "Routing status", value: gateRouting(route) },
    { label: "Unloading location", value: awaiting ? "Awaiting direction" : route.unloadingLocation || "—" },
    { label: "Instructions", value: awaiting ? "Hold the vehicle at the gate until the site manager confirms where to direct it." : route.instructions || "—" },
  ]} /></Card>;
}

function fakePlate(load: Delivery) {
  if (load.reference === "L-01") return "AB26 CDE";
  return load.purpose === "service" ? "HG26 PXL" : load.purpose.startsWith("plant") ? "KM26 TLP" : "FN26 WHM";
}

function ExpectedArrival({ load }: { load: Delivery }) {
  const { data, update } = useDemo();
  const query = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState("");
  const captured = query?.get("capture") === "simulated-anpr";
  const prior = data.visits.find((visit) => visit.projectId === load.projectId && visit.deliveryId === load.id);
  if (prior || load.status !== "expected" || load.routing !== "approved") {
    return <div className="stack">
      <PageTitle title="Record arrival" subtitle={load.reference} />
      <Notice title={prior ? "Arrival already recorded" : "Routing approval required"} tone="warning">
        {prior ? undefined : "Hold the vehicle at the gate until routing is approved."}
      </Notice>
      {prior
        ? <ActionLink href={page(gate, prior.departedAt ? "historyRecord" : "onSite", prior.id)}>Open visit</ActionLink>
        : <ActionLink href={page(site, "routing", load.id)}>Review routing</ActionLink>}
      <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
    </div>;
  }
  const arrivalDefault = load.id === "load-01" ? DEMO_DATE + "T08:26" : load.scheduledAt.slice(0, 16);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("visit");
    try {
      const plate = registration(value(form, "plate"));
      const arrivedAt = value(form, "at");
      if (!arrivedAt || !Number.isFinite(Date.parse(arrivedAt))) throw new Error("Enter a valid arrival date and time.");
      update((draft) => {
        const current = draft.deliveries.find((entry) => entry.id === load.id && entry.projectId === load.projectId);
        if (!current || current.status !== "expected" || current.routing !== "approved" || draft.visits.some((visit) => visit.deliveryId === load.id)) {
          throw new Error("This load is no longer awaiting its first arrival.");
        }
        const ticket = value(form, "ticket");
        const notes = [ticket ? "Delivery ticket: " + ticket : "", value(form, "notes")].filter(Boolean).join("\n");
        draft.visits.push({
          id, projectId: current.projectId, deliveryId: current.id, purpose: current.purpose,
          registration: plate, arrivedAt, reference: nextNumber(draft.visits.map((entry) => entry.reference), "G", 462),
          gate: current.gate, unloadingLocation: current.unloadingLocation, instructions: current.instructions,
          notes: notes || undefined, capture: captured ? "simulated-anpr" : "manual",
        });
        current.status = "on-site";
      });
      router.push(page(gate, "arrivalSaved", id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="Record arrival" subtitle={load.reference + " · " + load.gate} />
    <div className="detail-grid">
      <Card title="Arrival details">
        <form className="stack" onSubmit={save}>
          {captured && <Notice title="Simulated plate match">Check the registration before saving.</Notice>}
          <Field label="Vehicle registration"><input name="plate" defaultValue={captured ? fakePlate(load) : ""} autoComplete="off" required /></Field>
          <Field label="Arrival date and time"><input name="at" type="datetime-local" defaultValue={arrivalDefault} required /></Field>
          <Field label="Delivery ticket reference"><input name="ticket" placeholder="DT-4381" /></Field>
          <Field label="Arrival notes"><textarea name="notes" rows={3} /></Field>
          <SubmitError error={error} />
          <div className="actions"><Button type="submit">Record arrival</Button><ActionLink href={page(gate, "load", load.id)} variant="secondary">Back to load</ActionLink></div>
        </form>
      </Card>
      <RoutingDetails route={load} />
    </div>
  </div>;
}

function UnexpectedArrival({ projectId }: { projectId: string }) {
  const { update } = useDemo();
  const [error, setError] = useState("");
  const router = useRouter();
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("visit");
    try {
      const plate = registration(value(form, "plate"));
      const purpose = value(form, "purpose") as Purpose;
      const arrivedAt = value(form, "at");
      if (!operationsPurposes.includes(purpose)) throw new Error("Choose an operational vehicle purpose.");
      if (!arrivedAt || !Number.isFinite(Date.parse(arrivedAt))) throw new Error("Enter a valid arrival date and time.");
      update((draft) => {
        if (!draft.projects.some((project) => project.id === projectId && project.companyId === draft.company.id)) throw new Error("Select a project in this company.");
        const company = value(form, "company");
        const booking = value(form, "booking");
        const notes = [company ? "Company: " + company : "", booking ? "Booking: " + booking : "", value(form, "notes")].filter(Boolean).join("\n");
        draft.visits.push({
          id, projectId, reference: nextNumber(draft.visits.map((visit) => visit.reference), "G", 462),
          registration: plate, purpose, arrivedAt, gate: value(form, "gate") || "Gate 1", notes: notes || undefined,
          capture: "manual", reviewStatus: "pending",
        });
      });
      router.push(page(gate, "reviewPending", id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="Log unexpected vehicle" />
    <div className="detail-grid">
      <Card title="Arrival details"><form className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="Vehicle registration"><input name="plate" autoComplete="off" required /></Field>
          <Field label="Arrived at"><input name="at" type="datetime-local" defaultValue={DEMO_DATE + "T08:41"} required /></Field>
          <Field label="Purpose"><PurposeSelect name="purpose" /></Field>
          <Field label="Gate"><input name="gate" defaultValue="Gate 1" required /></Field>
          <Field label="Company"><input name="company" /></Field>
          <Field label="Order or booking reference"><input name="booking" /></Field>
        </div>
        <Field label="Arrival notes"><textarea name="notes" rows={3} /></Field>
        <SubmitError error={error} />
        <div className="actions"><Button type="submit">Record and request review</Button><ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink></div>
      </form></Card>
      <Notice title="Awaiting routing" tone="warning">Hold the vehicle at the gate until the site manager approves routing.</Notice>
    </div>
  </div>;
}

function VisitDetails({ visit, view }: { visit: VehicleVisit; view: string }) {
  const { data, update } = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const load = data.deliveries.find((entry) => entry.id === visit.deliveryId && entry.projectId === visit.projectId);
  const order = data.orders.find((entry) => entry.id === load?.orderId && entry.projectId === visit.projectId);
  const receipt = data.receipts.find((entry) => entry.visitId === visit.id && entry.projectId === visit.projectId);
  const open = !visit.departedAt;
  const review = visit.reviewStatus === "pending";
  const departureView = view === "onSite" || view === "departure";
  const showDeparture = open && departureView;
  const defaultDeparture = visit.id === "visit-0462" ? DEMO_DATE + "T08:52" : visit.arrivedAt.slice(0, 16);
  const [departureAt, setDepartureAt] = useState(defaultDeparture);
  const previewMinutes = departureAt ? turnaround({ ...visit, departedAt: departureAt }) : null;
  const title = view === "arrivalSaved" ? "Arrival recorded" : view === "departureSaved" ? "Departure recorded" :
    review ? "Routing review pending" : showDeparture ? "Record departure" : view === "reviewSaved" ? "Routing approved" : visit.reference;
  function depart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const departedAt = value(form, "at");
    try {
      if (!departedAt || !Number.isFinite(Date.parse(departedAt)) || Date.parse(departedAt) < Date.parse(visit.arrivedAt)) {
        throw new Error("Departure time must be on or after arrival.");
      }
      update((draft) => {
        const current = draft.visits.find((entry) => entry.id === visit.id && entry.projectId === visit.projectId);
        if (!current || current.departedAt) throw new Error("This vehicle has already departed.");
        current.departedAt = departedAt;
        const notes = [current.notes, "Exit gate: " + value(form, "exitGate"), value(form, "notes")].filter(Boolean);
        current.notes = notes.join("\n");
        const load = draft.deliveries.find((entry) => entry.id === current.deliveryId && entry.projectId === current.projectId);
        if (load) load.status = "departed";
      });
      router.push(page(gate, "departureSaved", visit.id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title={title} subtitle={title === visit.reference ? visit.registration : visit.reference + " · " + visit.registration} />
    {review && <Notice title="Hold at gate" tone="warning">Wait for site manager approval.</Notice>}
    <GateTiming load={load} visit={visit} />
    <Card title="Vehicle visit"><GateRecordTable label="Vehicle visit" entries={[
        { label: "Gate record", value: visit.reference },
        { label: "Number plate", value: visit.registration },
        { label: "Capture method", value: visit.capture === "simulated-anpr" ? "Simulated ANPR" : "Manual" },
        { label: "Purpose", value: purposeLabels[visit.purpose] },
        { label: "Entry gate", value: visit.gate },
        { label: "Status", value: <Badge tone={review ? "warning" : visit.departedAt ? "positive" : "neutral"}>{visitStatus(visit)}</Badge> },
        { label: "Order / load", value: [order?.reference, load?.reference].filter(Boolean).join(" · ") || "Unexpected visit" },
        { label: "Receipt", value: receipt ? receipt.reference + " · " + quantity(receipt.accepted, load ? loadUnit(data, load) : "t") + " accepted" : "—" },
        { label: "Register notes", value: visit.notes ? <span style={{ whiteSpace: "pre-wrap" }}>{visit.notes}</span> : "—" },
      ]} /></Card>
    {showDeparture ? (
      <Card title="Departure"><form className="stack" onSubmit={depart}>
        <div className="form-grid">
          <Field label="Exit gate"><input name="exitGate" defaultValue={visit.gate} required /></Field>
          <Field label="Departure time"><input name="at" type="datetime-local" value={departureAt} onChange={(event) => setDepartureAt(event.target.value)} min={visit.arrivedAt.slice(0, 16)} required /></Field>
        </div>
        <Field label="Departure notes"><textarea name="notes" rows={2} /></Field>
        <DetailList items={[{ label: "Calculated turnaround", value: previewMinutes === null ? "—" : previewMinutes + " min" }]} />
        <SubmitError error={error} />
        <div className="actions"><Button type="submit">Record departure</Button></div>
      </form></Card>
    ) : <RoutingDetails route={visit} />}
    <div className="actions">
      {open && !showDeparture && <ActionLink href={page(gate, "onSite", visit.id)}>Record departure</ActionLink>}
      {review && <ActionLink href={page(site, "exceptions", visit.id)} variant="secondary">Review routing</ActionLink>}
      {load && <ActionLink href={page("/demo/supervisor", "receiving")} variant="secondary">Goods receiving</ActionLink>}
      {order && <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Purchase order</ActionLink>}
      <ActionLink href={page(gate, "history")} variant="secondary">Vehicle history</ActionLink>
      <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
    </div>
  </div>;
}

function visitStatus(visit: VehicleVisit) {
  if (visit.departedAt) return "Departed";
  return visit.reviewStatus === "pending" ? "Awaiting direction" : "On site";
}

function VisitsTable({ visits, onSiteOnly = false, label = onSiteOnly ? "Vehicles on site" : "Vehicle records" }: { visits: VehicleVisit[]; onSiteOnly?: boolean; label?: string }) {
  const { data } = useDemo();
  const rows = [...visits].sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt)).map((visit) => {
    const load = data.deliveries.find((entry) => entry.id === visit.deliveryId && entry.projectId === visit.projectId);
    const order = load ? loadReferences(data, load).order : undefined;
    return { visit, load, reference: visit.reference, orderLoad: [order?.reference, load?.reference].filter(Boolean).join(" · ") || "Unscheduled", status: visitStatus(visit), minutes: turnaround(visit) };
  });
  return <DataTable label={label} rows={rows} rowKey={({ visit }) => visit.id}
    placeholder="Search visits" empty={onSiteOnly ? "No vehicles on site." : "No matching visits."}
    columns={[
      { key: "reference", label: "Visit", minWidth: "6.25rem", wrap: "nowrap", sortValue: ({ reference }) => reference, render: ({ visit }) => <ActionLink href={page(gate, visit.departedAt ? "historyRecord" : "visit", visit.id)} variant="ghost">{visit.reference}</ActionLink> },
      { key: "plate", label: "Registration", minWidth: "7rem", wrap: "nowrap", render: ({ visit }) => visit.registration, sortValue: ({ visit }) => visit.registration },
      { key: "purpose", label: "Purpose", minWidth: "9rem", wrap: "words", render: ({ visit }) => purposeLabels[visit.purpose], sortValue: ({ visit }) => purposeLabels[visit.purpose] },
      { key: "orderLoad", label: "Order / load", minWidth: "9rem", wrap: "nowrap" },
      { key: "scheduled", label: "Planned arrival", minWidth: "10rem", wrap: "nowrap", render: ({ load }) => load ? when(load.scheduledAt) : "—", sortValue: ({ load }) => load?.scheduledAt ?? "" },
      { key: "arrival", label: "Actual arrival", minWidth: "10rem", wrap: "nowrap", render: ({ visit }) => when(visit.arrivedAt), sortValue: ({ visit }) => visit.arrivedAt },
      { key: "departure", label: "Departure", minWidth: "10rem", wrap: "nowrap", render: ({ visit }) => visit.departedAt ? when(visit.departedAt) : "—", sortValue: ({ visit }) => visit.departedAt ?? "" },
      { key: "turnaround", label: "Turnaround", minWidth: "7rem", wrap: "nowrap", sortValue: ({ minutes }) => minutes ?? -1, render: ({ minutes }) => minutes === null ? "—" : minutes + " min" },
      { key: "status", label: "Status", minWidth: "10rem", wrap: "nowrap", sortValue: ({ status }) => status, render: ({ visit, status }) => <Badge tone={visit.departedAt ? "positive" : visit.reviewStatus === "pending" ? "warning" : "neutral"}>{status}</Badge> },
      { key: "notes", label: "Register notes", minWidth: "min(68vw, 23rem)", wrap: "words", render: ({ visit }) => visit.notes ? <span style={{ whiteSpace: "pre-wrap" }}>{visit.notes}</span> : "—", sortValue: ({ visit }) => visit.notes ?? "" },
      { key: "action", label: "Action", render: ({ visit }) => <ActionLink href={page(gate, visit.departedAt ? "historyRecord" : "onSite", visit.id)} variant="secondary">{visit.departedAt ? "View record" : "Record departure"}</ActionLink> },
    ]} />;
}

function VehicleDirectory({ visits, initialView }: { visits: VehicleVisit[]; initialView: string }) {
  const { data, projectId } = useDemo();
  const projectName = data.projects.find((project) => project.id === projectId)?.name;
  const [date, setDate] = useState(initialView === "historyEmpty" ? "2026-12-01" : "");
  const [purpose, setPurpose] = useState<Purpose | "">(initialView === "services" ? "service" : "");
  const [status, setStatus] = useState("");
  const title = initialView === "plant" ? "Plant and services" : initialView === "services" ? "Service vehicles" : "Vehicle history";
  const recordsTitle = initialView === "services" ? "Recorded service visits" : initialView === "plant" ? "Recorded plant movements" : "Vehicle records";
  const allowed = (p: Purpose) => initialView === "plant" ? p.startsWith("plant") : initialView === "services" ? p === "service" : true;
  const filtered = visits.filter((visit) => allowed(visit.purpose) && (!date || visit.arrivedAt.startsWith(date)) &&
    (!purpose || visit.purpose === purpose) && (!status || (status === "departed" ? !!visit.departedAt : !visit.departedAt)));
  const planned = data.deliveries.filter((load) => load.projectId === projectId && allowed(load.purpose) && load.status === "expected"
    && (!date || load.scheduledAt.startsWith(date)) && (!purpose || load.purpose === purpose));
  return <div className="stack">
    <PageTitle title={title} subtitle={projectName} action={
      <ActionLink href={page(gate, initialView === "plant" ? "hire" : initialView === "services" ? "serviceForm" : "unexpected")}>
        {initialView === "plant" ? "New plant hire" : initialView === "services" ? "Schedule service" : "Log unexpected vehicle"}
      </ActionLink>
    } />
    {(initialView === "plant" || initialView === "services") && <div className="actions">
      {initialView === "plant"
        ? <><ActionLink href={page(gate, "movement")} variant="secondary">Schedule movement</ActionLink><ActionLink href={page(gate, "services")} variant="secondary">Service vehicles</ActionLink></>
        : <ActionLink href={page(gate, "plant")} variant="secondary">Plant and services</ActionLink>}
      <ActionLink href={page(gate, "unexpected")} variant="secondary">Log unexpected vehicle</ActionLink>
    </div>}
    {initialView === "plant" && <EquipmentRegister />}
    {(initialView === "plant" || initialView === "services") && <Card title={initialView === "plant" ? "Scheduled plant movements" : "Scheduled service visits"}>
      <DataTable label={initialView === "plant" ? "Scheduled plant movements" : "Scheduled service visits"} rows={planned} rowKey={(load) => load.id} placeholder="Search scheduled visits" empty="No matching scheduled visits." columns={[
        { key: "reference", label: "Load", minWidth: "5.5rem", wrap: "nowrap", render: (load) => <ActionLink href={page(gate, initialView === "plant" ? "equipment" : "load", load.id)} variant="ghost">{load.reference}</ActionLink>, sortValue: (load) => load.reference },
        { key: "when", label: "Expected arrival", minWidth: "10rem", wrap: "nowrap", render: (load) => when(load.scheduledAt), sortValue: (load) => load.scheduledAt },
        { key: "purpose", label: "Purpose", minWidth: "9rem", wrap: "words", render: (load) => purposeLabels[load.purpose], sortValue: (load) => purposeLabels[load.purpose] },
        { key: "gate", label: "Gate", wrap: "nowrap" },
        { key: "location", label: "Unloading or service location", minWidth: "14rem", wrap: "words", render: (load) => load.routing === "approved" ? load.unloadingLocation : "—", sortValue: (load) => load.routing === "approved" ? load.unloadingLocation : "" },
        { key: "routing", label: "Routing", minWidth: "10rem", wrap: "nowrap", render: (load) => gateRouting(load) },
        { key: "action", label: "Action", render: (load) => <ActionLink href={page(gate, "load", load.id)} variant="secondary">{load.routing === "approved" ? "Open load" : "View routing"}</ActionLink> },
      ]} />
    </Card>}
    <Card title="Filters"><div className="form-grid">
      <Field label="Arrival date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
      <Field label="Purpose"><select value={purpose} onChange={(event) => setPurpose(event.target.value as Purpose | "")}>
        <option value="">All purposes</option>
        {operationsPurposes.filter(allowed).map((item) => <option key={item} value={item}>{purposeLabels[item]}</option>)}
      </select></Field>
      <Field label="Status"><select value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option><option value="on-site">On site</option><option value="departed">Departed</option>
      </select></Field>
    </div><Button variant="ghost" onClick={() => { setDate(""); setPurpose(""); setStatus(""); }}>Clear filters</Button></Card>
    <Card title={recordsTitle}><VisitsTable visits={filtered} label={recordsTitle} /></Card>
    <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
  </div>;
}

function OperationalSchedule({ projectId, service }: { projectId: string; service: boolean }) {
  const { data, update } = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const items = data.deliveries.filter((load) => load.projectId === projectId);
  const defaultReference = nextNumber(items.map((load) => load.reference), service ? "SV" : "PL", service ? 19 : 14, 3);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("load");
    try {
      const reference = value(form, "reference").toUpperCase();
      const purpose = service ? "service" : value(form, "purpose") as Purpose;
      const scheduledAt = value(form, "scheduledAt");
      const instructions = value(form, "instructions");
      const location = value(form, "location");
      const planned = service ? 1 : Number(value(form, "quantity"));
      if (!reference || (!service && purpose !== "plant-delivery" && purpose !== "plant-collection")
        || !scheduledAt || !Number.isFinite(Date.parse(scheduledAt)) || !location || !instructions
        || !Number.isFinite(planned) || planned <= 0) throw new Error("Complete the schedule and instructions for the marshal.");
      update((draft) => {
        if (draft.deliveries.some((load) => load.projectId === projectId && !load.orderId && load.reference.toUpperCase() === reference)) {
          throw new Error("This movement reference is already in the schedule.");
        }
        draft.deliveries.push({
          id, projectId, reference, purpose, scheduledAt, quantity: planned, status: "expected", routing: "pending",
          gate: value(form, "gate") || "Gate 1", unloadingLocation: location, instructions,
        });
      });
      router.push(page(gate, "load", id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title={service ? "Schedule service" : "Schedule movement"} />
    <Card title="Movement details">
      <form className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="Reference"><input name="reference" defaultValue={defaultReference} required /></Field>
          {!service && <Field label="Purpose"><select name="purpose" defaultValue="plant-delivery">
            <option value="plant-delivery">Plant delivery</option><option value="plant-collection">Plant collection</option>
          </select></Field>}
          {!service && <Field label="Number of units"><input name="quantity" type="number" min="1" step="1" defaultValue="1" required /></Field>}
          <Field label="Expected arrival"><input name="scheduledAt" type="datetime-local" defaultValue={DEMO_DATE + "T09:30"} required /></Field>
          <Field label="Gate"><input name="gate" defaultValue="Gate 1" required /></Field>
          <Field label="Unloading or service location"><input name="location" required /></Field>
        </div>
        <Field label="Instructions for traffic marshal"><textarea name="instructions" rows={3} placeholder="Direct the vehicle to the allocated bay." required /></Field>
        <SubmitError error={error} />
        <div className="actions">
          <Button type="submit">Save and request approval</Button>
          <ActionLink href={page(gate, service ? "services" : "plant")} variant="secondary">Cancel</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function isPlantHire(order: PurchaseOrder) {
  return order.reference.startsWith("PH-") || order.items.some((item) => item.unit === "week" && /hire/i.test(item.material));
}

function EquipmentMovementDetails({ load }: { load: Delivery }) {
  const { data } = useDemo();
  const visits = data.visits.filter((visit) => visit.deliveryId === load.id && visit.projectId === load.projectId);
  return <div className="stack">
    <PageTitle title={load.reference} subtitle={purposeLabels[load.purpose]} />
    <Card title="Equipment movement"><GateRecordTable label="Equipment movement" entries={[
        { label: "Reference", value: load.reference },
        { label: "Purpose", value: purposeLabels[load.purpose] },
        { label: "Expected arrival", value: when(load.scheduledAt) },
        { label: "Quantity", value: load.quantity === 1 ? "1 unit" : quantity(load.quantity, "units") },
        { label: "Status", value: load.status === "expected" ? "Scheduled" : load.status === "on-site" ? "On site" : "Departed" },
    ]} /></Card>
    <RoutingDetails route={load} />
    <Card title="Movement timeline">
      <VisitsTable visits={visits} label="Movement timeline" />
    </Card>
    <div className="actions">
      <ActionLink href={page(gate, "load", load.id)}>Gate record</ActionLink>
      <ActionLink href={page(gate, "movement")} variant="secondary">Schedule movement</ActionLink>
      <ActionLink href={page(gate, "plant")} variant="secondary">Back to plant and services</ActionLink>
    </div>
  </div>;
}

function EquipmentRegister() {
  const { data, projectId } = useDemo();
  const hires = data.orders.filter((order) => order.projectId === projectId && isPlantHire(order));
  return <Card title="Equipment hire">
    <DataTable label="Equipment hire" rows={hires} rowKey={(order) => order.id} empty="No equipment hire records yet." columns={[
      { key: "equipment", label: "Equipment", minWidth: "min(36vw, 12rem)", wrap: "words", sortValue: (order) => order.items[0].material, render: (order) => <ActionLink href={page(gate, "equipment", order.id)} variant="ghost">{order.items[0].material}</ActionLink> },
      { key: "reference", label: "Reference", minWidth: "6.5rem", wrap: "nowrap", sortValue: (order) => order.reference, render: (order) => order.reference },
      { key: "status", label: "Status", minWidth: "8.5rem", wrap: "nowrap", render: (order) => <Badge>{order.status === "completed" ? "Completed" : "Hire scheduled"}</Badge> },
      { key: "rate", label: "Rate", minWidth: "8rem", wrap: "nowrap", sortValue: (order) => order.items[0].unitPrice, render: (order) => gbp(order.items[0].unitPrice) + "/week" },
      { key: "cost", label: "Estimated cost", minWidth: "8rem", wrap: "nowrap", sortValue: orderValue, render: (order) => gbp(orderValue(order)) },
      { key: "action", label: "Action", render: (order) => <ActionLink href={page(gate, "equipment", order.id)} variant="secondary">View hire</ActionLink> },
    ]} />
  </Card>;
}

function PlantHireForm({ projectId, projectName }: { projectId: string; projectName: string }) {
  const { data, update } = useDemo();
  const router = useRouter();
  const [error, setError] = useState("");
  const [start, setStart] = useState("2026-12-14");
  const [end, setEnd] = useState("2026-12-21");
  const [rate, setRate] = useState("");
  const difference = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  const weeks = difference > 0 ? Math.ceil(difference / 7) : 0;
  const expected = weeks * Number(rate || 0);
  const defaultReference = nextNumber(data.orders.map((order) => order.reference), "PH", 23, 3);
  const suppliers = data.suppliers.filter((supplier) => supplier.companyId === data.company.id);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const id = newId("hire");
    try {
      const reference = value(form, "reference").toUpperCase();
      const equipment = value(form, "equipment");
      const supplierId = value(form, "supplier");
      if (!reference.startsWith("PH-")) throw new Error("Hire references use the PH- prefix.");
      if (!equipment || !start || !end || !weeks || !rate || !Number.isFinite(expected) || expected < 0) {
        throw new Error("Enter an equipment name, a valid hire period and a weekly rate.");
      }
      update((draft) => {
        if (draft.orders.some((order) => order.projectId === projectId && order.reference.toUpperCase() === reference)) {
          throw new Error("This hire reference already exists in the project.");
        }
        draft.orders.push({
          id, projectId, reference, supplierId, orderedAt: DEMO_DATE, status: "ordered",
          items: [{ id: newId("item"), material: equipment, specification: "Expected hire period: " + formatDate(start) + " to " + formatDate(end), quantity: weeks, unit: "week", unitPrice: Number(rate) }],
        });
      });
      router.push(page(gate, "hireSaved", id));
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="New plant hire" />
    <div className="detail-grid">
      <Card title="Plant hire details">
        <form className="stack" onSubmit={save}>
          <Field label="Equipment"><input name="equipment" placeholder="3 t dumper" required /></Field>
          <Field label="Supplier">
            <select name="supplier" defaultValue="" required>
              <option value="" disabled>Select supplier</option>
              {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Expected start"><input type="date" value={start} onChange={(event) => setStart(event.target.value)} required /></Field>
            <Field label="Expected off-hire"><input type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)} required /></Field>
            <Field label="Weekly hire rate (£)"><input type="number" min="0" step="0.01" value={rate} onChange={(event) => setRate(event.target.value)} required /></Field>
            <Field label="Order reference"><input name="reference" defaultValue={defaultReference} required /></Field>
          </div>
          <SubmitError error={error} />
          <div className="actions">
            <Button type="submit">Save hire record</Button>
            <ActionLink href={page(gate, "plant")} variant="secondary">Back to plant and services</ActionLink>
          </div>
        </form>
      </Card>
      <Card title="Hire summary"><DetailList items={[
        { label: "Project", value: projectName },
        { label: "Planned duration", value: weeks ? weeks + (weeks === 1 ? " week" : " weeks") : "—" },
        { label: "Estimated hire cost", value: gbp(expected) + " excl. VAT" },
      ]} /></Card>
    </div>
  </div>;
}

function PlantHireDetails({ order, saved }: { order: PurchaseOrder; saved: boolean }) {
  const { data } = useDemo();
  const line = order.items[0];
  const supplier = data.suppliers.find((entry) => entry.id === order.supplierId);
  return <div className="stack">
    <PageTitle title={saved ? "Hire saved" : order.reference} subtitle={saved ? order.reference : undefined} />
    <Card title="Hire and equipment"><GateRecordTable label="Hire and equipment" entries={[
      { label: "Equipment", value: line.material }, { label: "Supplier", value: supplier?.name ?? "—" },
      { label: "Hire period", value: line.specification || "—" }, { label: "Rate", value: gbp(line.unitPrice) + "/week" },
      { label: "Estimated hire cost", value: gbp(orderValue(order)) + " excl. VAT" },
      { label: "Status", value: order.status === "completed" ? "Completed" : "Hire scheduled" },
    ]} /></Card>
    <div className="actions">
      <ActionLink href={page(gate, "plant")}>Plant and services</ActionLink>
      <ActionLink href={page(gate, "movement")} variant="secondary">Schedule movement</ActionLink>
    </div>
  </div>;
}

export function OperationsFeature({ role, view }: { role: Role; view: string }) {
  const params = useSearchParams();
  const id = params?.get("id") ?? null;
  return role === "procurement"
    ? <ProcurementFeature key={view + "-" + (id ?? "")} view={view} id={id} />
    : <GateFeature key={view + "-" + (id ?? "")} view={view} id={id} />;
}
