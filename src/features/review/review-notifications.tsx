"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Card, EmptyState } from "@/components/ui";
import { ownerMetrics, useAdminReview } from "./admin-review-data";
import { aiAlertLabels, infrastructureSummary, useAiCommercial } from "./ai-commercial-data";
import { getAllocationReviewReminders, useAllocationReview } from "./bulk-allocation-data";
import { reviewHref, type ReviewRole, type ReviewView } from "./review-navigation";
import styles from "./review.module.css";

type Reminder = { label: string; source: string; count: number; destination: ReviewView };

const reviewNotices: Partial<Record<ReviewRole, Reminder[]>> = {
  gate: [{ label: "Review unexpected visit", source: "Gate · G-2026-006", count: 1, destination: "work" }],
  site: [{ label: "Awaiting collection", source: "Equipment register", count: 3, destination: "ask" }],
  procurement: [{ label: "Suppliers to follow up", source: "Open orders", count: 2, destination: "work" }],
  finance: [{ label: "Invoice discrepancy", source: "INV-2118", count: 1, destination: "work" }],
  company: [{ label: "Project discrepancies", source: "Company project summary", count: 2, destination: "work" }],
};

export function ReviewNotifications({ role }: { role: ReviewRole }) {
  const allocation = useAllocationReview();
  const admin = useAdminReview();
  const commercial = useAiCommercial();
  const [previewEmail, setPreviewEmail] = useState(false);
  const allocationView = role === "gate" ? "allocations" : "work";
  const scoped = role === "gate" || role === "site";
  const today = scoped ? getAllocationReviewReminders(allocation, "2026-12-14") : [];
  const tomorrow = scoped ? getAllocationReviewReminders(allocation, "2026-12-15")
    .filter(({ kind }) => kind === "unallocated" || kind === "partial") : [];
  const reminders: Reminder[] = [
    ...today.filter(({ kind }) => role === "site" || (kind !== "excess" && kind !== "changed"))
      .map(({ label, count }) => ({ label, count, source: "14 Dec 2026 · Allocations", destination: allocationView as ReviewView })),
    ...tomorrow.map(({ label, count }) => ({ label, count, source: "15 Dec 2026 · Tomorrow", destination: allocationView as ReviewView })),
    ...(reviewNotices[role] ?? []),
    ...(role === "owner" && ownerMetrics(admin).pending > 0
      ? [{ label: "Company registrations to review", source: "Platform records", count: ownerMetrics(admin).pending,
        destination: "work" as const }]
      : []),
    ...(role === "owner" ? infrastructureSummary(commercial).notifications.map((alert): Reminder => ({
      label: aiAlertLabels[alert], source: "AI Infrastructure", count: 1, destination: "ai-infrastructure",
    })) : []),
  ];

  return <div className="stack">
    <Card title="In-app reminders">
      {reminders.length ? <div className={styles.tableRegion} role="region" aria-label="Review reminders" tabIndex={0}>
        <table aria-label="Review reminders">
          <thead><tr><th scope="col">Reminder</th><th scope="col">Source</th><th scope="col">Count</th><th scope="col">Action</th></tr></thead>
          <tbody>{reminders.map(reminder => {
            const id = reminder.label + reminder.source;
            return <tr key={id}>
              <th scope="row">{reminder.label}</th>
              <td>{reminder.source}</td><td>{reminder.count}</td>
              <td><Link href={reviewHref(role, reminder.destination)}>Review</Link></td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <EmptyState title="No current reminders" />}
    </Card>
    <Card title="Email delivery" action={<Badge>Preview only</Badge>}>
      <div className="stack">
        <div className="actions"><button type="button" className="button button-secondary"
          aria-expanded={previewEmail} onClick={() => setPreviewEmail(current => !current)}>{previewEmail ? "Hide email preview" : "Preview email"}</button></div>
        {previewEmail && <div className={styles.emailPreview}>
          <strong>{reminders[0]?.label ?? "Project reminders"}</strong>
          <p>{role === "owner" ? "Flowgrithm SaaS" : "Alderbank Works"} · {reminders[0]?.source ?? "14 Dec 2026"}</p>
          <p className={styles.noticeSource}>Sample message · Email delivery off</p>
        </div>}
      </div>
    </Card>
  </div>;
}
