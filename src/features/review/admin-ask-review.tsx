"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Badge, Card, Field, Metrics, Notice } from "@/components/ui";
import { aiAvailability, getAiCommercialSnapshot } from "./ai-commercial-data";
import { answerAdministration } from "./admin-review-prompts";
import {
  confirmAdminReview, invitationExpiry, ownerMetrics, pounds, projectName, reviewCompany, reviewInvitationRoles, roleLabel,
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
import { ReviewTable } from "./review-records";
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
const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi;

function ActionReceipt({ receipt }: { receipt: ConfirmedReviewAction }) {
  const at = new Date(receipt.at);
  return <dl className={styles.sources} aria-label="Confirmed action">
    <div><dt>Action</dt><dd>{titles[receipt.operation as AdminOperation] ?? receipt.operation}</dd></div>
    <div><dt>Confirmed by</dt><dd>{receipt.actor}</dd></div>
    <div><dt>Confirmed at</dt><dd><time dateTime={receipt.at}>{Number.isFinite(at.getTime()) ? ukDateTime.format(at) : "Unavailable"}</time></dd></div>
    <div><dt>Audit reference</dt><dd>{receipt.id}</dd></div>
    <div><dt>Resulting record</dt><dd>{receipt.resultRef}</dd></div>
  </dl>;
}

function DraftOptions({ title, value, options, onChange }: {
  title: string; value?: string; options: { id: string; label: string }[]; onChange: (value: string) => void;
}) {
  return <Field label={title}><select aria-label={title} required value={value ?? ""} onChange={event => onChange(event.target.value)}>
    <option value="" disabled>Select an option</option>
    {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
  </select></Field>;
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
      <p className={styles.meta}>{operation === "review_company_registration" ? "Scope · Flowgrithm SaaS" : "Company · " + reviewCompany}</p>
      <div className="form-grid">
        {operation === "create_project" && <>
          <Field label="Project name"><input required value={fields.name ?? ""} maxLength={90} onChange={event => set("name", event.target.value)} /></Field>
          <Field label="Location"><input required value={fields.location ?? ""} maxLength={120} onChange={event => set("location", event.target.value)} /></Field>
        </>}
        {(assignment || operation === "revoke_project_membership") && <DraftOptions title="Employee assignment" value={fields.membership}
          options={memberChoices} onChange={value => set("membership", value)} />}
        {(invitation || assignment) && <>
          {!companyWide && <DraftOptions title="Project" value={fields.project} options={projects} onChange={value => set("project", value)} />}
          <DraftOptions title="Assigned role" value={fields.role} options={editableRoles} onChange={value => set("role", value)} />
        </>}
        {invitation && <>
          <Field label="Number of invitations"><input required type="number" min={1} max={20} value={fields.count} onChange={event => set("count", event.target.value)} /></Field>
          <Field label="Expiry in days"><input required type="number" min={1} max={30} value={fields.days} onChange={event => set("days", event.target.value)} /></Field>
          <Field label="Bind to email (optional)"><input type="email" maxLength={254} value={fields.email} onChange={event => set("email", event.target.value)} /></Field>
          <dl className={styles.sources} aria-label="Invitation terms">
            <div><dt>Scope</dt><dd>{companyWide ? "Company-wide management access" : fields.project ? projectName(state, fields.project) : "Project required"}</dd></div>
            <div><dt>Expires</dt><dd>{invitationExpiry(fields.days ?? "") || "Valid expiry required"}</dd></div>
            <div><dt>Redemption</dt><dd>Single use per invitation</dd></div>
            <div><dt>Email binding</dt><dd>{fields.email ? "Required for the supplied address" : "Unbound"}</dd></div>
          </dl>
          {companyWide && <Notice title="Company-wide grant" tone="warning">This review simulates management invitations. Confirm the intended role before sharing a sample code.</Notice>}
        </>}
        {operation === "revoke_invitation" && <DraftOptions title="Unused invitation" value={fields.invitation}
          options={state.invitations.filter(item => item.status === "Unused").map(item => ({
            id: item.id, label: `${item.id} · ${projectName(state, item.project)} · ${roleLabel(item.role)}`,
          }))} onChange={value => set("invitation", value)} />}
        {operation === "review_company_registration" && <DraftOptions title="Company registration" value={fields.company}
          options={state.companies.filter(company => company.status === "Pending" && company.verified).map(company => ({
            id: company.id, label: company.name + " · Email verified",
          }))} onChange={value => set("company", value)} />}
      </div>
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
    if (!access.available || !original || original.length > 500) return;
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
    const interactionId = meterReviewReply({ role, scope: reportScope, requestId, prompt: publicPrompt, response: safeReply.text, outcome, selectedSuggestion: selectedSuggestion || fromDaily, needsModel: assessed.status === "domain" && !usesReport, fromDaily: assessed.status === "domain" && usesReport, elapsedMs: performance.now() - started });
    session.append([
      { id: requestId, kind: "user", text: publicPrompt },
      { id: crypto.randomUUID(), kind: "answer", text: safeReply.text, reply: safeReply, interactionId, feedbackAvailable: outcome === "answered" },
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
      <div><h1 id="admin-ask-title">Ask Flowgrithm</h1><p className={styles.meta}>{dailySuggestion ? context + " · Daily Intelligence · " + dailyContextLabel(dailySuggestion) : context + " · Simulated"}</p></div>
      <button type="button" className={styles.secondary} onClick={() => { session.start(); reset(); }}>New conversation</button>
    </div>
    <AskWorkspaceLinks role={role} />
    <ReviewAiUnavailable role={role} status={access} />
    <div className={styles.layout}>
      <details className={styles.history} open>
        <summary>Conversation history</summary>
        <div className={styles.historyBody}>
          {session.threads.map(thread => <button type="button" className={styles.secondary} key={thread.id}
            aria-current={thread.id === session.thread?.id ? "true" : undefined}
            onClick={() => { session.select(thread.id); reset(); }}>{thread.title}</button>)}
          {!session.threads.length && <p className={styles.meta}>No saved conversations.</p>}
        </div>
      </details>
      <div className={styles.chat}>
        <div className={styles.chatBody}>
          <details className={styles.suggestionDetails} open={!messages.length}>
            <summary>Suggested questions</summary>
            {access.available && <AdaptiveAiSuggestions role={role} onSelect={value => send(value, true)} />}
          </details>
          <div className={styles.workspace} role="log" aria-label="Conversation" aria-live="polite">
            {messages.map(message => <article key={message.id}
              className={styles.message + (message.kind === "user" ? " " + styles.user : "")}>
              <p className={styles.meta}>{message.kind === "user" ? "You" : "Ask Flowgrithm"}</p>
              <p>{message.text}</p>
              {message.receipt && <ActionReceipt receipt={message.receipt} />}
              {message.feedbackAvailable && message.interactionId && <ReviewAnswerFeedback interactionId={message.interactionId} />}
              {message.reply?.range && <p className={styles.meta}>Period · {message.reply.range}</p>}
              {message.reply?.tables?.map(value => <div className={styles.replyTable} key={value.title}>
                <h3>{value.title}</h3>
                <ReviewTable label={value.title} headings={value.columns} rows={value.rows} />
                <div className={styles.buttons}>
                  <button type="button" className={styles.secondary} onClick={() => void copy([value.columns, ...value.rows].map(row => row.join("\t")).join("\n"))}>Copy table</button>
                  <button type="button" className={styles.secondary} onClick={() => exportAdminTable(value)}>Export CSV</button>
                </div>
              </div>)}
              {!!message.reply?.sourceLinks?.length && <div className={styles.sources} aria-label="Report records">
                {message.reply.sourceLinks.map(source => <Link href={source.href} key={source.label + source.href} className={styles.source}>{source.label}</Link>)}
              </div>}
              {!!message.reply?.sources?.length && <div className={styles.sources} aria-label="Source references">
                {message.reply.sources.map(source => message.reply?.sourceLinks?.length
                  ? <span key={source} className={styles.source}>{source}</span>
                  : <Link href={reviewHref(role, "work")} key={source} className={styles.source}>{source}</Link>)}
              </div>}
            </article>)}
          </div>
          {draft && access.available && <AdminActionForm key={messages.at(-1)?.id ?? draft.operation} draft={draft} state={state} onEdit={fields => {
            setDraft({ ...draft, fields }); setFailure(null);
          }} onConfirm={confirm} onCancel={() => { setDraft(null); setFailure(null); append("Proposal cancelled."); }} />}
          {failure && <Notice title="Action could not be confirmed" tone="negative">{failure}</Notice>}
          {issued.length > 0 && <Card title="Fictional invitation codes" action={<Badge>Shown once</Badge>}>
            <div className="stack">
              <p className={styles.meta}>Sample codes for this review. They cannot be redeemed.</p>
              {issued.map((entry, index) => <div className="actions" key={entry.id}>
                <Field label={"Fictional invitation " + (index + 1)}><input readOnly value={entry.code} /></Field>
                <button type="button" className={styles.secondary} onClick={() => void copy(entry.code)}>Copy code</button>
              </div>)}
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
          <div className={styles.buttons}><button className={styles.primary} type="submit" disabled={!access.available || !question.trim()}>Send</button></div>
        </form>
      </div>
    </div>
  </section>;
}

export function AdminReviewRecords({ role, section }: { role: AdminReviewRole; section?: "subscriptions" | "revenue" | "leads" }) {
  const state = useAdminReview();
  const metrics = ownerMetrics(state);
  const show = (area: "companies" | "subscriptions" | "revenue" | "leads") => !section || section === area;
  const actor = role === "owner" ? "Alex Bennett" : "Robin Morgan";
  const events = state.events.filter(event => event.actor === actor);
  return <div className="stack">
    {role === "company" ? <>
      <Metrics items={[
        { label: "Projects", value: state.projects.length },
        { label: "Assigned employees", value: state.memberships.filter(item => item.status === "Assigned").length },
        { label: "Unused invitations", value: state.invitations.filter(item => item.status === "Unused").length },
      ]} />
      <Card title="Projects"><ReviewTable label="Company projects" headings={["Project", "Location", "Subscription", "Renews"]}
        rows={state.projects.map(project => [project.name, project.location, project.subscription, project.renewal])} /></Card>
      <Card title="Employees"><ReviewTable label="Company employees" headings={["Employee", "Project", "Role", "Status"]}
        rows={state.memberships.map(member => [member.name, projectName(state, member.project), roleLabel(member.role), member.status])} /></Card>
      <Card title="Invitations"><ReviewTable label="Company invitations" headings={["Reference", "Scope", "Role", "Expires", "Email binding", "Status"]}
        rows={state.invitations.map(invitation => [invitation.id, projectName(state, invitation.project), roleLabel(invitation.role), invitation.expires, invitation.emailBound ? "Bound" : "Unbound", invitation.status])} /></Card>
    </> : <>
      {(show("revenue") || show("companies")) && <Metrics items={[
        { label: "Registered companies", value: metrics.registered }, { label: "Awaiting verification", value: metrics.pending },
        { label: "Active project subscriptions", value: metrics.active }, { label: "MRR", value: pounds.format(metrics.mrr) },
        { label: "ARR", value: pounds.format(metrics.mrr * 12) },
      ]} />}
      {show("companies") && <Card title="Companies"><ReviewTable label="Platform companies" headings={["Company", "Reference", "Email verification", "Registration"]}
        rows={state.companies.map(company => [company.name, company.id, company.verified ? "Verified" : "Unverified", company.status])} /></Card>}
      {show("subscriptions") && <Card title="Subscriptions"><ReviewTable label="Platform subscriptions" headings={["Reference", "Company", "Project", "State", "Monthly"]}
        rows={state.subscriptions.map(item => [item.id, item.company, item.project, item.state, pounds.format(item.monthly)])} /></Card>}
      {show("leads") && <Card title="Leads"><ReviewTable label="Platform leads" headings={["Company", "Reference", "Type", "Stage"]}
        rows={state.leads.map(lead => [lead.company, lead.id, lead.type, lead.stage])} /></Card>}
    </>}
    {events.length > 0 && <Card title="Action history"><ReviewTable label="Confirmed actions"
      headings={["Reference", "Action", "Confirmed by", "Recorded at", "Resulting record"]}
      rows={events.map(event => [event.id, event.summary, event.actor, new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
      }).format(new Date(event.at)), event.resultRef ?? "—"])} /></Card>}
    <div className="actions"><Link className="button button-primary" href={reviewHref(role, "ask")}>Ask Flowgrithm</Link></div>
  </div>;
}
