"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Badge, Card, Notice } from "@/components/ui";
import { aiAvailability, getAiCommercialSnapshot } from "./ai-commercial-data";
import { reviewWalletCanSpend, reviewWalletPrice, settleReviewWalletRequest, useReviewWallet } from "./ai-wallet-review-data";
import { answerAdministration } from "./admin-review-prompts";
import {
  adminRecordLabel, confirmAdminReview, invitationExpiry, projectName, reviewCompany, reviewInvitationRoles, roleLabel,
  useAdminReview, type AdminDraft, type AdminOperation, type AdminReviewRole, type AdminReviewState,
} from "./admin-review-data";
import { assessAiPrompt } from "@/lib/saas/ai-runtime";
import { meterReviewConfirmation, meterReviewReply, ReviewAiUnavailable, ReviewAnswerFeedback, reviewAnswerOutcome, useReviewAiAccess } from "./ai-review-access";
import { AdaptiveAiSuggestions } from "./ai-suggestions";
import { askTableCsv, type AskTable } from "./ask-engine";
import { answerDailyReportQuestion, dailyContextLabel, dailyReportQuestionSelected, needsDatedAskSource, useDailyAskDraft } from "./daily-ask-context";
import { dailyEntitlementScope, type DailyAskLink } from "./daily-suggestion-registry";
import { AskWorkspaceLinks } from "./ask-workspace-links";
import { useAskSession, type ConfirmedReviewAction } from "./ask-session";
import { ReviewConversationTable, ReviewFactTable, ReviewMatrix } from "./review-tables";
import { reviewHref } from "./review-navigation";
import styles from "./ask-review.module.css";

const titles: Record<AdminOperation, string> = {
  create_project: "Create project", generate_employee_invitation: "Generate invitations",
  revoke_invitation: "Revoke invitation", revoke_project_membership: "Revoke employee access",
  assign_project_membership: "Assign project access", review_company_registration: "Approve company registration",
};

const ukDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
});
const displayCredits = new Intl.NumberFormat("en-GB");
const displayPounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi;

function ActionReceipt({ receipt, state }: { receipt: ConfirmedReviewAction; state: AdminReviewState }) {
  const at = new Date(receipt.at);
  return <ReviewFactTable label="Confirmed action" rows={[
    { label: "Action", value: titles[receipt.operation as AdminOperation] ?? receipt.operation },
    { label: "Confirmed by", value: receipt.actor },
    { label: "Confirmed at", value: <time dateTime={receipt.at}>{Number.isFinite(at.getTime()) ? ukDateTime.format(at) : "Unavailable"}</time> },
    { label: "Resulting record", value: receipt.resultLabel ?? adminRecordLabel(state, receipt.resultRef) },
  ]} />;
}

