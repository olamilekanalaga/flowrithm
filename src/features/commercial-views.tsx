"use client";

import { useState, type FormEvent } from "react";
import { RecordsBarChart, RecordsDonutChart } from "@/components/records-charts";
import {
  ActionLink, Button, Card, DataTable, DetailList, EmptyState,
  Field, Metrics, Notice, PageTitle,
} from "@/components/ui";
import { DEMO_DATE, formatDate, gbp, invoiceValue, orderValue, turnaround, useDemo, variance } from "@/lib/demo";
import type { DemoData, Project } from "@/lib/models";
import { predictiveConcepts } from "./owner-commercial-fixtures";
import { demoProjectBudget } from "./receiving-finance-mock";

const conceptLabel = "Concept · validation required";
const path = (view: string) => `/demo/commercial/${view}`;

function projectPosition(data: DemoData, projectId: string) {
  const orders = data.orders.filter((order) => order.projectId === projectId && order.status !== "draft");
  const deliveries = data.deliveries.filter((load) => load.projectId === projectId);
  const receipts = data.receipts.filter((receipt) => receipt.projectId === projectId).map((receipt) => {
    const load = deliveries.find((record) => record.id === receipt.deliveryId);
    const order = orders.find((record) => record.id === load?.orderId);
    const line = order?.items.find((item) => item.id === load?.itemId) ?? order?.items[0];
    return {
      id: receipt.id,
      reference: receipt.reference,
      orderId: order?.id,
      itemId: line?.id,
      order: order?.reference ?? "—",
      delivery: load?.reference ?? "—",
      material: line?.material ?? "—",
      quantity: receipt.accepted,
      unit: line?.unit ?? "",
      value: receipt.accepted * (line?.unitPrice ?? 0),
      receivedAt: receipt.recordedAt,
    };
  });
  const commitments = orders.map((order) => {
    const acceptedValue = receipts.filter((receipt) => receipt.orderId === order.id).reduce((sum, receipt) => sum + receipt.value, 0);
    const orderedValue = orderValue(order);
    return {
      id: order.id,
      reference: order.reference,
      supplier: data.suppliers.find((supplier) => supplier.id === order.supplierId)?.name ?? "—",
      orderedAt: order.orderedAt,
      orderedValue,
      acceptedValue,
      committed: order.status === "completed" ? 0 : Math.max(0, orderedValue - acceptedValue),
    };
  });
  const invoices = data.invoices.filter((entry) => entry.projectId === projectId);
  const approvedInvoices = invoices.filter((entry) => variance(data, entry) === 0)
    .reduce((sum, entry) => sum + invoiceValue(entry) - entry.credit, 0);
  const baseline = demoProjectBudget(projectId);
  const budget = baseline.length ? baseline.reduce((sum, line) => sum + line.budget, 0) : null;
  return {
    receipts,
    commitments,
    invoices,
    budget,
    approved: baseline.reduce((sum, line) => sum + line.actual, 0) + approvedInvoices,
    received: receipts.reduce((sum, receipt) => sum + receipt.value, 0),
    committed: commitments.reduce((sum, commitment) => sum + commitment.committed, 0),
    openVariance: invoices.filter((invoice) => invoice.status !== "paid")
      .reduce((sum, invoice) => sum + Math.abs(variance(data, invoice) ?? 0), 0),
  };
}

type Position = ReturnType<typeof projectPosition>;
type PositionProps = { data: DemoData; project: Project; position: Position };

function budgetLabel(position: Position) {
  return position.budget === null ? "—" : gbp(position.budget);
}

function PositionTable({ label, rows }: { label: string; rows: { measure: string; amount: string }[] }) {
  return <DataTable label={label} rows={rows} rowKey={(row) => row.measure} search={false} columns={[
    { key: "measure", label: "Measure", render: (row) => row.measure },
    { key: "amount", label: "Amount", render: (row) => row.amount },
  ]} />;
}

