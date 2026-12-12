"use client";

import { ReviewCompanyAiWallet } from "./ai-wallet-review";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Card, PageTitle } from "@/components/ui";
import { AiInfrastructure, CompanyAiUsage, EmployeeAiUsage, PlatformAiUsage } from "./ai-commercial-dashboards";
import { AiQuestionIntelligence, AiSecurityDiagnostics } from "./ai-oversight";
import { AiPlanComparison } from "./ai-plan-comparison";
import { AdminAskReview } from "./admin-ask-review";
import { AdminReviewRecords } from "./admin-review-records";
import { AskReview } from "./ask-review";
import type { DailyAskLink } from "./daily-suggestion-registry";
import { DailyIntelligenceReview } from "./daily-intelligence-review";
import { BulkAllocationReview } from "./bulk-allocation";
import { ManualGateReview } from "./manual-gate";
import { ReviewNotifications } from "./review-notifications";
import { ReviewRecords } from "./review-records";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import { reviewHref, reviewNavigation, reviewRoles, resolveReviewRole, resolveReviewView, type ReviewRole, type ReviewView } from "./review-navigation";
import styles from "./review.module.css";

const paths: Partial<Record<ReviewView, string>> = {
  overview: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  work: "M5 4h14v16H5zM8 9h8m-8 4h8m-8 4h5",
  allocations: "M4 6h7m2 0h7M4 12h11m2 0h3M4 18h4m2 0h10",
  "daily-intelligence": "M4 4v16h16M8 15l4-5 3 2 5-7",
  "my-activity": "M4 12h4l2-6 4 12 2-6h4",
  ask: "M3 4h18v13H9l-6 4zm5 5h8m-8 4h5",
  notifications: "M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zm4 11h4",
};

function ViewIcon({ view }: { view: ReviewView }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[view] ?? paths.work} /></svg>;
}

function ReviewNav({ role, view, close }: { role: ReviewRole; view: ReviewView; close?: () => void }) {
  return <nav className={styles.navigation} aria-label="Review workspace">
    {reviewNavigation(role).map(item => (
      <Link href={reviewHref(role, item.view)} key={item.view} aria-current={view === item.view ? "page" : undefined} onClick={close}>
        <ViewIcon view={item.view} />{item.label}
      </Link>
    ))}
  </nav>;
}

