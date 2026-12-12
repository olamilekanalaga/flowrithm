"use client";

import Link from "next/link";
import { Badge, Card, Metrics } from "@/components/ui";
import { readAskDemo } from "./ask-engine";
import { ReviewConfirmedWork } from "./ask-work-draft";
import { allocationGroups, useAllocationReview, getAllocationReviewReminders } from "./bulk-allocation-data";
import { useReviewVisitorSummaries } from "./review-visitor-data";
import { ManualVisitorReview } from "./review-visitors";
import { toAskGateVisit, useReviewGateVisits } from "./manual-gate-data";
import { reviewHref, reviewRoles, type ReviewRole } from "./review-navigation";
import styles from "./review.module.css";

const workflowMetrics = {
  gate: [],
  site: [{ label: "Awaiting collection", value: "3 assets" }],
  procurement: [
    { label: "Active orders", value: "4" },
    { label: "Scheduled activity groups", value: "4" },
    { label: "Supplier follow-ups", value: "2" },
  ],
  finance: [
    { label: "Ordered", value: "£12,500" },
    { label: "Accepted", value: "£12,000" },
    { label: "Invoiced", value: "£12,500" },
    { label: "Variance to review", value: "£500" },
  ],
  company: [
    { label: "Projects", value: "2" },
    { label: "Recorded invoice value", value: "£22,100" },
    { label: "Open discrepancies", value: "2" },
  ],
} satisfies Record<Exclude<ReviewRole, "owner">, { label: string; value: string }[]>;

const todaysGroups = allocationGroups.filter(group => group.date === "2026-12-14");
const reviewDateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const reviewOrders = (groups: typeof allocationGroups) => groups.map(group => [
  group.reference, group.material, `${group.quantity} ${group.unit}`, group.supplier, reviewDateFormat.format(new Date(group.date)),
]);

const sources = [
  ["Purchase order", "PO-2118", "500 t", "£12,500"],
  ["Goods receipts", "GR-2118A–C", "480 t", "£12,000"],
  ["Supplier invoice", "INV-2118", "500 t", "£12,500"],
  ["Payments", "—", "—", "Unrecorded"],
];

function csvCell(value: string) { return '"' + value.replaceAll('"', '""') + '"'; }

export function ReviewTable({ label, headings, rows }: { label: string; headings: readonly string[]; rows: readonly string[][] }) {
  return <div className={styles.tableRegion} role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.join("|")}>{row.map((cell, index) => index === 0
        ? <th scope="row" key={headings[index]}>{cell}</th>
        : <td key={headings[index]}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function ExampleReconciliation() {
  const headings = ["Record", "Reference", "Quantity", "Value excl. VAT"];
  function exportExample() {
    const csv = [headings, ...sources].map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowgrithm-example-reconciliation.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div id="three-way-match"><Card title="December reconciliation" action={<button className="button button-secondary" type="button" onClick={exportExample}>Export CSV</button>}>
    <div className="stack">
      <ReviewTable label="Three-way match" headings={headings} rows={sources} />
      <div className={styles.reconciliationFoot}><Badge tone="warning">£500 to investigate</Badge><span>20 t difference · Payment not recorded</span></div>
    </div>
  </Card></div>;
}

export function ReviewRecords({ role, overview }: { role: Exclude<ReviewRole, "owner">; overview: boolean }) {
  const allocation = useAllocationReview();
  const gateVisits = useReviewGateVisits();
  const visitorVisits = useReviewVisitorSummaries();
  const recent = role === "gate" || role === "site" ? gateVisits.map(toAskGateVisit) : [];
  const reminders = role === "site" ? getAllocationReviewReminders(allocation, "2026-12-14") : [];
  const active = recent.filter(visit => !visit.departure).length;
  const departedToday = gateVisits.filter(visit => visit.departedAt?.slice(0, 10) === "2026-12-14").length;
  const awaiting = new Set(reminders
    .filter(reminder => reminder.kind === "unallocated" || reminder.kind === "partial")
    .flatMap(reminder => reminder.groupIds)).size;
  const metrics = role === "gate" || role === "site" ? [
    { label: "Expected today", value: `${todaysGroups.length} activity groups` },
    { label: "Vehicles on site", value: String(active) },
    role === "gate" ? { label: "Departed today", value: String(departedToday) }
      : { label: "Groups requiring locations", value: String(awaiting) },
    ...(role === "gate" ? [{ label: "Visitors on site", value: String(visitorVisits.filter(row => !row.departedAt).length) }] : workflowMetrics[role]),
  ] : workflowMetrics[role];
  return <div className="stack">
    <Metrics items={metrics} />
    {role === "finance" ? <ExampleReconciliation /> : role === "company" ? (
      <Card title="Projects">
        <ReviewTable label="Company project summary" headings={["Project", "Location", "Recorded invoices", "Open variances"]}
          rows={[
            ["Alderbank Works", "Chatham", "£12,500", "1"],
            ["Foundry Access Road", "Rochester", "£9,600", "1"],
          ]} />
      </Card>
    ) : (
      <Card title={role === "procurement" ? "Scheduled orders" : "Expected activity groups"}>
        <ReviewTable label="Expected activity groups" headings={["Order", "Activity", "Quantity", "Supplier", "Expected date"]}
          rows={reviewOrders(role === "procurement" ? allocationGroups : todaysGroups)} />
      </Card>
    )}
    {role === "procurement" && <div id="accepted-order-records"><Card title="Matched order and receipts">
      <ReviewTable label="Matched order and receipts" headings={["Purchase order", "Receipt", "Ordered quantity", "Accepted quantity"]}
        rows={readAskDemo.finance().map(row => [row[0], row[1], row[3], row[4]])} />
    </Card></div>}
    {!overview && (role === "finance" || role === "procurement") && <ReviewConfirmedWork role={role} />}
    {overview && role === "gate" && <ManualVisitorReview actor={reviewRoles.gate.actor} />}
    {overview && <Card title="Project actions">
      <div className="actions">
        <Link className="button button-primary" href={reviewHref(role, "work")}>{role === "gate" ? "Record a vehicle" : role === "site" ? "Assign locations" : role === "finance" ? "Review reconciliation" : role === "company" ? "View projects" : "View orders"}</Link>
        <Link className="button button-secondary" href={reviewHref(role, "ask")}>Ask Flowgrithm</Link>
      </div>
    </Card>}
  </div>;
}
