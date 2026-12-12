"use client";

import Link from "next/link";
import { RecordsBarChart } from "@/components/records-charts";
import { Badge, Card, MetricCards } from "@/components/ui";
import { readAskDemo } from "./ask-engine";
import { ReviewConfirmedWork } from "./ask-work-draft";
import { useReviewWorkSnapshot } from "./ask-work-data";
import { allocationGroups, getAllocationTotals, useAllocationReview } from "./bulk-allocation-data";
import { reviewEquipmentLifecycle } from "./daily-intelligence-supplements";
import { useReviewVisitorSummaries } from "./review-visitor-data";
import { ManualVisitorReview } from "./review-visitors";
import { useReviewGateVisits } from "./manual-gate-data";
import { reviewHref, reviewRoles, type ReviewRole } from "./review-navigation";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";

type OperationalRole = Exclude<ReviewRole, "company" | "owner">;

const reviewDay = "2026-12-14";
const todaysGroups = allocationGroups.filter(group => group.date === reviewDay);
const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const reviewDateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const reviewOrders = (groups: typeof allocationGroups) => groups.map(group => [
  group.material, group.supplier, `${group.quantity} ${group.unit}`, reviewDateFormat.format(new Date(group.date)), group.reference,
]);

function reconciliationRecords() {
  const [order, receipt, invoice, orderedQuantity, acceptedQuantity, invoicedQuantity, , ordered, accepted, invoiced, variance] = readAskDemo.finance()[0];

  return { order, receipt, invoice, orderedQuantity, acceptedQuantity, invoicedQuantity, ordered, accepted, invoiced, variance };
}

function currencyValue(value: string) {
  return Number(value.replace(/[£,+]/g, ""));
}

function csvCell(value: string) { return '"' + value.replaceAll('"', '""') + '"'; }

export function ReviewTable({ label, headings, rows }: { label: string; headings: readonly string[]; rows: readonly string[][] }) {
  return <ReviewMatrix label={label} columns={headings} rows={rows} />;
}