export function ReviewWorkspace({ role, view, group, location, dailySuggestion }: {
  role: ReviewRole; view: ReviewView; group?: string; location?: string; dailySuggestion?: DailyAskLink;
}) {
  const router = useRouter();
  const menu = useRef<HTMLDialogElement>(null);
  const dialogId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const current = reviewRoles[role];
  const admin = role === "company" || role === "owner";
  const context = role === "owner" ? "Flowgrithm SaaS" : role === "company" ? "Alderbank Civils Ltd" : "Alderbank Works";
  const selected = reviewNavigation(role).find(item => item.view === view);
  const inheritedView = view === "allocations" ? "work" : view;

  return <div className={styles.shell}>
    <header className={styles.topbar}>
      <button className={styles.menuButton} type="button" aria-label="Open review navigation" aria-haspopup="dialog"
        aria-expanded={menuOpen} aria-controls={dialogId}
        onClick={() => { menu.current?.showModal(); setMenuOpen(true); }}>
        <svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22" stroke="currentColor" strokeWidth="1.7"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <Link href="/" className={styles.brand}>
        <Image src="/icons/flowgrithm-192.png" width={27} height={27} alt="" />
        <span>Flowgrithm</span>
      </Link>
      <div className={styles.controls}>
        <span className={styles.demoMark}>Demo</span>
        <label className={styles.workspaceSelect} title={current.label}>
          <span className="sr-only">Demo workspace</span>
          <select value={role} onChange={event => {
            const next = resolveReviewRole(event.target.value);
            menu.current?.close();
            router.push(reviewHref(next, resolveReviewView(next, inheritedView)));
          }}>
            {Object.entries(reviewRoles).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </label>
        <details className={styles.account}>
          <summary aria-label="Demo profile">{current.actor.split(" ").map(part => part[0]).join("")}</summary>
          <Card title="Profile">
            <ReviewFactTable label="Profile details" rows={[
              { label: "Name", value: current.actor },
              { label: "Role", value: current.label },
              { label: role === "owner" ? "Platform" : role === "company" ? "Company" : "Project", value: context },
            ]} />
          </Card>
        </details>
      </div>
    </header>

    <div className={styles.body}>
      <aside className={styles.sidebar} aria-label="Project sidebar">
        <div className={styles.project}><strong>{context}</strong></div>
        <ReviewNav role={role} view={view} />
        <Link href="/" className={styles.back}>Back to website</Link>
      </aside>
      <dialog ref={menu} id={dialogId} className={styles.drawer} aria-label="Review navigation"
        onClose={() => setMenuOpen(false)} onClick={event => { if (event.target === event.currentTarget) menu.current?.close(); }}>
        <div className={styles.drawerInside}>
          <div className={styles.drawerHeader}><strong>{context}</strong>
            <button type="button" className={styles.menuButton} aria-label="Close review navigation" onClick={() => menu.current?.close()}>×</button>
          </div>
          <ReviewNav role={role} view={view} close={() => menu.current?.close()} />
          <Link href="/" className={styles.back} onClick={() => menu.current?.close()}>Back to website</Link>
        </div>
      </dialog>

      <main className={styles.main} id="review-main">
        {view !== "ask" && <>
          <PageTitle title={selected?.label ?? "Overview"} />
          <ReviewMatrix label="Review context" columns={["Scope", "Record date", "Data"]} rows={[[context, "14 Dec 2026", "Fictional records"]]} />
        </>}
        {view === "ask" ? (admin ? <AdminAskReview key={role} role={role} dailySuggestion={dailySuggestion} /> : <AskReview key={role} role={role} projectName="Alderbank Works" dailySuggestion={dailySuggestion} />)
          : view === "daily-intelligence" || view === "my-activity" ? <DailyIntelligenceReview key={role + view} role={role} mode={view} />
          : view === "ai-usage" ? role === "owner" ? <PlatformAiUsage /> : role === "company" ? <CompanyAiUsage /> : <EmployeeAiUsage role={role} />
          : view === "ai-wallet" && role === "company" ? <ReviewCompanyAiWallet />
          : view === "plans" && role === "company" ? <AiPlanComparison />
          : view === "ai-infrastructure" && role === "owner" ? <AiInfrastructure />
          : view === "question-intelligence" && role === "owner" ? <AiQuestionIntelligence />
          : view === "security" && role === "owner" ? <AiSecurityDiagnostics />
          : view === "settings" && role === "owner" ? <Card title="Platform settings"><div className="actions">
            <Link href={reviewHref("owner", "ai-infrastructure")} className="button button-secondary">Infrastructure and alerts</Link>
            <Link href="/privacy" className="button button-secondary">Privacy draft</Link>
          </div></Card>
          : view === "notifications" ? <ReviewNotifications role={role} />
          : view === "work" && role === "site" ? <BulkAllocationReview workspace="site" initialGroupId={group} />
          : view === "allocations" && role === "gate" ? <BulkAllocationReview workspace="gate" initialGroupId={group} />
          : view === "work" && role === "gate" ? <ManualGateReview initialGroupId={group} initialLocationId={location} actor={current.actor} />
          : admin ? <AdminReviewRecords role={role} section={role === "owner" && ["subscriptions", "revenue", "leads"].includes(view) ? view as "subscriptions" | "revenue" | "leads" : undefined} />
          : <ReviewRecords role={role} overview={view === "overview"} />}
      </main>
    </div>
  </div>;
}