function ScenarioForm({ committed, approved, budget }: { committed: number; approved: number; budget: number | null }) {
  const [result, setResult] = useState<number>();
  const [error, setError] = useState("");
  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const assumptions = ["materials", "labour", "contingency"].map((name) => Number(values.get(name)));
    if (assumptions.some((value) => !Number.isFinite(value) || value < 0)) {
      setError("Enter non-negative amounts for all three allowances.");
      return;
    }
    setError("");
    setResult(committed + assumptions.reduce((total, value) => total + value, 0));
  }
  return (
    <Card title="Scenario inputs">
      <form onSubmit={calculate} className="stack">
        <Field label="Remaining material allowance (£)"><input name="materials" type="number" min="0" step=".01" /></Field>
        <Field label="Labour and plant allowance (£)"><input name="labour" type="number" min="0" step=".01" /></Field>
        <Field label="Contingency allowance (£)"><input name="contingency" type="number" min="0" step=".01" /></Field>
        {error && <Notice title={error} tone="negative" />}
        <div className="actions"><Button type="submit">Preview illustrative scenario</Button></div>
        {result !== undefined && (
          <div aria-live="polite">
            <PositionTable label="Illustrative scenario" rows={[
              { measure: "Scenario remaining cost", amount: gbp(result) },
              { measure: "Scenario cost at completion", amount: gbp(approved + result) },
              { measure: "Scenario budget headroom", amount: budget === null ? "No budget recorded" : gbp(budget - approved - result) },
            ]} />
          </div>
        )}
      </form>
    </Card>
  );
}

function Forecast({ position }: PositionProps) {
  const firstReceipt = position.receipts[0];
  const firstCommitment = position.commitments.find((commitment) => commitment.committed > 0);
  return (
    <div className="stack">
      <PageTitle title="Forecast" eyebrow={conceptLabel} />
      {position.budget === null && <Notice title="No budget baseline" />}
      <Metrics items={[
        { label: "Project budget", value: budgetLabel(position), detail: "Excluding VAT" },
        { label: "Approved spend", value: gbp(position.approved), detail: `As of ${formatDate(DEMO_DATE)}` },
        { label: "Material receipt value", value: gbp(position.received), detail: firstReceipt ? `${firstReceipt.reference} · ${firstReceipt.quantity} ${firstReceipt.unit}` : "No linked receipts" },
        { label: "Open PO commitment", value: gbp(position.committed), detail: firstCommitment?.reference ?? "No open commitments" },
      ]} />
      <RecordsBarChart
        title="Purchase order exposure"
        subtitle="Recorded receipt values and open balances, excluding VAT"
        data={[
          { label: "Accepted receipt value", value: position.received },
          { label: "Open order commitments", value: position.committed },
        ]}
        formatValue={gbp}
        empty="No receipt values or open order commitments for this project"
      />
      <div className="detail-grid items-start">
        <Card title="Commercial position">
          <div className="stack">
            <PositionTable label="Commercial position" rows={[
              { measure: "Budget", amount: budgetLabel(position) },
              { measure: "Approved spend to date", amount: gbp(position.approved) },
              { measure: "Budget less approved spend", amount: position.budget === null ? "—" : gbp(position.budget - position.approved) },
              { measure: "Outstanding order commitment", amount: gbp(position.committed) },
              { measure: "Invoice variance", amount: position.openVariance ? `${gbp(position.openVariance)} open` : "No open variance" },
            ]} />
            <div className="actions">
              <ActionLink href="/demo/finance/reconcile" variant="secondary">View invoice reconciliation</ActionLink>
              <ActionLink href={path("commitments")} variant="secondary">View commitments</ActionLink>
            </div>
          </div>
        </Card>
        <div className="stack">
          <Card title="Estimated remaining costs">
            <PositionTable label="Estimated remaining costs" rows={[
              { measure: "Committed balance", amount: gbp(position.committed) },
              { measure: "Uncommitted requirements", amount: "To validate" },
              { measure: "Estimated cost to complete", amount: "To validate" },
              { measure: "Forecast variance", amount: "To validate" },
            ]} />
          </Card>
          <ScenarioForm committed={position.committed} approved={position.approved} budget={position.budget} />
        </div>
      </div>
      <div className="actions">
        <ActionLink href={path("intelligence")}>Explore predictive concepts</ActionLink>
        <ActionLink href="/demo/finance/dashboard" variant="secondary">View project finance</ActionLink>
      </div>
    </div>
  );
}

