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
        <EmptyState title="No record found" description="Choose a record in this project." action={<ActionLink href={page(base, view)}>{label}</ActionLink>} />
      </Card>
    </>
  );
}

function SubmitError({ error }: { error: string }) {
  return error ? <Notice title="Check this entry" tone="negative">{error}</Notice> : null;
}

function ProcurementFeature({ view, id }: { view: string; id: string | null }) {
  const { data, projectId } = useDemo();
  const project = data.projects.find((entry) => entry.id === projectId);
  const orders = data.orders.filter((order) => order.projectId === projectId);
  const suppliers = data.suppliers.filter((supplier) => supplier.companyId === project?.companyId);
  if (!project) return <Missing title="Procurement" base="/demo/main-manager" view="dashboard" label="Go to projects" />;

  if (view === "suppliers") return <SupplierDirectory suppliers={suppliers} />;
  if (view === "supplierNew") return <SupplierForm projectId={project.id} />;
  if (view === "supplier" || view === "supplierSaved") {
    const supplier = selectRecord(suppliers, id);
    if (!supplier) return <Missing title="Supplier" base={procurement} view="suppliers" label="Go to suppliers" />;
    return <SupplierDetails supplier={supplier} orders={orders} saved={view === "supplierSaved"} />;
  }
  if (view === "newOrder" || view === "new" || view === "create") {
    return <OrderForm projectId={project.id} suppliers={suppliers} projectName={project.name} />;
  }
  if (["orderDetail", "order", "schedule", "routing", "routeTwo", "scheduled", "loadNew"].includes(view)) {
    const order = selectRecord(orders, id);
    if (!order) return <Missing title="Purchase order" base={procurement} view="orders" label="Go to purchase orders" />;
    if (["schedule", "routing", "routeTwo", "scheduled", "loadNew"].includes(view)) {
      return <OrderSchedule key={order.id} order={order} expanded={view === "loadNew"} saved={view === "scheduled"} />;
    }
    return <OrderDetails order={order} />;
  }
  return <OrderDirectory mode={view === "completed" ? "completed" : view === "outstanding" ? "outstanding" : "all"} projectName={project.name} orders={orders} />;
}

