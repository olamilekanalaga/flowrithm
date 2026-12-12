"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Card, EmptyState } from "@/components/ui";
import { ownerMetrics, useAdminReview } from "./admin-review-data";
import { aiAlertLabels, infrastructureSummary, useAiCommercial } from "./ai-commercial-data";
import { getAllocationReviewReminders, useAllocationReview } from "./bulk-allocation-data";
import { buildDailyIntelligenceReport, useDailyIntelligenceSources } from "./daily-intelligence-data";
import { useDailyReportPreferences } from "./daily-intelligence-review-state";
import { reviewHref, type ReviewRole } from "./review-navigation";
import styles from "./review.module.css";

type Reminder = { label: string; source: string; count: number; href: string };

const actionableFindings: Partial<Record<ReviewRole, readonly string[]>> = {
  gate: ["missing-gate-evidence", "long-turnaround", "possible-duplicates"],
  site: ["site-gate-evidence", "site-collections"],
  procurement: ["supplier-lateness", "quantity-discrepancy"],
  finance: ["invoice-discrepancy", "payment-unconfirmed"],
  company: ["company-financial-variances"],
};

export function ReviewNotifications({ role }: { role: ReviewRole }) {
  const allocation = useAllocationReview();
  const admin = useAdminReview();
  const commercial = useAiCommercial();
  const [previewEmail, setPreviewEmail] = useState(false);
  const { actionReminders, reportCadence } = useDailyReportPreferences(role);
  const sources = useDailyIntelligenceSources();
  const dailyReport = buildDailyIntelligenceReport(sources, { role, scope: "role" });
  const findings = dailyReport.findings.filter(finding => actionableFindings[role]?.includes(finding.id)
    && finding.evidence.length > 0 && (finding.value ?? finding.evidence.length) > 0);
  const allocationView = role === "gate" ? "allocations" : "work";
  const scoped = role === "gate" || role === "site";
  const today = scoped ? getAllocationReviewReminders(allocation, "2026-12-14") : [];
  const tomorrow = scoped ? getAllocationReviewReminders(allocation, "2026-12-15")
    .filter(({ kind }) => kind === "unallocated" || kind === "partial") : [];
  const reminders: Reminder[] = [
    ...today.filter(({ kind }) => role === "site" || (kind !== "excess" && kind !== "changed"))
      .map(({ label, count }) => ({ label, count, source: "14 Dec 2026 · Allocations", href: reviewHref(role, allocationView) })),
    ...tomorrow.map(({ label, count }) => ({ label, count, source: "15 Dec 2026 · Tomorrow", href: reviewHref(role, allocationView) })),
    ...findings.map((finding): Reminder => ({
      label: finding.title, count: finding.value ?? finding.evidence.length,
      source: finding.evidence.map(record => record.reference).slice(0, 3).join(" · "),
      href: finding.evidence.length === 1 ? finding.evidence[0].href : reviewHref(role, "daily-intelligence"),
    })),
    ...(role === "owner" && ownerMetrics(admin).pending > 0
      ? [{ label: "Company registrations to review", source: "Platform records", count: ownerMetrics(admin).pending,
        href: reviewHref(role, "work") }]
      : []),
    ...(role === "owner" ? infrastructureSummary(commercial).notifications.map((alert): Reminder => ({
      label: aiAlertLabels[alert], source: "AI Infrastructure", count: 1, href: reviewHref("owner", "ai-infrastructure"),
    })) : []),
  ];

  const visible = actionReminders ? reminders : [];
  return <div className="stack">
    <Card title="Report delivery" action={<Badge>Simulation</Badge>}>
      <div className="actions"><span>{reportCadence === "off" ? "Report delivery off" : reportCadence + " report preference saved"}</span>
        <Link href={reviewHref(role, "daily-intelligence")} className="button button-secondary">Open reports</Link>
      </div>
    </Card>
    <Card title="In-app reminders">
      {visible.length ? <div className={styles.tableRegion} role="region" aria-label="Review reminders" tabIndex={0}>
        <table aria-label="Review reminders">
          <thead><tr><th scope="col">Reminder</th><th scope="col">Source</th><th scope="col">Count</th><th scope="col">Action</th></tr></thead>
          <tbody>{visible.map(reminder => {
            const id = reminder.label + reminder.source;
            return <tr key={id}>
              <th scope="row">{reminder.label}</th>
              <td>{reminder.source}</td><td>{reminder.count}</td>
              <td><Link href={reminder.href}>Review</Link></td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <EmptyState title={actionReminders ? "No current reminders" : "Action reminders are off"} />}
    </Card>
    <Card title="Email delivery" action={<Badge>Preview only</Badge>}>
      <div className="stack">
        <div className="actions"><button type="button" className="button button-secondary"
          aria-expanded={previewEmail} onClick={() => setPreviewEmail(current => !current)}>{previewEmail ? "Hide email preview" : "Preview email"}</button></div>
        {previewEmail && <div className={styles.emailPreview}>
          <strong>{visible[0]?.label ?? "Project reminders"}</strong>
          <p>{role === "owner" ? "Flowgrithm SaaS" : "Alderbank Works"} · {visible[0]?.source ?? "14 Dec 2026"}</p>
          <p className={styles.noticeSource}>Sample message · Email delivery off</p>
        </div>}
      </div>
    </Card>
  </div>;
}