function ProjectBudget({ position }: PositionProps) {
  const available = position.budget === null ? null : position.budget - position.approved - position.committed;
  const allocation = available === null ? [] : [
    { label: "Approved spend", value: position.approved },
    { label: "Open commitments", value: position.committed },
    { label: "Unallocated budget", value: Math.max(0, available) },
  ];
  return (
    <div className="stack">
      <PageTitle title="Budget" />
      <Metrics items={[
        { label: "Budget", value: budgetLabel(position), detail: "Excluding VAT" },
        { label: "Approved spend", value: gbp(position.approved) },
        { label: "Open commitments", value: gbp(position.committed) },
        { label: "Available after commitments", value: available === null ? "—" : gbp(available) },
      ]} />
      <div className="detail-grid items-start">
        <Card title="Budget position">
          <DetailList label="Budget position" items={[
            { label: "Budget baseline", value: budgetLabel(position) },
            { label: "Spend to date", value: gbp(position.approved) },
            { label: "Commitments still open", value: gbp(position.committed) },
            { label: "Open invoice variance", value: gbp(position.openVariance) },
          ]} />
        </Card>
        <RecordsDonutChart
          title={available !== null && available < 0 ? "Spend and commitments over budget" : "Budget allocation"}
          data={allocation}
          formatValue={gbp}
          empty={available === null ? "No budget baseline for this project" : "No spend or budget to allocate"}
        />
      </div>
      <Card title="Project expenditure">
        <DataTable label="Project expenditure" columns={[
          { key: "reference", label: "Invoice", sortValue: (invoice) => invoice.reference },
          { key: "status", label: "Status", wrap: "nowrap" },
          { key: "value", label: "Invoice value", wrap: "nowrap", sortValue: (invoice) => invoiceValue(invoice) - invoice.credit, render: (invoice) => gbp(invoiceValue(invoice) - invoice.credit) },
        ]} rows={position.invoices} rowKey={(invoice) => invoice.id} empty="No invoices recorded for this project" search={false} />
      </Card>
      <div className="actions">
        <ActionLink href={path("commitments")}>View purchasing commitments</ActionLink>
        <ActionLink href={path("forecast")} variant="secondary">Open forecasting concept</ActionLink>
      </div>
    </div>
  );
}

function Commitments({ position }: PositionProps) {
  const [outstandingOnly, setOutstandingOnly] = useState(true);
  const outstanding = position.commitments.filter((item) => item.committed > 0);
  const rows = outstandingOnly ? outstanding : position.commitments;
  const biggest = [...outstanding].sort((a, b) => b.committed - a.committed).slice(0, 6);
  return (
    <div className="stack">
      <PageTitle title="Commitments" subtitle="Excl. VAT" />
      <Metrics items={[
        { label: "Open order commitment", value: gbp(position.committed) },
        { label: "Material receipt value", value: gbp(position.received) },
        { label: "Orders with open balance", value: outstanding.length },
      ]} />
      <RecordsBarChart
        title="Largest open order balances"
        subtitle="Up to six purchase orders by outstanding value"
        data={biggest.map((order) => ({ label: order.reference, value: order.committed }))}
        formatValue={gbp}
        empty="No purchase orders with an open balance"
      />
      <Card title="Purchase order position">
        <div className="stack">
          <div className="actions"><Button variant="secondary" aria-pressed={outstandingOnly} onClick={() => setOutstandingOnly(!outstandingOnly)}>{outstandingOnly ? "Include closed balances" : "Show open balances only"}</Button></div>
          <DataTable label="Purchase order position" rows={rows} rowKey={(row) => row.id} placeholder="Search purchase orders" empty="No orders match these filters" columns={[
            { key: "reference", label: "Purchase order" },
            { key: "supplier", label: "Supplier", minWidth: 170, wrap: "words" },
            { key: "orderedAt", label: "Order date", wrap: "nowrap", sortValue: (row) => row.orderedAt, render: (row) => formatDate(row.orderedAt) },
            { key: "orderedValue", label: "Order value", wrap: "nowrap", sortValue: (row) => row.orderedValue, render: (row) => gbp(row.orderedValue) },
            { key: "acceptedValue", label: "Accepted value", wrap: "nowrap", sortValue: (row) => row.acceptedValue, render: (row) => gbp(row.acceptedValue) },
            { key: "committed", label: "Outstanding", wrap: "nowrap", sortValue: (row) => row.committed, render: (row) => gbp(row.committed) },
          ]} />
        </div>
      </Card>
      <div className="actions"><ActionLink href={path("budget")} variant="secondary">Back to budget</ActionLink></div>
    </div>
  );
}