function DraftOptions({ title, value, options, onChange }: {
  title: string; value?: string; options: { id: string; label: string }[]; onChange: (value: string) => void;
}) {
  return <select aria-label={title} required value={value ?? ""} onChange={event => onChange(event.target.value)}>
    <option value="" disabled>Select an option</option>
    {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
  </select>;
}

function AdminActionForm({ draft, state, onEdit, onConfirm, onCancel }: {
  draft: AdminDraft; state: AdminReviewState; onEdit: (fields: Record<string, string>) => void; onConfirm: () => void; onCancel: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const { operation, fields } = draft;
  const invitation = operation === "generate_employee_invitation";
  const assignment = operation === "assign_project_membership";
  const companyWide = invitation && fields.role === "company_admin";
  const eligibleApproval = operation !== "review_company_registration" || state.companies.some(company =>
    company.id === fields.company && company.status === "Pending" && company.verified);
  const projects = state.projects.map(project => ({ id: project.id, label: project.name }));
  const memberChoices = state.memberships.filter(member => member.status === "Assigned").map(member =>
    ({ id: member.id, label: `${member.name} · ${projectName(state, member.project)}` }));
  const editableRoles = Object.entries(reviewInvitationRoles).filter(([id]) => !assignment || id !== "company_admin")
    .map(([id, label]) => ({ id, label }));
  function set(field: string, value: string) {
    setConfirmed(false);
    onEdit({
      ...fields, [field]: value,
      ...(invitation && field === "role" && value === "company_admin" ? { project: "" } : {}),
    });
  }

  return <Card title={titles[operation]} action={<Badge>Review action</Badge>}>
    <form className="stack" onSubmit={event => { event.preventDefault(); if (confirmed && eligibleApproval) onConfirm(); }}>
      <ReviewFactTable label="Proposed action" rows={[
        { label: "Scope", value: operation === "review_company_registration" ? "Flowgrithm SaaS" : reviewCompany },
        ...(operation === "create_project" ? [
          { label: "Project name", value: <input aria-label="Project name" required value={fields.name ?? ""} maxLength={90} onChange={event => set("name", event.target.value)} /> },
          { label: "Location", value: <input aria-label="Location" required value={fields.location ?? ""} maxLength={120} onChange={event => set("location", event.target.value)} /> },
        ] : []),
        ...(assignment || operation === "revoke_project_membership" ? [{
          label: "Employee assignment", value: <DraftOptions title="Employee assignment" value={fields.membership} options={memberChoices} onChange={value => set("membership", value)} />,
        }] : []),
        ...((invitation || assignment) && !companyWide ? [{
          label: "Project", value: <DraftOptions title="Project" value={fields.project} options={projects} onChange={value => set("project", value)} />,
        }] : []),
        ...(invitation || assignment ? [{
          label: "Assigned role", value: <DraftOptions title="Assigned role" value={fields.role} options={editableRoles} onChange={value => set("role", value)} />,
        }] : []),
        ...(invitation ? [
          { label: "Number of invitations", value: <input aria-label="Number of invitations" required type="number" min={1} max={20} value={fields.count} onChange={event => set("count", event.target.value)} /> },
          { label: "Expiry in days", value: <input aria-label="Expiry in days" required type="number" min={1} max={30} value={fields.days} onChange={event => set("days", event.target.value)} /> },
          { label: "Bind to email (optional)", value: <input aria-label="Bind to email (optional)" type="email" maxLength={254} value={fields.email} onChange={event => set("email", event.target.value)} /> },
        ] : []),
        ...(operation === "revoke_invitation" ? [{
          label: "Unused invitation", value: <DraftOptions title="Unused invitation" value={fields.invitation}
            options={state.invitations.filter(item => item.status === "Unused").map(item => ({
              id: item.id, label: `${projectName(state, item.project)} · ${roleLabel(item.role)} · ${item.id}`,
            }))} onChange={value => set("invitation", value)} />,
        }] : []),
        ...(operation === "review_company_registration" ? [{
          label: "Company registration", value: <DraftOptions title="Company registration" value={fields.company}
            options={state.companies.filter(company => company.status === "Pending" && company.verified).map(company => ({
              id: company.id, label: company.name + " · Email verified",
            }))} onChange={value => set("company", value)} />,
        }] : []),
      ]} />
      {invitation && <ReviewFactTable label="Invitation terms" rows={[
        { label: "Scope", value: companyWide ? "Company-wide management access" : fields.project ? projectName(state, fields.project) : "Project required" },
        { label: "Expires", value: invitationExpiry(fields.days ?? "") || "Valid expiry required" },
        { label: "Redemption", value: "Single use per invitation" },
        { label: "Email binding", value: fields.email ? "Required for the supplied address" : "Unbound" },
      ]} />}
      {companyWide && <Notice title="Company-wide grant" tone="warning">This review simulates management invitations. Confirm the intended role before sharing a sample code.</Notice>}
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
        <span>I confirm this simulated action.</span>
      </label>
      <div className="actions">
        <button className="button button-primary" type="submit" disabled={!confirmed || !eligibleApproval}>Confirm action</button>
        <button className="button button-secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  </Card>;
}

function exportAdminTable(value: AskTable) {
  const url = URL.createObjectURL(new Blob([askTableCsv(value)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "flowgrithm-review-" + value.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function tryCopy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch { return false; }
}

export function AdminAskReview({ role, dailySuggestion }: { role: AdminReviewRole; dailySuggestion?: DailyAskLink }) {
  const state = useAdminReview();
  const context = role === "owner" ? "Flowgrithm SaaS" : reviewCompany;
  const reportScope = dailySuggestion ? dailyEntitlementScope(role, dailySuggestion.projectId) : undefined;
  const scopedContext = reportScope && reportScope !== "company" && reportScope !== "platform" ? reportScope : context;
  const session = useAskSession(role, scopedContext);
  const access = useReviewAiAccess(role, reportScope);
  const wallet = useReviewWallet();
  const chargeCredits = reviewWalletPrice();
  const walletPaused = role === "company" && !reviewWalletCanSpend(wallet, chargeCredits);
  const companyCharges = wallet.transactions.filter(entry => entry.role === "company").reduce((sum, entry) => sum + entry.minor, 0);
  const [question, setQuestion] = useDailyAskDraft(role, scopedContext, dailySuggestion, access.available);
  const [draft, setDraft] = useState<AdminDraft | null>(null);
  const [issued, setIssued] = useState<{ id: string; code: string }[]>([]);
  const confirmationAttempt = useRef<AdminDraft | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  function append(text: string, receipt?: ConfirmedReviewAction) {
    session.append([{ id: crypto.randomUUID(), kind: "answer", text, receipt }]);
  }

  function send(text: string, selectedSuggestion = false) {
    const started = performance.now();
    const original = text.trim();
    if (!access.available || walletPaused || !original || original.length > 500) return;
    const assessed = assessAiPrompt(original, {
      allowFollowUp: draft !== null || Boolean(session.thread?.messages.length),
      allowInvitationDetails: draft?.operation === "generate_employee_invitation",
    });
    if (assessed.status === "empty") return;
    const trimmed = assessed.text ?? (assessed.status === "restricted" ? "[Restricted content]" : original);
    const fromDaily = dailyReportQuestionSelected(dailySuggestion, trimmed);
    const usesReport = Boolean(dailySuggestion && (fromDaily || needsDatedAskSource(role, dailySuggestion)));
    const { draft: next, ...reply } = assessed.status === "domain"
      ? dailySuggestion && usesReport
        ? { ...answerDailyReportQuestion(role, dailySuggestion, fromDaily), draft: undefined }
        : answerAdministration(role, trimmed, state, draft)
      : { draft: undefined, text: assessed.message ?? "I can only assist with Flowgrithm operations and authorised company information." };
    const publicPrompt = trimmed.replace(emailPattern, "[email private]");
    const safeReply = { ...reply, text: reply.text.replace(emailPattern, "[email private]") };
    const requestId = crypto.randomUUID();
    const outcome = assessed.status === "restricted" ? "denied" : assessed.status === "out-of-domain" ? "unsupported" : next
      ? reply.text.endsWith("?") ? "clarification" : "drafted" : reviewAnswerOutcome(reply.text);
    const needsModel = assessed.status === "domain" && !usesReport;
    const billable = role === "company" && needsModel && (outcome === "answered" || outcome === "drafted" || outcome === "clarification");
    const charge = billable ? settleReviewWalletRequest({ role, scope: reportScope ?? "company", requestId, credits: chargeCredits }) : undefined;
    if (billable && !charge) return;
    const interactionId = meterReviewReply({ role, scope: reportScope, requestId, prompt: publicPrompt, response: safeReply.text, outcome, selectedSuggestion: selectedSuggestion || fromDaily, needsModel, fromDaily: assessed.status === "domain" && usesReport, elapsedMs: performance.now() - started });
    session.append([
      { id: requestId, kind: "user", text: publicPrompt },
      { id: crypto.randomUUID(), kind: "answer", text: safeReply.text, reply: safeReply, interactionId, feedbackAvailable: outcome === "answered", charge: charge ?? undefined },
    ]);
    if (assessed.status === "domain") setDraft(next ?? null);
    setQuestion("");
    setIssued([]);
    setFailure(null);
    setStatus(null);
  }

  function confirm() {
    if (!draft || confirmationAttempt.current === draft) return;
    if (!aiAvailability(getAiCommercialSnapshot(), role, reportScope).available) {
      setFailure("Ask access has changed. Review the workspace before confirming.");
      return;
    }
    confirmationAttempt.current = draft;
    const result = confirmAdminReview(role, draft, true);
    if (!result.ok) {
      confirmationAttempt.current = null;
      setFailure(result.message);
      return;
    }
    setDraft(null);
    setFailure(null);
    setStatus(null);
    setIssued(result.codes ?? []);
    const latest = session.thread?.messages.at(-1);
    if (latest) meterReviewConfirmation(role, latest.id, latest.interactionId, reportScope);
    append(result.message + " · Simulated", result.receipt);
  }

  function reset() {
    setDraft(null);
    setIssued([]);
    setQuestion("");
    setFailure(null);
    setStatus(null);
  }

  async function copy(text: string) {
    setStatus(await tryCopy(text) ? "Copied." : "Clipboard unavailable. Select the text to copy it.");
  }

  async function shareCodes() {
    const text = issued.map(code => code.code).join("\n");
    if (navigator.share) {
      try { await navigator.share({ title: "Fictional Flowgrithm invitations", text }); return; }
      catch { /* Copy offers an alternative when sharing is unavailable. */ }
    }
    await copy(text);
  }

  const messages = session.thread?.messages ?? [];
  return <section className={styles.workspace} aria-labelledby="admin-ask-title">
    <div className={styles.heading}>
      <h1 id="admin-ask-title">Ask Flowgrithm</h1>
      <button type="button" className={styles.secondary} onClick={() => { session.start(); reset(); }}>New conversation</button>
    </div>
    <ReviewMatrix label="Workspace context" columns={["Role", "Scope", "Session"]} rows={[
      [role === "owner" ? "Platform Owner" : "Company Admin", dailySuggestion ? context + " · Daily Intelligence · " + dailyContextLabel(dailySuggestion) : context, "Fictional review"],
    ]} />
    <AskWorkspaceLinks role={role} />
    {role === "company" && <ReviewFactTable label="Company AI wallet" rows={[
      { label: "Billing mode", value: wallet.mode === "prepaid" ? "Prepaid" : "Pay-as-you-go" },
      { label: "Company credit balance", value: displayCredits.format(wallet.availableCredits) + " credits" },
      { label: "GBP equivalent", value: displayPounds.format(wallet.availableCredits / 100) },
      { label: "My simulated AI charges", value: displayPounds.format(companyCharges / 100) },
    ]} />}
    {walletPaused && <Notice title={wallet.mode === "payg" ? "Spending limit reached" : "AI credits exhausted"} tone="warning">
      <Link href={reviewHref("company", "ai-wallet")}>Open AI Wallet and Billing</Link>
    </Notice>}
    <ReviewAiUnavailable role={role} status={access} />
    <div className={styles.layout}>
      <details className={styles.history}>
        <summary>Conversation history</summary>
        <div className={styles.historyBody}>
          <ReviewMatrix label="Saved conversations" columns={["Conversation"]} rows={session.threads.map(thread => [
            <button type="button" className={styles.secondary} key={thread.id}
              aria-current={thread.id === session.thread?.id ? "true" : undefined}
              onClick={() => { session.select(thread.id); reset(); }}>{thread.title}</button>,
          ])} empty="No saved conversations." />
        </div>
      </details>
      <div className={styles.chat}>
        <div className={styles.chatBody}>
          <details className={styles.suggestionDetails} open={!messages.length}>
            <summary>Suggested questions</summary>
            {access.available && !walletPaused && <AdaptiveAiSuggestions role={role} onSelect={value => send(value, true)} />}
          </details>
          <ReviewConversationTable rows={messages.map(message => ({
            id: message.id, speaker: message.kind === "user" ? "You" : "Ask Flowgrithm",
            body: <article className={styles.message}>
              <p>{message.text}</p>
              {message.reply?.range && <ReviewFactTable label="Reporting period" rows={[{ label: "Period", value: message.reply.range }]} />}
              {message.receipt && <ActionReceipt receipt={message.receipt} state={state} />}
              {message.charge && <ReviewFactTable label="Simulated charge" rows={[
                { label: "Simulated cost", value: displayCredits.format(message.charge.credits) + " credits (" + displayPounds.format(message.charge.chargeMinor / 100) + ")" },
                { label: "Remaining company balance", value: displayCredits.format(message.charge.remainingCredits) + " credits" },
              ]} />}
              {message.feedbackAvailable && message.interactionId && <ReviewAnswerFeedback interactionId={message.interactionId} />}
              {message.reply?.tables?.map(value => <section className={styles.replyTable} key={value.title}>
                <div className={styles.tableHeading}>
                  <h3>{value.title}</h3>
                  <div className={styles.buttons}>
                    <button type="button" className={styles.secondary} onClick={() => void copy([value.columns, ...value.rows].map(row => row.join("\t")).join("\n"))}>Copy table</button>
                    <button type="button" className={styles.secondary} onClick={() => exportAdminTable(value)}>Export CSV</button>
                  </div>
                </div>
                <ReviewMatrix label={value.title} columns={value.columns} rows={value.rows} />
              </section>)}
              {!!message.reply?.sourceLinks?.length && <ReviewMatrix label="Report records" columns={["Source record"]} rows={
                message.reply.sourceLinks.map(source => [<Link href={source.href} key={source.label + source.href}>{source.label}</Link>])
              } />}
              {!!message.reply?.sources?.length && <ReviewMatrix label="Source references" columns={["Reference"]} rows={
                message.reply.sources.map(source => [message.reply?.sourceLinks?.length ? source : <Link href={reviewHref(role, "work")} key={source}>{source}</Link>])
              } />}
            </article>,
          }))} />
          {draft && access.available && <AdminActionForm key={messages.at(-1)?.id ?? draft.operation} draft={draft} state={state} onEdit={fields => {
            setDraft({ ...draft, fields }); setFailure(null);
          }} onConfirm={confirm} onCancel={() => { setDraft(null); setFailure(null); append("Proposal cancelled."); }} />}
          {failure && <Notice title="Action could not be confirmed" tone="negative">{failure}</Notice>}
          {issued.length > 0 && <Card title="Fictional invitation codes" action={<Badge>Shown once</Badge>}>
            <div className="stack">
              <ReviewMatrix label="Fictional codes for one-time display" columns={["Invitation", "Fictional code", "Action"]} rows={
                issued.map((entry, index) => [index + 1,
                  <input key={entry.id} aria-label={"Fictional invitation " + (index + 1)} readOnly value={entry.code} />,
                  <button key={entry.id + "-copy"} type="button" className={styles.secondary} onClick={() => void copy(entry.code)}>Copy code</button>])
              } />
              <div className={styles.buttons}>
                <button type="button" className={styles.secondary} onClick={() => void shareCodes()}>Share sample codes</button>
                <button type="button" className={styles.secondary} onClick={() => { setIssued([]); setStatus(null); }}>Dismiss codes</button>
              </div>
            </div>
          </Card>}
          {status && <p role="status" className={styles.meta}>{status}</p>}
        </div>
        <form className={styles.composer} onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); send(question); }}>
          <label htmlFor="admin-question">Ask a question or start an action</label>
          <textarea id="admin-question" value={question} maxLength={500} onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); send(question); } }} />
          <div className={styles.buttons}><button className={styles.primary} type="submit" disabled={!access.available || walletPaused || !question.trim()}>Send</button></div>
        </form>
      </div>
    </div>
  </section>;
}