function OrderDirectory({ mode, projectName, orders }: { mode: "all" | "outstanding" | "completed"; projectName: string; orders: PurchaseOrder[] }) {
  const { data } = useDemo();
  const [status, setStatus] = useState("");
  const stats = orders.map((order) => ({
    order,
    ...orderProgress(data, order),
    supplier: data.suppliers.find((supplier) => supplier.id === order.supplierId)?.name ?? "—",
  }));
  const rows = stats.filter((row) => (mode === "completed" ? row.status === "Completed" : mode === "outstanding" ? row.status !== "Completed" : true) && (!status || row.status === status));
  const title = mode === "completed" ? "Completed orders" : mode === "outstanding" ? "Outstanding orders" : "Purchase orders";
  return (
    <div className="stack">
      <PageTitle title={title} subtitle={projectName} action={<ActionLink href={page(procurement, "newOrder")}>Create purchase order</ActionLink>} />
      <Metrics items={[
        { label: "Open orders", value: stats.filter((row) => row.status !== "Completed").length, detail: projectName },
        { label: "Scheduled to arrive", value: stats.reduce((total, row) => total + row.expected.length, 0), detail: "Individual vehicle loads" },
        { label: "Open delivery exceptions", value: stats.reduce((total, row) => total + row.receipts.filter((receipt) => receipt.status === "exception").length, 0), detail: "Receipt follow-up" },
      ]} />
      <div className="actions">
        <ActionLink href={page(procurement, "orders")} variant="secondary">All orders</ActionLink>
        <ActionLink href={page(procurement, "outstanding")} variant="secondary">Outstanding</ActionLink>
        <ActionLink href={page(procurement, "completed")} variant="secondary">Completed</ActionLink>
        <ActionLink href={page(procurement, "suppliers")} variant="secondary">Suppliers</ActionLink>
      </div>
      <Card title={mode === "outstanding" ? "Open commitments" : "Orders"}>
        <div className="toolbar">
          <Field label="Status">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {["Draft", "Unscheduled", "Awaiting routing", "Scheduled", "Part received", "Completed"].map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
        </div>
        <DataTable
          rows={rows}
          rowKey={(row) => row.order.id}
          placeholder="Search order reference or supplier"
          empty={mode === "completed" ? "No completed orders match these filters." : "No purchase orders match these filters."}
          columns={[
            { key: "reference", label: "Order", sortValue: (row) => row.order.reference, render: (row) => <ActionLink href={page(procurement, "orderDetail", row.order.id)} variant="ghost">{row.order.reference}</ActionLink> },
            { key: "supplier", label: "Supplier", sortValue: (row) => row.supplier, render: (row) => row.supplier },
            { key: "total", label: "Order value", sortValue: (row) => orderValue(row.order), render: (row) => gbp(orderValue(row.order)) },
            { key: "balance", label: "Outstanding", sortValue: (row) => row.balance, render: (row) => quantity(row.balance, row.unit) },
            { key: "status", label: "Status", sortValue: (row) => row.status, render: (row) => <OrderStatus status={row.status} /> },
          ]}
        />
      </Card>
      {mode === "outstanding" && <Card title="Scheduled balances">
        <DataTable rows={rows} rowKey={(row) => row.order.id} columns={[
          { key: "order", label: "Order", render: (row) => row.order.reference },
          { key: "accepted", label: "Accepted", sortValue: (row) => row.accepted, render: (row) => quantity(row.accepted, row.unit) },
          { key: "scheduled", label: "Scheduled to arrive", sortValue: (row) => row.scheduled, render: (row) => quantity(row.scheduled, row.unit) },
          { key: "shortage", label: "Shortage", sortValue: (row) => row.shortage, render: (row) => quantity(row.shortage, row.unit) },
        ]} />
      </Card>}
    </div>
  );
}

function OrderForm({ projectId, suppliers, projectName }: { projectId: string; suppliers: Supplier[]; projectName: string }) {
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
    return <><PageTitle title="Create purchase order" subtitle={projectName} /><Card><EmptyState title="Add a supplier first" action={<ActionLink href={page(procurement, "supplierNew")}>Add supplier</ActionLink>} /></Card></>;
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
      <PageTitle title="Create purchase order" subtitle={projectName} />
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
          <Card title="Material and price">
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
              <Button type="button" variant="secondary" onClick={() => setLines((previous) => [...previous, Math.max(...previous) + 1])}>Add order item</Button>
              <DetailList items={[{ label: "Subtotal excluding VAT", value: gbp(subtotal) }]} />
            </div>
          </Card>
        </div>
        <SubmitError error={error} />
        <div className="actions">
          <Button type="submit">Schedule vehicle loads</Button>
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
    <PageTitle title={"Purchase order " + order.reference} subtitle={supplier?.name} action={<ActionLink href={page(procurement, "schedule", order.id)}>View load schedule</ActionLink>} />
    <Metrics items={[
      { label: "Order value", value: gbp(orderValue(order)), detail: "Excluding VAT" },
      { label: "Accepted", value: quantity(progress.accepted, progress.unit), detail: "Approved receipts" },
      { label: "Outstanding", value: quantity(progress.balance, progress.unit), detail: "Order balance" },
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
    <Card title="Material and price"><DataTable rows={order.items} rowKey={(item) => item.id} columns={[
      { key: "material", label: "Material", render: (item) => item.material, sortValue: (item) => item.material },
      { key: "specification", label: "Specification", render: (item) => item.specification || "—" },
      { key: "quantity", label: "Ordered", render: (item) => quantity(item.quantity, item.unit), sortValue: (item) => item.quantity },
      { key: "price", label: "Unit price", render: (item) => gbp(item.unitPrice), sortValue: (item) => item.unitPrice },
    ]} /></Card>
    <div className="actions">
      <ActionLink href={page(procurement, "orders")} variant="secondary">Back to orders</ActionLink>
      <ActionLink href={page(procurement, "schedule", order.id)}>View load schedule</ActionLink>
      {progress.receipts.length > 0 && <ActionLink href={page("/demo/supervisor", "receipt", progress.receipts[0].id)} variant="secondary">View accepted receipt</ActionLink>}
    </div>
  </div>;
}

function OrderSchedule({ order, expanded, saved }: { order: PurchaseOrder; expanded: boolean; saved: boolean }) {
  const { data, update } = useDemo();
  const [error, setError] = useState("");
  const [open, setOpen] = useState(expanded);
  const [editing, setEditing] = useState<Delivery>();
  const [message, setMessage] = useState(saved ? "The approved load is visible to the traffic marshal." : "");
  const supplier = data.suppliers.find((entry) => entry.id === order.supplierId);
  const loadRows = data.deliveries.filter((entry) => entry.projectId === order.projectId && entry.orderId === order.id);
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
      setMessage(reference + " saved. The site manager can now approve the routing.");
      setOpen(false);
      setEditing(undefined);
      setError("");
    } catch (error) { setError(errorText(error)); }
  }
  return <div className="stack">
    <PageTitle title="Schedule vehicle loads" subtitle={[order.reference, supplier?.name].filter(Boolean).join(" · ")} action={<Button onClick={() => { setOpen(true); setEditing(undefined); setError(""); }}>Add scheduled load</Button>} />
    {message && <Notice title="Schedule updated" tone="positive">{message}</Notice>}
    <Card title="Quantity check"><DetailList items={[
      { label: "Ordered", value: quantity(totalOrdered, unit || "across order items") },
      { label: "Scheduled", value: quantity(totalScheduled, unit || "across order items") },
      { label: "Unscheduled", value: quantity(Math.max(0, totalOrdered - totalScheduled), unit || "across order items") },
    ]} /></Card>
    {open && <Card title={editing ? "Edit scheduled load" : "Add a vehicle load"}>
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
          <Button type="submit">Save load and request routing approval</Button>
          <Button type="button" variant="secondary" onClick={() => { setOpen(false); setEditing(undefined); setError(""); }}>Cancel</Button>
        </div>
      </form>
    </Card>}
    <Card title="Load schedule">
      <DataTable rows={loadRows} rowKey={(load) => load.id} columns={[
        { key: "load", label: "Load", sortValue: (load) => load.reference, render: (load) => load.reference },
        { key: "date", label: "Expected arrival", sortValue: (load) => load.scheduledAt, render: (load) => when(load.scheduledAt) },
        { key: "quantity", label: "Quantity", sortValue: (load) => load.quantity, render: (load) => quantity(load.quantity, loadUnit(data, load)) },
        { key: "location", label: "Unloading location", render: (load) => load.unloadingLocation || "—" },
        { key: "routing", label: "Routing", render: (load) => <Badge tone={load.routing === "approved" ? "positive" : "warning"}>{load.routing === "approved" ? "Approved" : "Awaiting routing"}</Badge> },
        { key: "action", label: "Action", render: (load) => <div className="actions">
          {load.status === "expected" && <Button variant="ghost" onClick={() => { setEditing(load); setOpen(true); setError(""); }}>Edit {load.reference}</Button>}
          {load.routing === "approved"
            ? <ActionLink href={page(gate, "load", load.id)} variant="ghost">Open gate load</ActionLink>
            : <ActionLink href={page(site, "routing", load.id)} variant="ghost">Review routing as site manager</ActionLink>}
        </div> },
      ]} />
    </Card>
    {loadRows.some((load) => load.instructions) && <Card title="Instructions for traffic marshal">
      <DetailList items={loadRows.filter((load) => load.instructions).map((load) => ({ label: load.reference, value: load.instructions }))} />
    </Card>}
    <div className="actions">
      <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Back to order details</ActionLink>
      <ActionLink href={page(gate, "gate")} variant="secondary">Open gate operations</ActionLink>
    </div>
  </div>;
}

function SupplierDirectory({ suppliers }: { suppliers: Supplier[] }) {
  return <div className="stack">
    <PageTitle title="Suppliers" action={<ActionLink href={page(procurement, "supplierNew")}>Add supplier</ActionLink>} />
    <Card title="Supplier directory"><DataTable rows={suppliers} rowKey={(supplier) => supplier.id}
      placeholder="Search supplier directory"
      columns={[
        { key: "name", label: "Supplier", sortValue: (s) => s.name, render: (s) => <ActionLink href={page(procurement, "supplier", s.id)} variant="ghost">{s.name}</ActionLink> },
        { key: "email", label: "Email", render: (s) => s.email, sortValue: (s) => s.email },
        { key: "phone", label: "Phone", render: (s) => s.phone || "—" },
        { key: "address", label: "Address", render: (s) => s.address || "—" },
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
    <PageTitle title={supplier.name} subtitle="Supplier details" />
    {saved && <Notice title="Supplier saved" tone="positive">You can select this supplier when creating a purchase order.</Notice>}
    <Card title="Contact details"><DetailList items={[
      { label: "Company", value: supplier.name }, { label: "Work email", value: supplier.email },
      { label: "Phone", value: supplier.phone || "—" }, { label: "Address", value: supplier.address || "—" },
    ]} /></Card>
    <Card title="Project orders"><DataTable rows={orders.filter((order) => order.supplierId === supplier.id)} rowKey={(order) => order.id} columns={[
      { key: "reference", label: "Order", render: (order) => <ActionLink href={page(procurement, "orderDetail", order.id)} variant="ghost">{order.reference}</ActionLink>, sortValue: (order) => order.reference },
      { key: "date", label: "Order date", render: (order) => formatDate(order.orderedAt), sortValue: (order) => order.orderedAt },
      { key: "value", label: "Order value", render: (order) => gbp(orderValue(order)), sortValue: (order) => orderValue(order) },
    ]} /></Card>
    <div className="actions"><ActionLink href={page(procurement, "suppliers")} variant="secondary">Back to suppliers</ActionLink><ActionLink href={page(procurement, "newOrder")}>Create purchase order</ActionLink></div>
  </div>;
}

function GateFeature({ view, id }: { view: string; id: string | null }) {
  const { data, projectId } = useDemo();
  const project = data.projects.find((entry) => entry.id === projectId);
  const loads = data.deliveries.filter((load) => load.projectId === projectId);
  const visits = data.visits.filter((visit) => visit.projectId === projectId);
  if (!project) return <Missing title="Gate and logistics" base="/demo/main-manager" view="dashboard" label="Go to projects" />;

  if (view === "unexpected") return <UnexpectedArrival key={project.id} projectId={project.id} projectName={project.name} />;
  if (view === "movement" || view === "serviceForm") return <OperationalSchedule key={view} projectId={project.id} projectName={project.name} service={view === "serviceForm"} />;
  if (view === "hire") return <PlantHireForm projectId={project.id} projectName={project.name} />;
  if (view === "hireSaved" || view === "equipment") {
    const hires = data.orders.filter((order) => order.projectId === projectId && isPlantHire(order));
    const hire = selectRecord(hires, id);
    if (!hire && view === "equipment" && id) {
      const movement = loads.find((load) => load.id === id && load.purpose.startsWith("plant"));
      if (movement) return <EquipmentMovementDetails load={movement} projectName={project.name} />;
    }
    if (!hire) return <Missing title="Equipment hire" base={gate} view="plant" label="Go to plant and services" />;
    return <PlantHireDetails order={hire} saved={view === "hireSaved"} projectName={project.name} />;
  }
  if (view === "onSite" && !id) return <div className="stack">
    <PageTitle title="Vehicles on site" subtitle={project.name} action={<ActionLink href={page(gate, "unexpected")}>Log unexpected vehicle</ActionLink>} />
    <Card title="Active visits"><VisitsTable visits={visits.filter((visit) => !visit.departedAt)} showDepartureAction /></Card>
    <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
  </div>;
  if (["onSite", "arrivalSaved", "departureSaved", "reviewPending", "reviewSaved", "review", "historyRecord", "departure"].includes(view)) {
    const target = id
      ? selectRecord(visits, id)
      : view === "review" || view === "reviewPending"
        ? visits.find((visit) => visit.reviewStatus === "pending")
        : view === "onSite" || view === "departure"
          ? visits.find((visit) => !visit.departedAt)
          : selectRecord(visits, id);
    if (!target) return <Missing title="Vehicle visit" base={gate} view="gate" label="Go to gate" />;
    return <VisitDetails key={target.id + "-" + view} visit={target} view={view} projectName={project.name} />;
  }
  if (["load", "scan", "matched", "noRead", "arrival", "expected"].includes(view)) {
    const target = selectRecord(id ? loads : loads.filter((load) => load.routing === "approved" && load.status === "expected"), id);
    if (!target) return <Missing title="Expected load" base={gate} view="gate" label="Go to gate" />;
    if (view === "arrival") return <ExpectedArrival key={target.id} load={target} projectName={project.name} />;
    return <GateLoad load={target} view={view} projectName={project.name} />;
  }
  if (["history", "historyEmpty", "visits", "plant", "services"].includes(view)) {
    return <VehicleDirectory key={view} visits={visits} initialView={view} projectName={project.name} />;
  }
  return <GateDashboard key={project.id} visits={visits} loads={loads} projectName={project.name} />;
}

function gateRouting(load: Delivery | VehicleVisit): ReactNode {
  const routing = "routing" in load ? load.routing : load.reviewStatus;
  if (routing === "pending") return <Badge tone="warning">Awaiting site direction</Badge>;
  return <Badge tone="positive">Approved routing</Badge>;
}

function GateDashboard({ visits, loads, projectName }: { visits: VehicleVisit[]; loads: Delivery[]; projectName: string }) {
  const { data } = useDemo();
  const [date, setDate] = useState(DEMO_DATE);
  const [purpose, setPurpose] = useState("");
  const expected = loads
    .filter((load) => load.status === "expected" && (!date || load.scheduledAt.startsWith(date)) && (!purpose || load.purpose === purpose))
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const onSite = visits.filter((visit) => !visit.departedAt);
  const departed = visits.filter((visit) => visit.departedAt && (!date || visit.departedAt.startsWith(date)));
  const next = expected.find((load) => load.routing === "approved");
  const statusSubtitle = date ? projectName + " · " + formatDate(date) : projectName;
  return <div className="stack">
    <PageTitle title="Gate and logistics" subtitle={statusSubtitle} action={<ActionLink href={page(gate, "unexpected")}>Log unexpected vehicle</ActionLink>} />
    <Metrics items={[
      { label: "Expected loads", value: expected.length },
      { label: "On site", value: onSite.length },
      { label: "Departed", value: departed.length },
      { label: "Awaiting direction", value: onSite.filter((visit) => visit.reviewStatus === "pending").length },
    ]} />
    <div className="actions">
      <ActionLink href={page(gate, "history")} variant="secondary">Vehicle history</ActionLink>
      <ActionLink href={page(gate, "plant")} variant="secondary">Plant movements</ActionLink>
      <ActionLink href={page(gate, "services")} variant="secondary">Service vehicles</ActionLink>
    </div>
    <div className="detail-grid">
      <Card title="Expected loads">
        <div className="form-grid">
          <Field label="Schedule date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
          <Field label="Purpose"><select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
            <option value="">All operational purposes</option>
            {operationsPurposes.map((entry) => <option key={entry} value={entry}>{purposeLabels[entry]}</option>)}
          </select></Field>
        </div>
        <DataTable rows={expected} rowKey={(load) => load.id}
          placeholder="Search expected loads" empty="No expected operational vehicles match these filters." columns={[
            { key: "time", label: "Time", render: (load) => date ? time(load.scheduledAt) : when(load.scheduledAt), sortValue: (load) => load.scheduledAt },
            { key: "load", label: "Load", render: (load) => <ActionLink href={page(gate, "load", load.id)} variant="ghost">{load.reference}</ActionLink>, sortValue: (load) => load.reference },
            { key: "purpose", label: "Purpose", render: (load) => purposeLabels[load.purpose], sortValue: (load) => purposeLabels[load.purpose] },
            { key: "quantity", label: "Expected", render: (load) => load.purpose === "service" ? "—" : quantity(load.quantity, loadUnit(data, load)) },
            { key: "location", label: "Unloading location", render: (load) => load.routing === "approved" ? load.unloadingLocation : "Awaiting routing" },
          ]} />
        <Button variant="ghost" onClick={() => { setDate(""); setPurpose(""); }}>Show all scheduled dates</Button>
      </Card>
      <div className="stack">
        {next && <Card title={"Next approved load · " + next.reference}>
          <DetailList items={[
            { label: "Expected", value: time(next.scheduledAt) + " · " + quantity(next.quantity, loadUnit(data, next)) },
            { label: "Unloading location", value: next.unloadingLocation },
            { label: "Gate", value: next.gate },
          ]} />
          <ActionLink href={page(gate, "load", next.id)}>Open expected load</ActionLink>
        </Card>}
        <Card title="Gate status"><DetailList items={[
          { label: "Gate", value: "Gate 1" },
          { label: "Number plate capture", value: "Simulated ANPR" },
          { label: "Operational purposes", value: "Material, plant and service vehicles" },
        ]} /></Card>
      </div>
    </div>
    <Card title="On-site vehicles">
      <VisitsTable visits={onSite} showDepartureAction />
    </Card>
    <Card title="Completed vehicle visits">
      <VisitsTable visits={departed} />
    </Card>
  </div>;
}

function PurposeSelect({ name, defaultValue }: { name: string; defaultValue?: Purpose }) {
  return <select name={name} defaultValue={defaultValue ?? ""} required>
    <option value="" disabled>Select an operational purpose</option>
    {operationsPurposes.map((purpose) => <option key={purpose} value={purpose}>{purposeLabels[purpose]}</option>)}
  </select>;
}

function GateLoad({ load, view, projectName }: { load: Delivery; view: string; projectName: string }) {
  const { data } = useDemo();
  const order = data.orders.find((entry) => entry.id === load.orderId && entry.projectId === load.projectId);
  const item = order?.items.find((entry) => entry.id === load.itemId);
  const supplier = data.suppliers.find((entry) => entry.id === order?.supplierId);
  const priorVisit = data.visits.find((visit) => visit.projectId === load.projectId && visit.deliveryId === load.id);
  const eligible = load.status === "expected" && load.routing === "approved" && !priorVisit;
  const scan = eligible && view === "scan";
  const match = eligible && view === "matched";
  const noRead = eligible && view === "noRead";
  const title = scan ? "Scan number plate" : match ? "Number plate matched" : noRead ? "Number plate not read" : "Expected load " + load.reference;
  return <div className="stack">
    <PageTitle title={title} subtitle={projectName + " · " + [order?.reference, load.reference].filter(Boolean).join(" · ")} />
    {scan && <Notice title="Reading number plate">Choose a simulated result to test the match and manual-entry journeys.</Notice>}
    {match && <Card title="Check match">
      <DetailList items={[
        { label: "Plate read", value: fakePlate(load) },
        { label: "Capture", value: "Simulated ANPR" },
      ]} />
    </Card>}
    {noRead && <Notice title="No plate read" tone="warning">Enter the registration manually or retry the demonstration scan.</Notice>}
    <div className="detail-grid">
      <Card title="Scheduled load"><DetailList items={[
        { label: "Order / load", value: [order?.reference, load.reference].filter(Boolean).join(" · ") },
        { label: "Supplier", value: supplier?.name ?? "—" },
        { label: "Material or purpose", value: item?.material ?? purposeLabels[load.purpose] },
        { label: "Expected quantity", value: load.purpose === "service" ? "—" : quantity(load.quantity, loadUnit(data, load)) },
        { label: "Expected arrival", value: when(load.scheduledAt) },
        { label: "Gate", value: load.gate },
      ]} /></Card>
      <RoutingDetails route={load} />
    </div>
    <div className="actions">
      {eligible && <>
        {scan ? <>
          <ActionLink href={page(gate, "matched", load.id)}>Simulate matched plate</ActionLink>
          <ActionLink href={page(gate, "noRead", load.id)} variant="secondary">Simulate no read</ActionLink>
        </> : match
          ? <ActionLink href={page(gate, "arrival", load.id) + "&capture=simulated-anpr"}>Confirm matched arrival</ActionLink>
          : <ActionLink href={page(gate, "scan", load.id)}>{noRead ? "Retry scan" : "Scan number plate"}</ActionLink>}
        <ActionLink href={page(gate, "arrival", load.id)} variant="secondary">{match ? "Correct registration manually" : "Enter registration manually"}</ActionLink>
      </>}
      {priorVisit && <ActionLink href={page(gate, priorVisit.departedAt ? "historyRecord" : "onSite", priorVisit.id)}>Open vehicle visit</ActionLink>}
      {load.routing === "pending" && <ActionLink href={page(site, "routing", load.id)}>Review routing as site manager</ActionLink>}
      {order && <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Purchase order</ActionLink>}
      <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
    </div>
  </div>;
}

function RoutingDetails({ route }: { route: Delivery | VehicleVisit }) {
  const awaiting = "routing" in route ? route.routing === "pending" : route.reviewStatus === "pending";
  return <Card title="Instructions for traffic marshal"><DetailList items={[
    { label: "Routing status", value: gateRouting(route) },
    { label: "Unloading location", value: awaiting ? "Awaiting direction" : route.unloadingLocation || "—" },
    { label: "Instructions", value: awaiting ? "Hold the vehicle at the gate until the site manager confirms where to direct it." : route.instructions || "—" },
  ]} /></Card>;
}

function fakePlate(load: Delivery) {
  if (load.reference === "L-01") return "AB26 CDE";
  return load.purpose === "service" ? "HG26 PXL" : load.purpose.startsWith("plant") ? "KM26 TLP" : "FN26 WHM";
}

function ExpectedArrival({ load, projectName }: { load: Delivery; projectName: string }) {
  const { data, update } = useDemo();
  const query = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState("");
  const captured = query?.get("capture") === "simulated-anpr";
  const prior = data.visits.find((visit) => visit.projectId === load.projectId && visit.deliveryId === load.id);
  if (prior || load.status !== "expected" || load.routing !== "approved") {
    return <div className="stack">
      <PageTitle title="Record vehicle arrival" subtitle={load.reference} />
      <Notice title={prior ? "Arrival already recorded" : "Routing approval required"} tone="warning">
        {prior ? "Open the existing visit to inspect or record its departure." : "The site manager must approve routing before the marshal can direct this load."}
      </Notice>
      {prior
        ? <ActionLink href={page(gate, prior.departedAt ? "historyRecord" : "onSite", prior.id)}>Open existing visit</ActionLink>
        : <ActionLink href={page(site, "routing", load.id)}>Review routing as site manager</ActionLink>}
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
    <PageTitle title="Record vehicle arrival" subtitle={projectName + " · " + load.gate + " · " + load.reference} />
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

function UnexpectedArrival({ projectId, projectName }: { projectId: string; projectName: string }) {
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
    <PageTitle title="Log unexpected vehicle" subtitle={projectName} />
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
      <div className="stack">
        <Notice title="Awaiting routing" tone="warning">Hold the vehicle at the gate and ask the site manager to confirm the location.</Notice>
        <Card title="Operational purposes"><DetailList items={[
          { label: "Materials", value: "Delivery or collection" }, { label: "Plant", value: "Delivery or collection" }, { label: "Service", value: "Service vehicle" },
        ]} /></Card>
      </div>
    </div>
  </div>;
}

function VisitDetails({ visit, view, projectName }: { visit: VehicleVisit; view: string; projectName: string }) {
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
  const minutes = turnaround(visit);
  const defaultDeparture = visit.id === "visit-0462" ? DEMO_DATE + "T08:52" : visit.arrivedAt.slice(0, 16);
  const [departureAt, setDepartureAt] = useState(defaultDeparture);
  const previewMinutes = departureAt ? turnaround({ ...visit, departedAt: departureAt }) : null;
  const title = view === "arrivalSaved" ? "Arrival recorded" : view === "departureSaved" ? "Departure recorded" :
    review ? "Routing review pending" : showDeparture ? "Record vehicle departure" : view === "reviewSaved" ? "Routing approved" : "Vehicle record " + visit.reference;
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
    <PageTitle title={title} subtitle={[projectName, visit.gate, visit.reference].join(" · ")} />
    {view === "arrivalSaved" && <Notice title="Vehicle on site" tone="positive">The visit is available to goods receiving.</Notice>}
    {visit.departedAt && view === "departureSaved" && <Notice title="Visit closed" tone="positive">The departure and turnaround are visible in vehicle history.</Notice>}
    {review && <Notice title="Pending site manager review" tone="warning">Hold the vehicle at the gate until routing is approved.</Notice>}
    <div className="detail-grid">
      <Card title="Vehicle visit"><DetailList items={[
        { label: "Gate record", value: visit.reference },
        { label: "Number plate", value: visit.registration },
        { label: "Capture method", value: visit.capture === "simulated-anpr" ? "Simulated ANPR" : "Manual" },
        { label: "Purpose", value: purposeLabels[visit.purpose] },
        { label: "Order / load", value: [order?.reference, load?.reference].filter(Boolean).join(" · ") || "Unexpected visit" },
        { label: "Arrival", value: when(visit.arrivedAt) },
        { label: "Departure", value: visit.departedAt ? when(visit.departedAt) : "On site" },
        { label: "Turnaround", value: minutes === null ? "—" : minutes + " min" },
        { label: "Receipt", value: receipt ? receipt.reference + " · " + quantity(receipt.accepted, load ? loadUnit(data, load) : "t") + " accepted" : "—" },
        { label: "Notes", value: visit.notes || "—" },
      ]} /></Card>
      {showDeparture ? (
        <Card title="Departure"><form className="stack" onSubmit={depart}>
          <Field label="Exit gate"><input name="exitGate" defaultValue={visit.gate} required /></Field>
          <Field label="Departure time"><input name="at" type="datetime-local" value={departureAt} onChange={(event) => setDepartureAt(event.target.value)} min={visit.arrivedAt.slice(0, 16)} required /></Field>
          <Field label="Departure notes"><textarea name="notes" rows={2} /></Field>
          <DetailList items={[{ label: "Calculated turnaround", value: previewMinutes === null ? "—" : previewMinutes + " min" }]} />
          <SubmitError error={error} />
          <Button type="submit">Record departure</Button>
        </form></Card>
      ) : <RoutingDetails route={visit} />}
    </div>
    <div className="actions">
      {open && !showDeparture && <ActionLink href={page(gate, "onSite", visit.id)}>{review ? "Record departure" : "Open on-site visit"}</ActionLink>}
      {review && <ActionLink href={page(site, "exceptions", visit.id)} variant="secondary">Review routing as site manager</ActionLink>}
      {load && <ActionLink href={page("/demo/supervisor", "receiving")} variant="secondary">Goods receiving</ActionLink>}
      {order && <ActionLink href={page(procurement, "orderDetail", order.id)} variant="secondary">Purchase order</ActionLink>}
      <ActionLink href={page(gate, "history")} variant="secondary">Vehicle history</ActionLink>
      <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
    </div>
  </div>;
}

function VisitsTable({ visits, showDepartureAction = false }: { visits: VehicleVisit[]; showDepartureAction?: boolean }) {
  return <DataTable rows={visits} rowKey={(visit) => visit.id}
    placeholder="Search registration or visit" empty={showDepartureAction ? "No vehicles currently on site." : "No vehicle visits match these filters."}
    columns={[
      { key: "reference", label: "Visit", sortValue: (visit) => visit.reference, render: (visit) => <ActionLink href={page(gate, visit.departedAt ? "historyRecord" : "onSite", visit.id)} variant="ghost">{visit.reference}</ActionLink> },
      { key: "plate", label: "Registration", render: (visit) => visit.registration, sortValue: (visit) => visit.registration },
      { key: "purpose", label: "Purpose", render: (visit) => purposeLabels[visit.purpose], sortValue: (visit) => purposeLabels[visit.purpose] },
      { key: "arrival", label: "Arrived", render: (visit) => when(visit.arrivedAt), sortValue: (visit) => visit.arrivedAt },
      { key: "departure", label: "Departed", render: (visit) => visit.departedAt ? time(visit.departedAt) : <Badge tone={visit.reviewStatus === "pending" ? "warning" : "neutral"}>{visit.reviewStatus === "pending" ? "Awaiting direction" : "On site"}</Badge>, sortValue: (visit) => visit.departedAt ?? "" },
      { key: "turnaround", label: "Turnaround", sortValue: (visit) => turnaround(visit) ?? -1, render: (visit) => visit.departedAt ? (turnaround(visit) ?? 0) + " min" : "—" },
    ]} />;
}

function VehicleDirectory({ visits, initialView, projectName }: { visits: VehicleVisit[]; initialView: string; projectName: string }) {
  const { data, projectId } = useDemo();
  const [date, setDate] = useState(initialView === "historyEmpty" ? "2026-12-01" : "");
  const [purpose, setPurpose] = useState<Purpose | "">(initialView === "services" ? "service" : "");
  const [status, setStatus] = useState("");
  const title = initialView === "plant" ? "Plant and services" : initialView === "services" ? "Service vehicles" : "Vehicle history";
  const allowed = (p: Purpose) => initialView === "plant" ? p.startsWith("plant") : initialView === "services" ? p === "service" : true;
  const filtered = visits.filter((visit) => allowed(visit.purpose) && (!date || visit.arrivedAt.startsWith(date)) &&
    (!purpose || visit.purpose === purpose) && (!status || (status === "departed" ? !!visit.departedAt : !visit.departedAt)));
  const planned = data.deliveries.filter((load) => load.projectId === projectId && allowed(load.purpose) && load.status === "expected" && (!date || load.scheduledAt.startsWith(date)));
  return <div className="stack">
    <PageTitle title={title} subtitle={projectName} action={
      <ActionLink href={page(gate, initialView === "plant" ? "hire" : initialView === "services" ? "serviceForm" : "unexpected")}>
        {initialView === "plant" ? "Create plant hire" : initialView === "services" ? "Schedule service visit" : "Log unexpected vehicle"}
      </ActionLink>
    } />
    {(initialView === "plant" || initialView === "services") && <div className="actions">
      <ActionLink href={page(gate, "plant")} variant="secondary">Plant movements</ActionLink>
      {initialView === "plant" && <ActionLink href={page(gate, "movement")} variant="secondary">Schedule plant movement</ActionLink>}
      <ActionLink href={page(gate, "services")} variant="secondary">Service vehicles</ActionLink>
      <ActionLink href={page(gate, "unexpected")} variant="secondary">Log unexpected vehicle</ActionLink>
    </div>}
    {initialView === "plant" && <EquipmentRegister />}
    {(initialView === "plant" || initialView === "services") && <Card title="Scheduled movements">
      <DataTable rows={planned} rowKey={(load) => load.id} columns={[
        { key: "reference", label: "Load", render: (load) => <ActionLink href={page(gate, initialView === "plant" ? "equipment" : "load", load.id)} variant="ghost">{load.reference}</ActionLink>, sortValue: (load) => load.reference },
        { key: "when", label: "Expected arrival", render: (load) => when(load.scheduledAt), sortValue: (load) => load.scheduledAt },
        { key: "purpose", label: "Purpose", render: (load) => purposeLabels[load.purpose] },
        { key: "location", label: "Unloading location", render: (load) => load.routing === "approved" ? load.unloadingLocation : "Awaiting routing" },
      ]} />
    </Card>}
    <Card title="Filters"><div className="form-grid">
      <Field label="Arrival date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
      <Field label="Purpose"><select value={purpose} onChange={(event) => setPurpose(event.target.value as Purpose | "")}>
        <option value="">All operational purposes</option>
        {operationsPurposes.filter(allowed).map((item) => <option key={item} value={item}>{purposeLabels[item]}</option>)}
      </select></Field>
      <Field label="Status"><select value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option><option value="on-site">On site</option><option value="departed">Departed</option>
      </select></Field>
    </div><Button variant="ghost" onClick={() => { setDate(""); setPurpose(""); setStatus(""); }}>Clear filters</Button></Card>
    <Card title="Vehicle records"><VisitsTable visits={filtered} /></Card>
    <ActionLink href={page(gate, "gate")} variant="secondary">Back to gate</ActionLink>
  </div>;
}

function OperationalSchedule({ projectId, projectName, service }: { projectId: string; projectName: string; service: boolean }) {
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
    <PageTitle title={service ? "Schedule service visit" : "Schedule plant movement"} subtitle={projectName} />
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
          <Button type="submit">Save and request routing approval</Button>
          <ActionLink href={page(gate, service ? "services" : "plant")} variant="secondary">Cancel</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function isPlantHire(order: PurchaseOrder) {
  return order.reference.startsWith("PH-") || order.items.some((item) => item.unit === "week" && /hire/i.test(item.material));
}

function EquipmentMovementDetails({ load, projectName }: { load: Delivery; projectName: string }) {
  const { data } = useDemo();
  const visits = data.visits.filter((visit) => visit.deliveryId === load.id && visit.projectId === load.projectId);
  return <div className="stack">
    <PageTitle title={"Equipment " + load.reference} subtitle={projectName + " · " + purposeLabels[load.purpose]} />
    <div className="detail-grid">
      <Card title="Equipment movement"><DetailList items={[
        { label: "Reference", value: load.reference },
        { label: "Purpose", value: purposeLabels[load.purpose] },
        { label: "Expected arrival", value: when(load.scheduledAt) },
        { label: "Quantity", value: load.quantity === 1 ? "1 unit" : quantity(load.quantity, "units") },
        { label: "Status", value: load.status === "expected" ? "Scheduled" : load.status === "on-site" ? "On site" : "Departed" },
      ]} /></Card>
      <RoutingDetails route={load} />
    </div>
    <Card title="Movement timeline">
      <VisitsTable visits={visits} />
    </Card>
    <div className="actions">
      <ActionLink href={page(gate, "load", load.id)}>Open gate schedule record</ActionLink>
      <ActionLink href={page(gate, "movement")} variant="secondary">Record equipment movement</ActionLink>
      <ActionLink href={page(gate, "plant")} variant="secondary">Back to plant and services</ActionLink>
    </div>
  </div>;
}

function EquipmentRegister() {
  const { data, projectId } = useDemo();
  const hires = data.orders.filter((order) => order.projectId === projectId && isPlantHire(order));
  return <Card title="Equipment hire">
    <DataTable rows={hires} rowKey={(order) => order.id} empty="No equipment hire records yet." columns={[
      { key: "equipment", label: "Equipment", sortValue: (order) => order.items[0].material, render: (order) => <ActionLink href={page(gate, "equipment", order.id)} variant="ghost">{order.items[0].material}</ActionLink> },
      { key: "reference", label: "Reference", sortValue: (order) => order.reference, render: (order) => order.reference },
      { key: "status", label: "Status", render: (order) => <Badge>{order.status === "completed" ? "Completed" : "Hire scheduled"}</Badge> },
      { key: "rate", label: "Rate", sortValue: (order) => order.items[0].unitPrice, render: (order) => gbp(order.items[0].unitPrice) + "/week" },
      { key: "cost", label: "Estimated cost", sortValue: orderValue, render: (order) => gbp(orderValue(order)) },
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
    <PageTitle title="Create plant hire" subtitle={projectName} />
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

function PlantHireDetails({ order, saved, projectName }: { order: PurchaseOrder; saved: boolean; projectName: string }) {
  const { data } = useDemo();
  const line = order.items[0];
  const supplier = data.suppliers.find((entry) => entry.id === order.supplierId);
  return <div className="stack">
    <PageTitle title={saved ? "Hire record saved" : "Equipment " + order.reference} subtitle={projectName + " · " + order.reference} />
    {saved && <Notice title="Hire added" tone="positive">{line.material} · {gbp(line.unitPrice)}/week</Notice>}
    <Card title="Hire and equipment"><DetailList items={[
      { label: "Equipment", value: line.material }, { label: "Supplier", value: supplier?.name ?? "—" },
      { label: "Hire period", value: line.specification || "—" }, { label: "Rate", value: gbp(line.unitPrice) + "/week" },
      { label: "Estimated hire cost", value: gbp(orderValue(order)) + " excl. VAT" },
      { label: "Status", value: order.status === "completed" ? "Completed" : "Hire scheduled" },
    ]} /></Card>
    <div className="actions">
      <ActionLink href={page(gate, "plant")}>Open plant and services</ActionLink>
      <ActionLink href={page(gate, "movement")} variant="secondary">Record equipment movement</ActionLink>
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