const inventoryConceptCopy: Record<string, { title: string; fields: { label: string; value: string }[] }> = {
  consumption: {
    title: "Consumption and remaining stock",
    fields: [
      { label: "Recorded consumption", value: "To validate" },
      { label: "Stocktake frequency", value: "To validate" },
      { label: "Verified remaining stock", value: "Unavailable" },
    ],
  },
  movements: {
    title: "Transfers, waste and returns",
    fields: [
      { label: "Transfer authorisation", value: "To validate" },
      { label: "Waste categories and units", value: "To validate" },
      { label: "Return reconciliation", value: "To validate" },
    ],
  },
  validation: {
    title: "Inventory validation notes",
    fields: [
      { label: "Inventory owner", value: "Confirm with project teams" },
      { label: "Accepted quantity to on-site stock", value: "Validate posting point and deductions" },
      { label: "Usable stock and measurement", value: "Confirm units and stocktake approach" },
    ],
  },
};

function Inventory({ data, project, position, subview }: PositionProps & { subview?: string }) {
  const approved = position.receipts.find((receipt) => receipt.reference === "GR-0291") ?? position.receipts[0];
  const openOrder = data.orders.find((order) => order.projectId === project.id && order.reference === "PO-1042");
  const line = openOrder?.items[0];
  const expected = openOrder && line ? Math.max(0, line.quantity - position.receipts.filter((receipt) => receipt.orderId === openOrder.id && receipt.itemId === line.id).reduce((sum, receipt) => sum + receipt.quantity, 0)) : undefined;
  const derived = subview && inventoryConceptCopy[subview];
  const heading = derived ? derived.title : subview === "receipts" ? "Material receipts" : subview === "requirements" ? "Material requirements" : "Inventory";
  return (
    <div className="stack">
      <PageTitle title={heading} eyebrow={conceptLabel} />
      {derived ? (
        <Card title="Validation questions"><DetailList items={derived.fields} /></Card>
      ) : subview === "receipts" ? (
        <Card title="Accepted receipts">
          <DataTable rows={position.receipts} rowKey={(row) => row.id} placeholder="Search material receipts" empty="No accepted receipts" columns={[
            { key: "reference", label: "Receipt" },
            { key: "order", label: "Order" },
            { key: "material", label: "Material" },
            { key: "delivery", label: "Load" },
            { key: "quantity", label: "Accepted", sortValue: (row) => row.quantity, render: (row) => `${row.quantity} ${row.unit}`.trim() },
            { key: "receivedAt", label: "Date", sortValue: (row) => row.receivedAt, render: (row) => formatDate(row.receivedAt) },
          ]} />
        </Card>
      ) : (
        <>
          <Metrics items={[
            { label: "Accepted on linked receipt", value: approved ? `${approved.quantity} ${approved.unit}`.trim() : "—", detail: approved?.reference },
            { label: "Ordered quantity outstanding", value: expected !== undefined ? `${expected} ${line?.unit ?? ""}`.trim() : "—", detail: openOrder?.reference },
            { label: "Verified on-site stock", value: "—", detail: "No validated measurement" },
          ]} />
          <div className="detail-grid items-start">
            <Card title={subview === "requirements" ? "Linked requirements" : "Material receipt"}>
              <div className="stack">
                <DetailList items={[
                  { label: "Material", value: approved?.material ?? line?.material ?? "—" },
                  { label: "Accepted receipt", value: approved?.reference ?? "—" },
                  { label: "Outstanding commitment", value: gbp(position.committed) },
                ]} />
                <div className="actions"><ActionLink href={path("inventory/receipts")}>View material receipts</ActionLink></div>
              </div>
            </Card>
            <Card title="Stock and usage">
              <div className="stack">
                <DetailList items={[
                  { label: "Consumption", value: "To validate" },
                  { label: "Remaining stock", value: "To validate" },
                  { label: "Movements", value: "To validate" },
                ]} />
                <div className="actions">
                  <ActionLink href={path("inventory/consumption")} variant="secondary">View consumption and stock</ActionLink>
                  <ActionLink href={path("inventory/movements")} variant="secondary">View movements</ActionLink>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
      <div className="actions">
        {subview ? <ActionLink href={path("inventory")} variant="secondary">Back to inventory</ActionLink> : <ActionLink href={path("inventory/requirements")}>View outstanding requirements</ActionLink>}
        {subview !== "validation" && <ActionLink href={path("inventory/validation")} variant="secondary">Open validation notes</ActionLink>}
      </div>
    </div>
  );
}

function Predictive() {
  return (
    <div className="stack">
      <PageTitle title="Predictive intelligence" eyebrow={conceptLabel} />
      <Card title="Candidate signals and evidence">
        <DataTable label="Candidate signals and evidence" rows={predictiveConcepts} rowKey={(row) => row.signal} search={false} columns={[
          { key: "signal", label: "Potential signal", minWidth: 134, wrap: "words" },
          { key: "evidence", label: "Evidence needed", minWidth: 216, wrap: "words" },
          { key: "validation", label: "Validation step", minWidth: 200, wrap: "words" },
        ]} />
      </Card>
      <div className="actions"><ActionLink href={path("forecast")} variant="secondary">Back to forecast</ActionLink></div>
    </div>
  );
}

function ManagementReport({ data, project, position, view }: PositionProps & { view: string }) {
  const visits = data.visits.filter((item) => item.projectId === project.id);
  const arrivals = data.deliveries.filter((item) => item.projectId === project.id);
  const supplierRows = data.suppliers
    .filter((supplier) => supplier.companyId === project.companyId)
    .map((supplier) => {
      const orderIds = data.orders.filter((order) => order.projectId === project.id && order.supplierId === supplier.id).map((order) => order.id);
      const loads = arrivals.filter((load) => load.orderId && orderIds.includes(load.orderId));
      return {
        ...supplier,
        scheduled: loads.length,
        arrived: loads.filter((load) => load.status === "on-site" || load.status === "departed").length,
      };
    })
    .filter((supplier) => supplier.scheduled > 0);
  const complete = visits.flatMap((visit) => {
    const minutes = turnaround(visit);
    return minutes === null ? [] : [{ ...visit, minutes }];
  });
  const isSupplier = view === "suppliers";
  const isTurnaround = view === "turnaround";
  const isDelivery = view === "delivery";
  const title = isSupplier ? "Supplier performance" : isTurnaround ? "Vehicle turnaround" : isDelivery ? "Material deliveries" : "Reports";
  const scheduled = isDelivery ? arrivals.filter((load) => load.purpose === "material-delivery") : arrivals;
  return (
    <div className="stack">
      <PageTitle title={title} />
      <Metrics items={[
        { label: "Scheduled loads", value: scheduled.length },
        { label: "Visits on record", value: visits.length },
        { label: "Accepted receipt value", value: gbp(position.received) },
        { label: "Open purchasing commitment", value: gbp(position.committed) },
      ]} />
      {isSupplier ? (
        <>
          <RecordsBarChart
            title="Arrival rate by supplier"
            subtitle="Arrived loads as a share of scheduled loads"
            data={supplierRows.map((supplier) => ({ label: supplier.name, value: 100 * supplier.arrived / supplier.scheduled }))}
            formatValue={(value) => `${Math.round(value)}%`}
            empty={supplierRows.length ? "No scheduled supplier loads have arrived" : "No scheduled supplier loads for this project"}
          />
          <Card title="Scheduled and arrived by supplier">
            <DataTable label="Scheduled and arrived by supplier" rows={supplierRows} rowKey={(row) => row.id} search placeholder="Search suppliers" columns={[
              { key: "name", label: "Supplier", minWidth: 160, wrap: "words" },
              { key: "scheduled", label: "Scheduled loads" },
              { key: "arrived", label: "Arrived loads" },
            ]} />
          </Card>
        </>
      ) : isTurnaround ? (
        <>
          <RecordsBarChart
            title="Turnaround by vehicle visit"
            subtitle="Up to six most recently completed visits"
            data={[...complete].sort((a, b) => (b.departedAt ?? "").localeCompare(a.departedAt ?? ""))
              .slice(0, 6).map((visit) => ({ label: visit.reference, value: visit.minutes }))}
            formatValue={(value) => `${value} min`}
            empty={complete.length ? "Recorded visits took zero minutes" : "No completed vehicle visits for this project"}
          />
          <Card title="Completed vehicle visits">
            <DataTable label="Completed vehicle visits" rows={complete} rowKey={(row) => row.id} search placeholder="Search visits" columns={[
              { key: "reference", label: "Visit" },
              { key: "registration", label: "Registration", wrap: "nowrap" },
              { key: "arrivedAt", label: "Arrival", minWidth: 148, wrap: "nowrap", sortValue: (row) => row.arrivedAt, render: (row) => row.arrivedAt.replace("T", " ") },
              { key: "departedAt", label: "Departure", minWidth: 148, wrap: "nowrap", sortValue: (row) => row.departedAt ?? "", render: (row) => row.departedAt?.replace("T", " ") ?? "—" },
              { key: "minutes", label: "Turnaround", sortValue: (row) => row.minutes, render: (row) => `${row.minutes} min` },
            ]} />
          </Card>
        </>
      ) : (
        <>
          <RecordsDonutChart
            title="Scheduled loads by status"
            data={[
              { label: "Expected", value: scheduled.filter((load) => load.status === "expected").length },
              { label: "On site", value: scheduled.filter((load) => load.status === "on-site").length },
              { label: "Departed", value: scheduled.filter((load) => load.status === "departed").length },
            ]}
            empty="No scheduled loads for this project"
          />
          <Card title="Accepted deliveries">
            <DataTable label="Accepted deliveries" rows={position.receipts} rowKey={(row) => row.id} search placeholder="Search receipts" columns={[
              { key: "reference", label: "Receipt" },
              { key: "order", label: "Purchase order" },
              { key: "delivery", label: "Load" },
              { key: "material", label: "Material", minWidth: 170, wrap: "words" },
              { key: "quantity", label: "Accepted", sortValue: (row) => row.quantity, render: (row) => `${row.quantity} ${row.unit}`.trim() },
            ]} />
          </Card>
        </>
      )}
      <div className="actions">
        {view !== "delivery" && <ActionLink href={path("delivery")} variant="secondary">View material deliveries</ActionLink>}
        {view !== "suppliers" && <ActionLink href={path("suppliers")} variant="secondary">View supplier performance</ActionLink>}
        {view !== "turnaround" && <ActionLink href={path("turnaround")} variant="secondary">Review vehicle turnaround</ActionLink>}
        <ActionLink href={path("commitments")} variant="secondary">View outstanding orders</ActionLink>
        <ActionLink href={path("budget")} variant="secondary">View project expenditure</ActionLink>
      </div>
    </div>
  );
}

export function CommercialView({ view }: { view: string }) {
  const { data, projectId } = useDemo();
  const project = data.projects.find((entry) => entry.id === projectId && entry.companyId === data.company.id);
  if (!project) return <EmptyState title="No project selected" description="Select a company project." />;
  const [screen, subview] = view.split("/");
  const props = { data, project, position: projectPosition(data, project.id) };
  switch (screen) {
    case "budget":
    case "expenditure": return <ProjectBudget {...props} />;
    case "commitments":
    case "outstanding": return <Commitments {...props} />;
    case "inventory": return <Inventory {...props} subview={subview} />;
    case "intelligence":
    case "predictive": return <Predictive />;
    case "management":
    case "site-overview":
    case "delivery":
    case "suppliers":
    case "turnaround": return <ManagementReport {...props} view={screen} />;
    default: return <Forecast {...props} />;
  }
}
