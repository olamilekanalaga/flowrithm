"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { RecordsBarChart, RecordsDonutChart } from "@/components/records-charts";
import {
  ActionLink,
  Badge,
  Button,
  Card,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  Metrics,
  Notice,
  PageTitle,
} from "@/components/ui";
import { DEMO_DATE, demoUsers, formatDate, gbp, invoiceValue, newId, useDemo, variance } from "@/lib/demo";
import type {
  Delivery,
  DemoData,
  GoodsReceipt,
  Invoice,
  OrderItem,
  PurchaseOrder,
  Role,
  VehicleVisit,
} from "@/lib/models";
import { demoProjectBudget, deliveryDraftQuantity } from "./receiving-finance-mock";

type FeatureRole = "supervisor" | "finance";
type FeatureProps = { role: Role; view: string };
type ReceiptSource = {
  delivery: Delivery;
  order: PurchaseOrder;
  item: OrderItem;
  visit: VehicleVisit;
};
type ReceiptEntry = ReceiptSource & { receipt: GoodsReceipt };

function href(role: FeatureRole, view: string, record?: string) {
  const path = "/demo/" + role + "/" + view;
  return record ? path + "?record=" + encodeURIComponent(record) : path;
}

function currentTime(value: string) {
  return /T(\d{2}:\d{2})/.exec(value)?.[1] ?? "—";
}

function dateTime(value?: string) {
  return value ? formatDate(value) + " · " + currentTime(value) : "—";
}

function quantity(value: number, unit: string) {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 }).format(value) + " " + unit;
}

function rate(value: number, unit: string) {
  return gbp(value) + " / " + unit;
}