function ExampleReconciliation() {
  const headings = ["Record", "Reference", "Quantity", "Value excl. VAT"];
  const record = reconciliationRecords();
  const sources = [
    ["Purchase order", record.order, record.orderedQuantity, record.ordered],
    ["Goods receipts", record.receipt, record.acceptedQuantity, record.accepted],
    ["Supplier invoice", record.invoice, record.invoicedQuantity, record.invoiced],
    ["Payments", "—", "—", "Unrecorded"],
  ];
  function exportExample() {
    const csv = [headings, ...sources].map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowgrithm-example-reconciliation.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div id="three-way-match"><Card title={`${record.orderedQuantity} order reconciliation`}>
    <ReviewTable label="Three-way match" headings={headings} rows={sources} />
    <ReviewFactTable label="Reconciliation checks" rows={[
      { label: "Invoice variance", value: <Badge tone="negative">{pounds.format(currencyValue(record.variance))} to investigate</Badge> },
      { label: "Quantity variance", value: `${parseFloat(record.invoicedQuantity) - parseFloat(record.acceptedQuantity)} t` },
      { label: "Payment status", value: <Badge tone="warning">Payment not recorded</Badge> },
      { label: "Export reconciliation", value: <button className="button button-secondary" type="button" onClick={exportExample}>Export CSV</button> },
    ]} />
  </Card></div>;
}

function ProjectOverview({ role }: { role: OperationalRole }) {
  const allocation = useAllocationReview();
  const gateVisits = useReviewGateVisits();
  const visitors = useReviewVisitorSummaries();
  const work = useReviewWorkSnapshot();
  const summary = reviewRoles[role].label + " summary";

  if (role === "gate") {
    const arrived = gateVisits.filter(visit => visit.arrivedAt.startsWith(reviewDay)).length;
    const departed = gateVisits.filter(visit => visit.departedAt?.startsWith(reviewDay)).length;
    const active = gateVisits.filter(visit => !visit.departedAt).length;
    return <>
      <MetricCards label={summary} items={[
        { label: "Expected today", value: todaysGroups.length, detail: "Activity groups" },
        { label: "Vehicle arrivals", value: arrived, detail: "Today" },
        { label: "Vehicles on site", value: active },
        { label: "Visitors on site", value: visitors.filter(visit => !visit.departedAt).length },
      ]} />
      <RecordsBarChart title="Vehicle movements today" data={[
        { label: "Arrivals", value: arrived },
        { label: "Departures", value: departed },
      ]} />
    </>;
  }

  if (role === "site") {
    const routing = todaysGroups.map(group => getAllocationTotals(allocation, group));
    const fullyAllocated = routing.filter(group => group.unallocated <= 0).length;
    const partiallyAllocated = routing.filter(group => group.unallocated > 0 && group.allocated > 0).length;
    const unallocated = routing.length - fullyAllocated - partiallyAllocated;
    const collected = new Set(gateVisits.filter(visit => visit.activity === "equipment-collection" && visit.departedAt)
      .map(visit => visit.departureAssetId ?? visit.assetId));
    const awaitingCollection = reviewEquipmentLifecycle.filter(item => item.offHireAt && !item.collectedAt && !collected.has(item.asset)).length;

    return <>
      <MetricCards label={summary} items={[
        { label: "Expected today", value: todaysGroups.length, detail: "Activity groups" },
        { label: "Vehicles on site", value: gateVisits.filter(visit => !visit.departedAt).length },
        { label: "Groups requiring locations", value: partiallyAllocated + unallocated, tone: unallocated + partiallyAllocated > 0 ? "warning" : "neutral" },
        { label: "Assets awaiting collection", value: awaitingCollection },
      ]} />
      <RecordsBarChart title="Routing coverage today" data={[
        { label: "Fully allocated", value: fullyAllocated },
        { label: "Partially allocated", value: partiallyAllocated },
        { label: "Unallocated", value: unallocated },
      ]} />
    </>;
  }

  if (role === "procurement") {
    const suppliers = Map.groupBy(allocationGroups, group => group.supplier);
    return <>
      <MetricCards label={summary} items={[
        { label: "Scheduled orders", value: new Set(allocationGroups.map(group => group.reference)).size },
        { label: "Activity groups due today", value: todaysGroups.length },
        { label: "Suppliers scheduled", value: suppliers.size },
        { label: "Additional orders created", value: work.filter(record => record.role === "procurement" && record.mode === "order-draft").length },
      ]} />
      <RecordsBarChart title="Scheduled activity groups by supplier"
        data={[...suppliers].map(([label, groups]) => ({ label, value: groups.length }))} />
    </>;
  }

  const record = reconciliationRecords();
  const ordered = currencyValue(record.ordered);
  const accepted = currencyValue(record.accepted);
  const invoiced = currencyValue(record.invoiced);
  const variance = invoiced - accepted;
  return <>
    <MetricCards label={summary} items={[
      { label: "Ordered", value: pounds.format(ordered) },
      { label: "Accepted", value: pounds.format(accepted) },
      { label: "Invoiced", value: pounds.format(invoiced) },
      { label: "Variance to review", value: pounds.format(variance), tone: variance !== 0 ? "warning" : "neutral" },
    ]} />
    <RecordsBarChart title="Order to invoice value" subtitle={record.orderedQuantity + " ordered · Excl. VAT"}
      formatValue={pounds.format} data={[
        { label: "Ordered", value: ordered },
        { label: "Accepted", value: accepted },
        { label: "Invoiced", value: invoiced },
      ]} />
  </>;
}

export function ReviewRecords({ role, overview }: { role: OperationalRole; overview: boolean }) {
  const primaryAction = role === "gate" ? "Record a vehicle" : role === "site" ? "Assign locations"
    : role === "finance" ? "Review reconciliation" : "View orders";
  return <div className="stack">
    {overview && <ProjectOverview role={role} />}
    {role === "finance" ? <ExampleReconciliation /> : (
      <Card title={role === "procurement" ? "Scheduled orders" : "Expected activity groups"}>
        <ReviewTable label="Expected activity groups" headings={["Ordered item", "Supplier", "Quantity", "Expected date", "Order reference"]}
          rows={reviewOrders(role === "procurement" ? allocationGroups : todaysGroups)} />
      </Card>
    )}
    {role === "procurement" && <div id="accepted-order-records"><Card title="Matched order and receipts">
      <ReviewTable label="Matched order and receipts" headings={["Ordered quantity", "Accepted quantity", "Receipt reference", "Order reference"]}
        rows={readAskDemo.finance().map(row => [row[3], row[4], row[1], row[0]])} />
    </Card></div>}
    {!overview && (role === "finance" || role === "procurement") && <ReviewConfirmedWork role={role} />}
    {overview && role === "gate" && <ManualVisitorReview actor={reviewRoles.gate.actor} />}
    {overview && <ReviewFactTable label="Project actions" rows={[
      { label: "Manual workspace", value: <Link href={reviewHref(role, "work")}>{primaryAction}</Link> },
      { label: "Assistant", value: <Link href={reviewHref(role, "ask")}>Ask Flowgrithm</Link> },
    ]} />}
  </div>;
}