function moneyRound(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function receiptSource(data: DemoData, projectId: string, visit: VehicleVisit): ReceiptSource | null {
  if (visit.projectId !== projectId || visit.purpose !== "material-delivery") return null;
  const delivery = data.deliveries.find((entry) => entry.projectId === projectId && entry.id === visit.deliveryId);
  const order = data.orders.find((entry) => entry.projectId === projectId && entry.id === delivery?.orderId);
  const item = order?.items.find((entry) => entry.id === delivery?.itemId);
  return delivery && order && item ? { delivery, order, item, visit } : null;
}

function receiptEntries(data: DemoData, projectId: string): ReceiptEntry[] {
  return data.receipts.flatMap((receipt) => {
    if (receipt.projectId !== projectId) return [];
    const visit = data.visits.find((entry) => entry.projectId === projectId && entry.id === receipt.visitId);
    const source = visit ? receiptSource(data, projectId, visit) : null;
    return source?.delivery.id === receipt.deliveryId ? [{ ...source, receipt }] : [];
  });
}

function receiptQueue(data: DemoData, projectId: string): ReceiptSource[] {
  const received = data.receipts.filter((receipt) => receipt.projectId === projectId);
  const processedVisits = new Set(received.map((receipt) => receipt.visitId));
  const processedLoads = new Set(received.map((receipt) => receipt.deliveryId));
  return data.visits.flatMap((visit) => {
    if (processedVisits.has(visit.id) || (visit.deliveryId && processedLoads.has(visit.deliveryId))) return [];
    const source = receiptSource(data, projectId, visit);
    return source ? [source] : [];
  });
}

function invoiceStatus(data: DemoData, invoice: Invoice) {
  if (invoice.status === "paid") return { label: "Paid", tone: "positive" } as const;
  const difference = variance(data, invoice);
  if (difference === null) return { label: "Awaiting receipt", tone: "neutral" } as const;
  if (Math.abs(difference) >= 0.01) return { label: "Quantity or rate mismatch", tone: "warning" } as const;
  return { label: invoice.status === "resolved" ? "Resolved · unpaid" : "Matched · unpaid", tone: "positive" } as const;
}

function supplierName(data: DemoData, id: string) {
  return data.suppliers.find((supplier) => supplier.id === id && supplier.companyId === data.company.id)?.name ?? "Supplier";
}

function deliveryLabel(source: ReceiptSource) {
  return source.delivery.reference + " · " + source.order.reference;
}

function isSampleLoad(source: Pick<ReceiptSource, "order" | "delivery">) {
  return source.order.reference === "PO-1042" && source.delivery.reference === "L-01";
}

function nextReceiptReference(receipts: GoodsReceipt[], source: ReceiptSource) {
  if (isSampleLoad(source) && !receipts.some((receipt) => receipt.reference === "GR-0291")) return "GR-0291";
  const last = receipts.reduce((maximum, receipt) => {
    const sequence = Number(/^GR-(\d+)$/.exec(receipt.reference)?.[1]);
    return Number.isFinite(sequence) ? Math.max(maximum, sequence) : maximum;
  }, 291);
  return "GR-" + String(last + 1).padStart(4, "0");
}

function operationRecord(role: "procurement" | "traffic-marshal", view: string, record: string) {
  return "/demo/" + role + "/" + view + "?id=" + encodeURIComponent(record);
}

function unavailable(role: FeatureRole, title: string) {
  return (
    <Card>
      <EmptyState title={title} action={<ActionLink href={href(role, "dashboard")}>{role === "supervisor" ? "Back to receipts" : "Back to overview"}</ActionLink>} />
    </Card>
  );
}

function localFile(form: FormData, name: string) {
  const value = form.get(name);
  return value instanceof File && value.name && value.size ? value.name : undefined;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The change could not be saved.";
}

function ReceivingDashboard({ data, projectId }: { data: DemoData; projectId: string }) {
  const queue = receiptQueue(data, projectId);
  const receipts = receiptEntries(data, projectId);
  const recent = [...receipts].sort((a, b) => b.receipt.recordedAt.localeCompare(a.receipt.recordedAt)).slice(0, 5);
  const upcoming = data.deliveries.filter((load) =>
    load.projectId === projectId && load.purpose === "material-delivery" && load.status === "expected",
  );
  const dueToday = data.deliveries.filter((load) =>
    load.projectId === projectId && load.purpose === "material-delivery" && load.scheduledAt.slice(0, 10) === DEMO_DATE,
  );
  return (
    <div className="stack">
      <PageTitle title="Receipts" action={<ActionLink href={href("supervisor", "history")} variant="secondary">Receipt history</ActionLink>} />
      <Card title="Awaiting receipt approval">
        <DataTable
          label="Receipts awaiting approval"
          rows={queue}
          search={false}
          rowKey={(row) => row.visit.id}
          columns={[
            { key: "load", label: "Load", minWidth: 152, wrap: "nowrap", sortValue: deliveryLabel, render: (row) => <ActionLink href={href("supervisor", "approve", row.visit.id)} variant="ghost">{deliveryLabel(row)}</ActionLink> },
            { key: "expected", label: "Expected", minWidth: 106, wrap: "nowrap", sortValue: (row) => row.delivery.quantity, render: (row) => quantity(row.delivery.quantity, row.item.unit) },
            { key: "arrival", label: "Gate arrival", minWidth: 176, wrap: "nowrap", sortValue: (row) => row.visit.arrivedAt, render: (row) => dateTime(row.visit.arrivedAt) },
            { key: "state", label: "Status", minWidth: 146, wrap: "nowrap", render: () => <Badge>Review required</Badge> },
          ]}
          empty="No goods receipts awaiting approval."
        />
      </Card>
      <Metrics items={[
        { label: "Expected today", value: dueToday.length },
        { label: "Awaiting approval", value: queue.length },
        { label: "Receipt exceptions", value: receipts.filter(({ receipt }) => receipt.status === "exception").length },
      ]} />
      <Card title="Recent receipts"><ReceiptTable entries={recent} search={false} empty="No goods receipts recorded." /></Card>
      <Card title="Upcoming loads">
        <DataTable label="Upcoming material loads" rows={upcoming} search={false} rowKey={(load) => load.id} empty="No upcoming material deliveries." columns={[
          { key: "reference", label: "Load", minWidth: 106, wrap: "nowrap" },
          { key: "scheduledAt", label: "Expected", minWidth: 176, wrap: "nowrap", sortValue: (load) => load.scheduledAt, render: (load) => dateTime(load.scheduledAt) },
          { key: "unloadingLocation", label: "Location", minWidth: 204, wrap: "words" },
          { key: "routing", label: "Status", minWidth: 146, wrap: "nowrap", render: (load) => <Badge>{load.routing === "approved" ? "Scheduled" : "Routing pending"}</Badge> },
        ]} />
      </Card>
      <div className="actions">
        <ActionLink href="/demo/traffic-marshal/dashboard" variant="secondary">View gate operations</ActionLink>
      </div>
    </div>
  );
}

function ReceiptApproval({ data, source }: { data: DemoData; source: ReceiptSource }) {
  const router = useRouter();
  const { update } = useDemo();
  const { delivery, item, visit, order } = source;
  const initial = deliveryDraftQuantity(delivery, order);
  const [draft, setDraft] = useState<Omit<GoodsReceipt, "id" | "reference" | "recordedAt" | "status"> | null>(null);
  const [error, setError] = useState("");
  const [proofName, setProofName] = useState("");
  const [draftValues, setDraftValues] = useState({
    delivered: initial,
    accepted: initial,
    rejected: 0,
    damage: "None recorded",
    notes: initial < delivery.quantity ? "Short delivery" : "",
  });

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const values = new FormData(event.currentTarget);
    const delivered = Number(values.get("delivered"));
    const accepted = Number(values.get("accepted"));
    const rejected = Number(values.get("rejected"));
    const damage = String(values.get("damage") ?? "None recorded");
    const damaged = damage !== "None recorded";
    const notes = String(values.get("notes") ?? "").trim();
    if ([delivered, accepted, rejected].some((value) => !Number.isFinite(value) || value < 0)) {
      setError("Enter valid non-negative quantities.");
      return;
    }
    if (Math.abs(delivered - accepted - rejected) > 0.0009) {
      setError("Accepted and rejected quantities must add up to delivered quantity.");
      return;
    }
    const shortage = Math.max(0, Math.round((delivery.quantity - delivered) * 1000) / 1000);
    if ((rejected > 0 || damaged) && !notes) {
      setError("Add a note for damage or rejected material.");
      return;
    }
    setDraftValues({ delivered, accepted, rejected, damage, notes });
    setDraft({
      projectId: delivery.projectId,
      deliveryId: delivery.id,
      visitId: visit.id,
      delivered,
      accepted,
      rejected,
      shortage,
      damage: damaged,
      notes: damaged ? damage + ". " + notes : notes || undefined,
      evidence: localFile(values, "proof") || proofName || undefined,
    });
  }

  function approve() {
    if (!draft) return;
    if (data.receipts.some((entry) => entry.deliveryId === delivery.id || entry.visitId === visit.id)) {
      setError("This delivery already has an approved receipt.");
      return;
    }
    const receipt: GoodsReceipt = {
      ...draft,
      id: newId("receipt"),
      reference: nextReceiptReference(data.receipts, source),
      recordedAt: new Date().toISOString(),
      status: draft.shortage || draft.rejected || draft.damage ? "exception" : "approved",
    };
    try {
      update((state) => {
        if (state.receipts.some((entry) => entry.deliveryId === delivery.id || entry.visitId === visit.id)) {
          throw new Error("This delivery already has an approved receipt.");
        }
        state.receipts.push({ ...receipt, reference: nextReceiptReference(state.receipts, source) });
      });
      router.push(href("supervisor", "receipt", receipt.id));
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  if (draft) {
    const hasException = draft.shortage > 0 || draft.rejected > 0 || draft.damage;
    return (
      <div className="stack">
        <PageTitle title={hasException ? "Receipt exception" : "Confirm receipt"} subtitle={deliveryLabel(source) + " · " + visit.reference} />
        {hasException && <Notice title={draft.shortage ? quantity(draft.shortage, item.unit) + " short" : "Receiving exception"} tone="warning" />}
        {error && <p role="alert">{error}</p>}
        <Card title="Receipt summary">
          <DetailList label="Receipt summary" items={[
            { label: "Scheduled", value: quantity(delivery.quantity, item.unit) },
            { label: "Delivered", value: quantity(draft.delivered, item.unit) },
            { label: "Accepted", value: quantity(draft.accepted, item.unit) },
            { label: "Rejected", value: quantity(draft.rejected, item.unit) },
            { label: "Shortage", value: quantity(draft.shortage, item.unit) },
            { label: "Damage", value: draft.damage ? draftValues.damage : "None recorded" },
            { label: "Exception reason", value: draft.notes || "—" },
            { label: "Evidence", value: draft.evidence || "No file referenced" },
          ]} />
        </Card>
        <div className="actions"><Button onClick={approve}>Approve and record receipt</Button><Button variant="secondary" onClick={() => setDraft(null)}>Back to receipt review</Button></div>
      </div>
    );
  }

  return (
    <div className="stack">
      <PageTitle title="Approve receipt" subtitle={deliveryLabel(source) + " · " + visit.reference} />
      <form onSubmit={preview} className="stack">
        <div className="detail-grid">
          <Card title="Quantity and condition">
            <div className="form-grid">
              <Field label={"Delivered quantity (" + item.unit + ")"}><input type="number" name="delivered" min="0" step=".001" required defaultValue={draftValues.delivered} /></Field>
              <Field label={"Accepted quantity (" + item.unit + ")"}><input type="number" name="accepted" min="0" step=".001" required defaultValue={draftValues.accepted} /></Field>
              <Field label={"Rejected quantity (" + item.unit + ")"}><input type="number" name="rejected" min="0" step=".001" required defaultValue={draftValues.rejected} /></Field>
              <Field label="Damage"><select name="damage" defaultValue={draftValues.damage}><option>None recorded</option><option>Minor damage</option><option>Material damaged</option></select></Field>
            </div>
            <div className="mt-3"><Field label="Exception reason"><textarea name="notes" rows={3} defaultValue={draftValues.notes} /></Field></div>
          </Card>
          <div className="stack">
            <Card title="Gate and order context">
              <DetailList label="Gate and order context" items={[
                { label: "Supplier", value: supplierName(data, order.supplierId) },
                { label: "Material", value: item.material },
                { label: "Ordered for " + delivery.reference, value: quantity(delivery.quantity, item.unit) },
                { label: "Vehicle registration", value: visit.registration },
                { label: "Arrival", value: dateTime(visit.arrivedAt) },
                { label: "Unloading location", value: delivery.unloadingLocation || "—" },
              ]} />
            </Card>
            <Card title="Supporting evidence">
              <Field label="Delivery ticket or damage photo" hint="File name saved locally.">
                <input type="file" name="proof" accept="image/*,.pdf" onChange={(event) => setProofName(event.target.files?.[0]?.name ?? "")} />
              </Field>
              {proofName && <p className="mt-2 text-xs text-neutral-600">{proofName}</p>}
            </Card>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions"><Button type="submit">Review and approve receipt</Button><ActionLink href={href("supervisor", "dashboard")} variant="secondary">Back to receiving</ActionLink></div>
      </form>
    </div>
  );
}

function ReceiptTable({ entries, search = true, empty = "No receipts match these filters." }: { entries: ReceiptEntry[]; search?: boolean; empty?: string }) {
  return <DataTable
    label="Goods receipts"
    rows={entries}
    rowKey={({ receipt }) => receipt.id}
    search={search}
    placeholder="Search order, receipt or plate"
    empty={empty}
    columns={[
      { key: "receipt", label: "Receipt", minWidth: 118, wrap: "nowrap", sortValue: ({ receipt }) => receipt.reference, render: ({ receipt }) => <ActionLink href={href("supervisor", "receipt", receipt.id)} variant="ghost">{receipt.reference}</ActionLink> },
      { key: "load", label: "Order and load", minWidth: 152, wrap: "nowrap", sortValue: deliveryLabel, render: deliveryLabel },
      { key: "plate", label: "Vehicle", minWidth: 114, wrap: "nowrap", sortValue: ({ visit }) => visit.registration, render: ({ visit }) => visit.registration },
      { key: "accepted", label: "Accepted", minWidth: 106, wrap: "nowrap", sortValue: ({ receipt }) => receipt.accepted, render: ({ receipt, item }) => quantity(receipt.accepted, item.unit) },
      { key: "status", label: "Status", minWidth: 160, wrap: "nowrap", sortValue: ({ receipt }) => receipt.status, render: ({ receipt }) => receipt.status === "exception" ? <Badge tone="warning">Exception recorded</Badge> : <Badge>Approved</Badge> },
    ]}
  />;
}

function ReceiptHistory({ entries }: { entries: ReceiptEntry[] }) {
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("");
  const shown = entries.filter(({ receipt }) => (!date || receipt.recordedAt.slice(0, 10) === date) && (!status || receipt.status === status));
  return (
    <div className="stack">
      <PageTitle title="Receipt history" />
      <Card title="Filter records">
        <div className="toolbar">
          <Field label="Approval date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
          <Field label="Receipt status"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All receipts</option><option value="approved">Approved</option><option value="exception">Exception recorded</option></select></Field>
          {(date || status) && <Button variant="ghost" onClick={() => { setDate(""); setStatus(""); }}>Clear filters</Button>}
        </div>
      </Card>
      <Card><ReceiptTable entries={shown} /></Card>
    </div>
  );
}

function ReceiptDetails({ entry, data }: { entry: ReceiptEntry; data: DemoData }) {
  const { receipt, delivery, item, order, visit } = entry;
  const invoice = data.invoices.find((value) => value.projectId === receipt.projectId && value.receiptId === receipt.id);
  return (
    <div className="stack">
      <PageTitle title={"Receipt " + receipt.reference} subtitle={deliveryLabel(entry)} />
      <div className="detail-grid">
        <Card title="Received quantity">
          <DetailList label="Received quantities" items={[
            { label: "Scheduled", value: quantity(delivery.quantity, item.unit) },
            { label: "Delivered", value: quantity(receipt.delivered, item.unit) },
            { label: "Accepted", value: quantity(receipt.accepted, item.unit) },
            { label: "Rejected", value: quantity(receipt.rejected, item.unit) },
            { label: "Shortage", value: quantity(receipt.shortage, item.unit) },
            { label: "Damage", value: receipt.damage ? "Damage recorded" : "None recorded" },
            { label: "Approved by", value: demoUsers.find((user) => user.roles.includes("supervisor"))?.name ?? "Supervisor" },
            { label: "Approved at", value: dateTime(receipt.recordedAt) },
            { label: "Status", value: receipt.status === "exception" ? <Badge tone="warning">Exception recorded</Badge> : <Badge>Approved</Badge> },
          ]} />
        </Card>
        <Card title="Source records">
          <DetailList label="Receipt source records" items={[
            { label: "Purchase order", value: order.reference },
            { label: "Scheduled load", value: delivery.reference },
            { label: "Gate visit", value: visit.reference },
            { label: "Vehicle", value: visit.registration },
            { label: "Arrival", value: dateTime(visit.arrivedAt) },
            { label: "Departure", value: dateTime(visit.departedAt) },
            { label: "Evidence", value: receipt.evidence || "No file referenced" },
            { label: "Exception reason", value: receipt.notes || "—" },
          ]} />
          <div className="actions mt-3"><ActionLink href={operationRecord("procurement", "orderDetail", order.id)} variant="secondary">Open purchase order</ActionLink></div>
        </Card>
      </div>
      <div className="actions">
        <ActionLink href={invoice ? href("finance", "reconcile", invoice.id) : href("finance", "register", receipt.id)}>
          {invoice ? "Open invoice reconciliation" : "Register supplier invoice"}
        </ActionLink>
        <ActionLink href={href("supervisor", "history")} variant="secondary">Back to receipt history</ActionLink>
      </div>
    </div>
  );
}

function InvoiceTable({ data, invoices, search = true, empty = "No supplier invoices match these filters." }: { data: DemoData; invoices: Invoice[]; search?: boolean; empty?: string }) {
  return <DataTable label="Supplier invoices" rows={invoices} rowKey={(invoice) => invoice.id} search={search} placeholder="Search invoices" empty={empty} columns={[
    { key: "reference", label: "Invoice", minWidth: 125, wrap: "nowrap", sortValue: (invoice) => invoice.reference, render: (invoice) => <ActionLink href={href("finance", "reconcile", invoice.id)} variant="ghost">{invoice.reference}</ActionLink> },
    { key: "supplier", label: "Supplier", minWidth: 196, wrap: "words", sortValue: (invoice) => supplierName(data, invoice.supplierId), render: (invoice) => supplierName(data, invoice.supplierId) },
    { key: "issuedAt", label: "Received", minWidth: 138, wrap: "nowrap", sortValue: (invoice) => invoice.issuedAt, render: (invoice) => formatDate(invoice.issuedAt) },
    { key: "net", label: "Net excl. VAT", minWidth: 134, wrap: "nowrap", sortValue: invoiceValue, render: (invoice) => gbp(invoiceValue(invoice)) },
    { key: "status", label: "Status", minWidth: 210, wrap: "nowrap", sortValue: (invoice) => invoiceStatus(data, invoice).label, render: (invoice) => {
      const status = invoiceStatus(data, invoice);
      return <Badge tone={status.tone}>{status.label}</Badge>;
    } },
  ]} />;
}

function projectExpenditure(data: DemoData, invoices: Invoice[], projectId: string) {
  const baseline = demoProjectBudget(projectId);
  const approvedInvoiceSpend = invoices.reduce((total, invoice) =>
    variance(data, invoice) === 0 ? total + invoiceValue(invoice) - invoice.credit : total,
  0);
  return {
    rows: baseline.map((row) => ({ ...row, actual: row.actual + (row.category === "Materials" ? approvedInvoiceSpend : 0) })),
    budget: baseline.reduce((total, row) => total + row.budget, 0),
    spent: baseline.reduce((total, row) => total + row.actual, 0) + approvedInvoiceSpend,
  };
}

function FinanceDashboard({ data, invoices, projectId }: { data: DemoData; invoices: Invoice[]; projectId: string }) {
  const { budget, spent } = projectExpenditure(data, invoices, projectId);
  const open = invoices.filter((invoice) => invoice.status !== "paid");
  const discrepancies = open.flatMap((invoice) => {
    const difference = variance(data, invoice);
    return difference !== null && Math.abs(difference) >= 0.01 ? [{ invoice, difference }] : [];
  });
  const statuses = new Map<string, number>();
  for (const invoice of invoices) {
    const { label } = invoiceStatus(data, invoice);
    statuses.set(label, (statuses.get(label) ?? 0) + 1);
  }
  return (
    <div className="stack">
      <PageTitle title="Overview" action={<ActionLink href={href("finance", "register")}>Register invoice</ActionLink>} />
      <Card title="Outstanding supplier invoices" action={<ActionLink href={href("finance", "invoices")} variant="secondary">View all invoices</ActionLink>}>
        <InvoiceTable data={data} invoices={open} search={false} empty="No outstanding supplier invoices." />
      </Card>
      <Metrics items={[
        { label: "Approved spend", value: gbp(spent), detail: "Excl. VAT" },
        { label: "Open supplier invoices", value: open.length, detail: gbp(open.reduce((total, invoice) => total + invoiceValue(invoice) - invoice.credit, 0)) + " excl. VAT" },
        { label: "Discrepancies", value: discrepancies.length, detail: gbp(discrepancies.reduce((total, row) => total + Math.abs(row.difference), 0)) + " unresolved" },
        { label: "Project budget", value: budget ? gbp(budget) : "—", detail: budget ? "Excl. VAT" : "No budget baseline" },
      ]} />
      <div className="detail-grid">
        <RecordsBarChart title="Project expenditure" subtitle="Excl. VAT" data={[
          ...(budget ? [{ label: "Project budget", value: budget }] : []),
          { label: "Approved spend", value: spent },
        ]} formatValue={gbp} empty="No project expenditure recorded." />
        <RecordsDonutChart title="Invoices by status" data={Array.from(statuses, ([label, value]) => ({ label, value }))} empty="No supplier invoices recorded." />
      </div>
      <div className="actions">
        <ActionLink href={href("finance", "budget")} variant="secondary">Budget vs actual</ActionLink>
        <ActionLink href={href("finance", "payments")} variant="secondary">Payment history</ActionLink>
      </div>
    </div>
  );
}

function InvoiceQueue({ data, invoices }: { data: DemoData; invoices: Invoice[] }) {
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  const filtered = invoices.filter((invoice) => {
    if (date && invoice.issuedAt.slice(0, 10) !== date) return false;
    if (status === "paid") return invoice.status === "paid";
    if (status === "open") return invoice.status !== "paid";
    if (status === "overdue") return invoice.status !== "paid" && invoice.dueAt.slice(0, 10) < DEMO_DATE;
    if (status === "discrepant") return invoiceStatus(data, invoice).tone === "warning";
    return true;
  });
  return (
    <div className="stack">
      <PageTitle title="Invoices" action={<ActionLink href={href("finance", "register")}>Register invoice</ActionLink>} />
      <Card title="Filter invoices">
        <div className="toolbar">
          <Field label="Status"><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All invoices</option><option value="open">Outstanding</option><option value="discrepant">Discrepancies</option><option value="overdue">Overdue</option><option value="paid">Paid</option></select></Field>
          <Field label="Invoice date"><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></Field>
          {(status || date) && <Button variant="ghost" onClick={() => { setStatus(""); setDate(""); }}>Clear filters</Button>}
        </div>
      </Card>
      <Card><InvoiceTable data={data} invoices={filtered} /></Card>
      <div className="actions"><ActionLink href={href("finance", "payments")} variant="secondary">Payment history</ActionLink><ActionLink href={href("finance", "dashboard")} variant="secondary">Back to overview</ActionLink></div>
    </div>
  );
}

function InvoiceRegistration({ data, entries, projectId, selected }: { data: DemoData; entries: ReceiptEntry[]; projectId: string; selected: string | null }) {
  const router = useRouter();
  const { update } = useDemo();
  const available = entries.filter(({ receipt }) => !data.invoices.some((invoice) => invoice.receiptId === receipt.id));
  const [receiptId, setReceiptId] = useState(available.find(({ receipt }) => receipt.id === selected)?.receipt.id ?? available[0]?.receipt.id ?? "");
  const entry = available.find(({ receipt }) => receipt.id === receiptId);
  const initialQuantity = entry?.delivery.quantity ?? 0;
  const [billed, setBilled] = useState(initialQuantity);
  const [unitPrice, setUnitPrice] = useState(entry?.item.unitPrice ?? 0);
  const [vatRate, setVatRate] = useState(20);
  const [error, setError] = useState("");
  const estimate = moneyRound(billed * unitPrice);
  const vat = moneyRound(estimate * vatRate / 100);
  const demoInvoice = entry && isSampleLoad(entry) && !data.invoices.some((invoice) => invoice.reference === "INV-2081");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!entry) return;
    const fields = new FormData(event.currentTarget);
    const reference = String(fields.get("reference") ?? "").trim();
    const issuedAt = String(fields.get("issuedAt") ?? "");
    const dueAt = String(fields.get("dueAt") ?? "");
    if (!reference || !issuedAt || !dueAt || dueAt < issuedAt || billed <= 0 || unitPrice < 0 || !Number.isFinite(estimate) || vatRate < 0 || vatRate > 100) {
      setError("Enter a valid reference, invoice and due dates, quantity, unit price and VAT rate.");
      return;
    }
    if (data.invoices.some((invoice) => invoice.supplierId === entry.order.supplierId && invoice.reference.toLowerCase() === reference.toLowerCase())) {
      setError("This supplier invoice reference already exists.");
      return;
    }
    const accepted = moneyRound(entry.receipt.accepted * entry.item.unitPrice);
    const next: Invoice = {
      id: newId("invoice"),
      projectId,
      orderId: entry.order.id,
      receiptId: entry.receipt.id,
      reference,
      supplierId: entry.order.supplierId,
      issuedAt,
      dueAt,
      quantity: billed,
      unitPrice,
      credit: 0,
      vatRate: vatRate / 100,
      evidence: localFile(fields, "invoiceDocument"),
      status: Math.abs(estimate - accepted) >= 0.01 ? "disputed" : "pending",
    };
    try {
      update((draft) => {
        if (draft.invoices.some((invoice) => invoice.receiptId === entry.receipt.id)) {
          throw new Error("The selected receipt already has an invoice.");
        }
        if (draft.invoices.some((invoice) => invoice.supplierId === next.supplierId && invoice.reference.toLowerCase() === reference.toLowerCase())) {
          throw new Error("This supplier invoice reference already exists.");
        }
        draft.invoices.push(next);
      });
      router.push(href("finance", "reconcile", next.id));
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  if (!entry) {
    return <div className="stack"><PageTitle title="Register invoice" /><Card><EmptyState title="No unbilled receipts" description="Approve a receipt before entering its invoice." action={<ActionLink href="/demo/supervisor/dashboard">View receipts</ActionLink>} /></Card><div className="actions"><ActionLink href={href("finance", "invoices")} variant="secondary">Back to invoices</ActionLink></div></div>;
  }

  return (
    <div className="stack">
      <PageTitle title="Register invoice" />
      <form className="stack" onSubmit={save}>
        <div className="detail-grid">
          <div className="stack">
            <Card title="Invoice details">
              <div className="form-grid">
                <Field label="Supplier"><input readOnly value={supplierName(data, entry.order.supplierId)} /></Field>
                <Field label="Supplier invoice reference"><input name="reference" required maxLength={60} key={receiptId} defaultValue={demoInvoice ? "INV-2081" : ""} /></Field>
                <Field label="Invoice date"><input type="date" name="issuedAt" defaultValue={DEMO_DATE} required /></Field>
                <Field label="Due date"><input type="date" name="dueAt" defaultValue="2027-01-10" required /></Field>
              </div>
              <div className="mt-3"><Field label="Invoice document" hint="File name saved locally."><input type="file" name="invoiceDocument" accept="image/*,.pdf" /></Field></div>
            </Card>
            <Card title="Invoice line">
              <div className="form-grid">
                <Field label="Material"><input readOnly value={entry.item.material} /></Field>
                <Field label={"Quantity billed (" + entry.item.unit + ")"}><input type="number" required min=".001" step=".001" value={billed} onChange={(event) => setBilled(event.target.valueAsNumber || 0)} /></Field>
                <Field label="Unit price excl. VAT (£)"><input type="number" required min="0" step=".01" value={unitPrice} onChange={(event) => setUnitPrice(event.target.valueAsNumber || 0)} /></Field>
                <Field label="VAT rate (%)"><input type="number" required min="0" max="100" step=".1" value={vatRate} onChange={(event) => setVatRate(event.target.valueAsNumber || 0)} /></Field>
              </div>
            </Card>
          </div>
          <div className="stack">
            <Card title="Link source records">
              <Field label="Accepted receipt">
                <select value={receiptId} onChange={(event) => {
                  const next = available.find(({ receipt }) => receipt.id === event.target.value);
                  if (next) { setReceiptId(next.receipt.id); setBilled(next.delivery.quantity); setUnitPrice(next.item.unitPrice); }
                }}>
                  {available.map((row) => <option key={row.receipt.id} value={row.receipt.id}>{row.receipt.reference} · {deliveryLabel(row)}</option>)}
                </select>
              </Field>
              <div className="mt-3"><DetailList label="Linked purchase order and load" items={[
                { label: "Purchase order", value: entry.order.reference },
                { label: "Scheduled load", value: entry.delivery.reference },
                { label: "Accepted quantity", value: quantity(entry.receipt.accepted, entry.item.unit) },
              ]} /></div>
              <div className="actions mt-3"><ActionLink href={href("supervisor", "receipt", entry.receipt.id)} variant="secondary">View accepted receipt</ActionLink></div>
            </Card>
            <Card title="Invoice totals">
              <DetailList label="Invoice totals" items={[{ label: "Net", value: gbp(estimate) }, { label: "VAT", value: gbp(vat) }, { label: "Invoice total", value: gbp(estimate + vat) }]} />
            </Card>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions"><Button type="submit">Compare invoice with receipt</Button><ActionLink href={href("finance", "invoices")} variant="secondary">Back to invoices</ActionLink></div>
      </form>
    </div>
  );
}

function matchRows(invoice: Invoice, entry?: ReceiptEntry) {
  const unit = entry?.item.unit ?? "unit";
  return [
    { id: "order", source: "Purchase order", record: entry ? entry.order.reference + " · " + entry.delivery.reference : "—", quantity: entry ? quantity(entry.delivery.quantity, unit) : "—", rate: entry ? rate(entry.item.unitPrice, unit) : "—", net: entry ? gbp(entry.delivery.quantity * entry.item.unitPrice) : "—" },
    { id: "receipt", source: "Accepted receipt", record: entry?.receipt.reference ?? "—", quantity: entry ? quantity(entry.receipt.accepted, unit) : "—", rate: entry ? rate(entry.item.unitPrice, unit) : "—", net: entry ? gbp(entry.receipt.accepted * entry.item.unitPrice) : "—" },
    { id: "invoice", source: "Supplier invoice", record: invoice.reference, quantity: quantity(invoice.quantity, unit), rate: rate(invoice.unitPrice, unit), net: gbp(invoiceValue(invoice)) },
  ];
}

function InvoiceMatchTable({ rows }: { rows: ReturnType<typeof matchRows> }) {
  return <DataTable label="Invoice match records" rows={rows} rowKey={(row) => row.id} search={false} columns={[
    { key: "source", label: "Source", minWidth: 152, wrap: "words", render: (row) => row.source },
    { key: "record", label: "Record", minWidth: 165, wrap: "nowrap", render: (row) => row.record },
    { key: "quantity", label: "Quantity", minWidth: 105, wrap: "nowrap", render: (row) => row.quantity },
    { key: "rate", label: "Unit price", minWidth: 122, wrap: "nowrap", render: (row) => row.rate },
    { key: "net", label: "Net", minWidth: 120, wrap: "nowrap", render: (row) => row.net },
  ]} />;
}

function Reconcile({ data, invoice, entry }: { data: DemoData; invoice: Invoice; entry?: ReceiptEntry }) {
  const difference = variance(data, invoice);
  const mismatched = difference !== null && Math.abs(difference) >= 0.01;
  const unit = entry?.item.unit ?? "unit";
  const payable = moneyRound((invoiceValue(invoice) - invoice.credit) * (1 + (invoice.vatRate ?? 0.2)));
  const rows = matchRows(invoice, entry);
  const status = invoiceStatus(data, invoice);
  return (
    <div className="stack">
      <PageTitle title="Three-way match" subtitle={invoice.reference + (entry ? " · " + entry.order.reference + " · " + entry.delivery.reference : "")} />
      <Metrics items={[
        { label: "Ordered for this load", value: rows[0].quantity, detail: rows[0].net + " excl. VAT" },
        { label: "Accepted", value: rows[1].quantity, detail: rows[1].net + " excl. VAT" },
        { label: "Invoiced", value: rows[2].quantity, detail: rows[2].net + " excl. VAT" },
        { label: "Open difference", value: difference === null ? "—" : gbp(Math.abs(difference)), detail: mismatched ? (difference > 0 ? "Invoiced above accepted value" : "Invoiced below accepted value") : (difference === 0 ? "Three-way match cleared" : "Pending source record") },
      ]} />
      <Card title="Match detail · excl. VAT">
        <InvoiceMatchTable rows={rows} />
        <div className="actions mt-3"><ActionLink href={href("finance", "trace", invoice.id)} variant="secondary">View record references and rates</ActionLink></div>
      </Card>
      {mismatched && <Notice title={entry && entry.receipt.accepted !== invoice.quantity ? "Quantity mismatch" : "Rate mismatch"} tone="warning">
        {entry ? quantity(invoice.quantity, unit) + " billed, " + quantity(entry.receipt.accepted, unit) + " accepted for " + entry.delivery.reference + "." : "Review the invoice and receipt."}
      </Notice>}
      {difference === null && <Notice title="Awaiting accepted receipt">Link an approved receipt before clearing the invoice.</Notice>}
      <Card title="Payment status"><DetailList label="Payment status" items={[
        { label: "Status", value: <Badge tone={status.tone}>{mismatched ? "On hold" : status.label}</Badge> },
        ...(invoice.resolution ? [{ label: "Resolution", value: invoice.resolution }] : []),
        { label: "Paid to date", value: gbp(invoice.status === "paid" ? invoice.paymentAmount ?? payable : 0) },
      ]} /></Card>
      <div className="actions">
        {mismatched && difference > 0 && invoice.status !== "paid" && <ActionLink href={href("finance", "resolve", invoice.id)}>Record resolution</ActionLink>}
        {difference === 0 && <ActionLink href={href("finance", "payment", invoice.id)}>{invoice.status === "paid" ? "View payment record" : "Record payment made"}</ActionLink>}
        <ActionLink href={href("finance", "trace", invoice.id)} variant="secondary">View source trace</ActionLink>
        <ActionLink href={href("finance", "invoices")} variant="secondary">Back to invoices</ActionLink>
      </div>
    </div>
  );
}

function InvoiceTrace({ invoice, entry }: { invoice: Invoice; entry?: ReceiptEntry }) {
  return (
    <div className="stack">
      <PageTitle title="Source records" subtitle={invoice.reference + (entry ? " · " + entry.delivery.reference : "")} />
      <Card title="Match detail · excl. VAT">
        <InvoiceMatchTable rows={matchRows(invoice, entry)} />
        {entry && <div className="actions mt-3">
          <ActionLink href={operationRecord("procurement", "orderDetail", entry.order.id)} variant="secondary">Open purchase order</ActionLink>
          <ActionLink href={href("supervisor", "receipt", entry.receipt.id)} variant="secondary">Open accepted receipt</ActionLink>
        </div>}
      </Card>
      {entry && <Card title="Gate visit" action={<ActionLink href={operationRecord("traffic-marshal", "historyRecord", entry.visit.id)} variant="secondary">Open gate visit</ActionLink>}>
        <DetailList label="Gate visit" items={[
          { label: "Visit", value: entry.visit.reference },
          { label: "Registration", value: entry.visit.registration },
          { label: "Arrival", value: dateTime(entry.visit.arrivedAt) },
          { label: "Departure", value: dateTime(entry.visit.departedAt) },
        ]} />
      </Card>}
      <div className="actions"><ActionLink href={href("finance", "reconcile", invoice.id)}>Back to reconciliation</ActionLink></div>
    </div>
  );
}

function ResolveInvoice({ data, invoice }: { data: DemoData; invoice: Invoice }) {
  const { update } = useDemo();
  const router = useRouter();
  const open = variance(data, invoice);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState(Math.max(0, open ?? 0));
  if (open === null || open < 0.01 || invoice.status === "paid") {
    return <div className="stack"><PageTitle title="Resolve discrepancy" subtitle={invoice.reference} /><Notice title="No credit due">Credits apply when the invoice exceeds the accepted value.</Notice><div className="actions"><ActionLink href={href("finance", "reconcile", invoice.id)}>Back to reconciliation</ActionLink></div></div>;
  }
  const original = invoiceValue(invoice);
  const accepted = moneyRound(original - invoice.credit - open);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reference = String(fields.get("creditReference") ?? "").trim();
    const note = String(fields.get("note") ?? "").trim();
    const proof = localFile(fields, "creditEvidence");
    if (!reference || !note || !open || amount <= 0 || amount > open || !Number.isFinite(amount)) {
      setError("Enter a credit reference, resolution note and an amount within the open difference.");
      return;
    }
    try {
      const changed = update((draft) => {
        const current = draft.invoices.find((row) => row.projectId === invoice.projectId && row.id === invoice.id);
        const currentOpen = current ? variance(draft, current) : null;
        if (!current || current.status === "paid" || currentOpen === null || amount > currentOpen) {
          throw new Error("The invoice balance changed. Review the latest match before saving credits.");
        }
        current.credit = moneyRound(current.credit + amount);
        current.resolution = [current.resolution, reference + " · " + note + (proof ? " · " + proof : "")].filter(Boolean).join(" | ");
        current.status = moneyRound(currentOpen - amount) === 0 ? "resolved" : "disputed";
      });
      const resolved = changed.invoices.find((row) => row.id === invoice.id)?.status === "resolved";
      router.push(href("finance", resolved ? "resolved" : "reconcile", invoice.id));
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  return (
    <div className="stack">
      <PageTitle title="Resolve discrepancy" subtitle={invoice.reference + " · " + gbp(open) + " difference"} />
      <form className="stack" onSubmit={save}>
        <div className="detail-grid">
          <Card title="Supplier credit note">
            <div className="form-grid">
              <Field label="Credit note reference"><input name="creditReference" defaultValue={invoice.reference === "INV-2081" ? "CN-0107" : ""} required /></Field>
              <Field label="Credit amount excl. VAT (£)"><input type="number" min=".01" max={open} step=".01" value={amount} required onChange={(event) => setAmount(event.target.valueAsNumber || 0)} /></Field>
            </div>
            <div className="stack mt-3">
              <Field label="Credit evidence"><input type="file" name="creditEvidence" accept="image/*,.pdf" /></Field>
              <Field label="Resolution note"><textarea rows={3} name="note" defaultValue={invoice.reference === "INV-2081" ? "Supplier agreed credit for the 2 t shortage." : ""} required /></Field>
            </div>
          </Card>
          <div className="stack">
            <Card title="Comparison"><DetailList label="Credit note comparison" items={[
              { label: "Invoiced net", value: gbp(original) },
              { label: "Total credit net", value: gbp(invoice.credit + amount) },
              { label: "Adjusted net", value: gbp(original - invoice.credit - amount) },
              { label: "Accepted net", value: gbp(accepted) },
              { label: "Remaining difference", value: gbp(open - amount) },
            ]} /></Card>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions"><Button type="submit">Save resolution</Button><ActionLink href={href("finance", "reconcile", invoice.id)} variant="secondary">Back to reconciliation</ActionLink></div>
      </form>
    </div>
  );
}

function Payment({ data, invoice, resolved }: { data: DemoData; invoice: Invoice; resolved?: boolean }) {
  const { update } = useDemo();
  const router = useRouter();
  const difference = variance(data, invoice);
  const [error, setError] = useState("");
  const payable = moneyRound((invoiceValue(invoice) - invoice.credit) * (1 + (invoice.vatRate ?? 0.2)));

  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const date = String(fields.get("date") ?? "");
    const reference = String(fields.get("reference") ?? "").trim();
    const amount = Number(fields.get("amount"));
    if (!reference || !date || date < invoice.issuedAt.slice(0, 10) || !Number.isFinite(amount) || moneyRound(amount) !== payable) {
      setError("Enter a date on or after the invoice date, a reference, and the full amount due.");
      return;
    }
    try {
      update((draft) => {
        const row = draft.invoices.find((value) => value.projectId === invoice.projectId && value.id === invoice.id);
        if (!row || row.status === "paid" || variance(draft, row) !== 0) {
          throw new Error("The invoice is no longer eligible for payment.");
        }
        row.paidAt = date;
        row.paymentReference = reference;
        row.paymentAmount = amount;
        row.status = "paid";
      });
      router.push(href("finance", "paid", invoice.id));
    } catch (error) {
      setError(errorMessage(error));
    }
  }

  if (difference !== 0) {
    return <div className="stack"><PageTitle title="Payment" subtitle={invoice.reference} /><Notice title="Payment on hold" tone="warning">Clear the invoice match before recording payment.</Notice><ActionLink href={href("finance", "reconcile", invoice.id)}>Back to reconciliation</ActionLink></div>;
  }
  if (invoice.status === "paid" || resolved) {
    const paid = invoice.status === "paid";
    return <div className="stack">
      <PageTitle title={paid ? "Payment recorded" : "Discrepancy resolved"} subtitle={invoice.reference} />
      {!paid && <Notice title="Three-way match cleared" tone="positive" />}
      <Card title={paid ? "Payment record" : "Payable balance"}><DetailList label={paid ? "Payment record" : "Payable balance"} items={[
        { label: "Supplier", value: supplierName(data, invoice.supplierId) },
        { label: "Adjusted net", value: gbp(invoiceValue(invoice) - invoice.credit) },
        { label: paid ? "Amount paid" : "Amount due", value: gbp(invoice.paymentAmount ?? payable) },
        ...(paid ? [{ label: "Paid on", value: invoice.paidAt ? formatDate(invoice.paidAt) : "—" }, { label: "Payment reference", value: invoice.paymentReference ?? "—" }] : []),
      ]} /></Card>
      <div className="actions"><ActionLink href={paid ? href("finance", "payments") : href("finance", "payment", invoice.id)}>{paid ? "Payment history" : "Record payment made"}</ActionLink><ActionLink href={href("finance", "reconcile", invoice.id)} variant="secondary">Back to reconciliation</ActionLink></div>
    </div>;
  }

  return (
    <div className="stack">
      <PageTitle title="Payment" subtitle={invoice.reference + " · " + supplierName(data, invoice.supplierId)} />
      <form className="stack" onSubmit={record}>
        <div className="detail-grid">
          <Card title="Invoice payment"><DetailList label="Invoice payment" items={[
            { label: "Status", value: "Approved · unpaid" },
            { label: "Invoice gross", value: gbp(invoiceValue(invoice) * (1 + (invoice.vatRate ?? 0.2))) },
            { label: "Credit note gross", value: gbp(invoice.credit * (1 + (invoice.vatRate ?? 0.2))) },
            { label: "Amount due", value: gbp(payable) },
            { label: "Due date", value: formatDate(invoice.dueAt) },
          ]} /></Card>
          <Card title="Record payment made">
            <div className="form-grid">
              <Field label="Payment date"><input type="date" name="date" required min={invoice.issuedAt.slice(0, 10)} defaultValue={invoice.issuedAt.slice(0, 10) > DEMO_DATE ? invoice.issuedAt.slice(0, 10) : DEMO_DATE} /></Field>
              <Field label="Bank reference"><input name="reference" required placeholder="e.g. PAY-081" /></Field>
              <Field label="Amount paid incl. VAT (£)"><input type="number" name="amount" required min="0" step=".01" defaultValue={payable} /></Field>
            </div>
          </Card>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions"><Button type="submit">Record payment</Button><ActionLink href={href("finance", "reconcile", invoice.id)} variant="secondary">Back to reconciliation</ActionLink></div>
      </form>
    </div>
  );
}

function PaymentHistory({ data, invoices }: { data: DemoData; invoices: Invoice[] }) {
  const paid = invoices.filter((invoice) => invoice.status === "paid");
  return (
    <div className="stack">
      <PageTitle title="Payments" />
      <Card><DataTable label="Supplier payments" rows={paid} rowKey={(invoice) => invoice.id} search placeholder="Search invoice or payment reference" empty="No supplier payments recorded." columns={[
        { key: "reference", label: "Invoice", minWidth: 125, wrap: "nowrap", render: (invoice) => <ActionLink href={href("finance", "payment", invoice.id)} variant="ghost">{invoice.reference}</ActionLink> },
        { key: "supplier", label: "Supplier", minWidth: 196, wrap: "words", sortValue: (invoice) => supplierName(data, invoice.supplierId), render: (invoice) => supplierName(data, invoice.supplierId) },
        { key: "paidAt", label: "Payment date", minWidth: 138, wrap: "nowrap", render: (invoice) => invoice.paidAt ? formatDate(invoice.paidAt) : "—" },
        { key: "paymentReference", label: "Payment reference", minWidth: 163, wrap: "nowrap" },
        { key: "paymentAmount", label: "Amount incl. VAT", minWidth: 154, wrap: "nowrap", render: (invoice) => gbp(invoice.paymentAmount ?? moneyRound((invoiceValue(invoice) - invoice.credit) * (1 + (invoice.vatRate ?? 0.2)))) },
      ]} /></Card>
      <div className="actions"><ActionLink href={href("finance", "invoices")} variant="secondary">View outstanding invoices</ActionLink></div>
    </div>
  );
}

function Budget({ data, projectId, invoices }: { data: DemoData; projectId: string; invoices: Invoice[] }) {
  const { rows, budget, spent } = projectExpenditure(data, invoices, projectId);
  const remaining = budget - spent;
  return (
    <div className="stack">
      <PageTitle title="Budget vs actual" subtitle="Excl. VAT" />
      {!rows.length ? (
        <Card><EmptyState title="No budget recorded" /></Card>
      ) : <>
        <Card title="Spend by category"><DataTable label="Spend by category" rows={rows} rowKey={(row) => row.category} search={false} columns={[
          { key: "category", label: "Category", minWidth: 164, wrap: "words" },
          { key: "budget", label: "Budget", minWidth: 138, wrap: "nowrap", sortValue: (row) => row.budget, render: (row) => gbp(row.budget) },
          { key: "actual", label: "Actual", minWidth: 138, wrap: "nowrap", sortValue: (row) => row.actual, render: (row) => gbp(row.actual) },
          { key: "remaining", label: "Remaining", minWidth: 138, wrap: "nowrap", sortValue: (row) => row.budget - row.actual, render: (row) => gbp(row.budget - row.actual) },
        ]} /></Card>
        <Metrics items={[{ label: "Approved project budget", value: gbp(budget) }, { label: "Approved actual spend", value: gbp(spent) }, { label: remaining < 0 ? "Over budget" : "Budget remaining", value: gbp(Math.abs(remaining)) }]} />
        <div className="detail-grid">
          <RecordsBarChart title="Approved spend by category" data={rows.map((row) => ({ label: row.category, value: row.actual }))} formatValue={gbp} allowPie />
          <RecordsDonutChart title="Budget utilisation" data={[
            { label: "Approved within budget", value: Math.min(spent, budget) },
            { label: "Remaining budget", value: Math.max(0, remaining) },
            { label: "Over budget", value: Math.max(0, -remaining) },
          ]} formatValue={gbp} />
        </div>
      </>}
      <div className="actions"><ActionLink href={href("finance", "dashboard")} variant="secondary">Back to overview</ActionLink><ActionLink href="/demo/commercial/forecast" variant="secondary">Forecast concept</ActionLink></div>
    </div>
  );
}

export function ReceivingFinanceFeature({ role, view }: FeatureProps) {
  const { data, projectId } = useDemo();
  const params = useSearchParams();
  const selected = params.get("record") ?? params.get("id");
  const project = data.projects.find((item) => item.id === projectId && item.companyId === data.company.id);
  const featureRole = role === "supervisor" ? "supervisor" : "finance";
  if (!project) return unavailable(featureRole, "No current project");

  const entries = receiptEntries(data, project.id);
  if (featureRole === "supervisor") {
    if (["approve", "arrival-review", "arrivalReview", "review", "exception", "evidence", "evidence-saved", "evidenceSaved"].includes(view)) {
      const queue = receiptQueue(data, project.id);
      const src = selected ? queue.find((row) => row.visit.id === selected || row.delivery.id === selected) : queue[0];
      return src ? <ReceiptApproval key={src.visit.id} data={data} source={src} /> : unavailable("supervisor", "No arrived delivery to review");
    }
    if (["receipt", "receipt-saved", "receiptSaved", "detail"].includes(view)) {
      const entry = selected ? entries.find(({ receipt }) => receipt.id === selected) : entries[0];
      return entry ? <ReceiptDetails entry={entry} data={data} /> : unavailable("supervisor", "Receipt unavailable");
    }
    if (["history", "receipts", "receipt-history"].includes(view)) return <ReceiptHistory key={project.id} entries={entries} />;
    return <ReceivingDashboard data={data} projectId={project.id} />;
  }

  const invoices = data.invoices.filter((invoice) => invoice.projectId === project.id);
  if (["invoices", "queue", "invoicesEmpty"].includes(view)) return <InvoiceQueue key={project.id} data={data} invoices={invoices} />;
  if (["register", "new-invoice", "new"].includes(view)) return <InvoiceRegistration key={project.id + (selected ?? "")} data={data} entries={entries} projectId={project.id} selected={selected} />;
  if (["budget", "expenditure"].includes(view)) return <Budget data={data} projectId={project.id} invoices={invoices} />;
  if (["payments", "payment-history"].includes(view)) return <PaymentHistory data={data} invoices={invoices} />;
  if (["reconcile", "reconciliation", "trace", "sourceTrace", "source-trace", "resolve", "resolved", "payment", "paid", "detail"].includes(view)) {
    const active = selected ? invoices.find((row) => row.id === selected) : invoices.find((row) => row.status !== "paid") ?? invoices[0];
    if (!active) return <div className="stack"><PageTitle title="Three-way match" /><Card><EmptyState title="No invoice to compare" action={<ActionLink href={href("finance", "register")}>Register invoice</ActionLink>} /></Card></div>;
    const entry = entries.find(({ receipt, order }) => receipt.id === active.receiptId && order.id === active.orderId && order.supplierId === active.supplierId);
    if (["trace", "sourceTrace", "source-trace"].includes(view)) return <InvoiceTrace invoice={active} entry={entry} />;
    if (view === "resolve") return <ResolveInvoice key={active.id} data={data} invoice={active} />;
    if (["payment", "paid", "resolved"].includes(view)) return <Payment key={active.id + view} data={data} invoice={active} resolved={view === "resolved"} />;
    return <Reconcile data={data} invoice={active} entry={entry} />;
  }
  return <FinanceDashboard data={data} projectId={project.id} invoices={invoices} />;
}
