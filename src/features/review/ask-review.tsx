"use client";

import Link from "next/link";
import { useState } from "react";
import { assessAiPrompt } from "@/lib/saas/ai-runtime";
import { meterReviewConfirmation, meterReviewReply, ReviewAiUnavailable, ReviewAnswerFeedback, reviewAnswerOutcome, useReviewAiAccess } from "./ai-review-access";
import { AdaptiveAiSuggestions } from "./ai-suggestions";
import { AskAllocationProposal } from "./ask-allocation";
import { answerAsk, askTableCsv, primaryProject, readAskDemo, type AskReply, type AskRole, type AskTable } from "./ask-engine";
import { AskGateDraft, getAskGateLoads } from "./ask-gate";
import { AskWorkDraft } from "./ask-work-draft";
import { answerDailyReportQuestion, dailyContextLabel, dailyReportQuestionSelected, needsDatedAskSource, useDailyAskDraft } from "./daily-ask-context";
import { dailyEntitlementScope, type DailyAskLink } from "./daily-suggestion-registry";
import { useAskSession, type AskMessage } from "./ask-session";
import { allocationGroups, formatAllocationQuantity, getAllocationRoutes, getAllocationTotals, type AllocationReviewState, useAllocationReview } from "./bulk-allocation-data";
import { getReviewGateVisits, toAskGateVisit } from "./manual-gate-data";
import { PhotoAttachments, usePhotoAttachments } from "./photo-attachments";
import { reviewHref, reviewRoles } from "./review-navigation";
import styles from "./ask-review.module.css";

function TableActions({ table }: { table: AskTable }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText([table.columns, ...table.rows].map(row => row.join("\t")).join("\n"));
      setStatus("Table copied.");
    } catch {
      setStatus("Clipboard unavailable. Use Export CSV.");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([askTableCsv(table)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowgrithm-review-" + table.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("CSV prepared.");
  }
  return <div className={styles.buttons}>
    <button type="button" className={styles.secondary} onClick={copy}>Copy table</button>
    <button type="button" className={styles.secondary} onClick={download}>Export CSV</button>
    {status && <span className={styles.meta} role="status">{status}</span>}
  </div>;
}

function ResultTable({ value, downloadable }: { value: AskTable; downloadable: boolean }) {
  return <section className={styles.replyTable}>
    <div className={styles.tableHeading}>
      <h3>{value.title}</h3>
      {downloadable && <TableActions table={value} />}
    </div>
    <div className={styles.tableScroll} role="region" aria-label={value.title + " scrollable table"} tabIndex={0}>
      <table aria-label={value.title}>
        <thead><tr>{value.columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
        <tbody>{value.rows.map((row, i) => <tr key={i}>
          {row.map((cell, index) => <td key={value.columns[index]}>{cell}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

function ReconciliationBars({ table }: { table: AskTable }) {
  if (table.title !== "Three-way reconciliation" || !table.rows[0]) return null;
  const labels = ["Ordered", "Accepted", "Invoiced"];
  const values = labels.map(label => table.rows[0][table.columns.indexOf(label)]);
  const amounts = values.map(value => Number(value.replace(/[^\d.]/g, "")));
  const max = Math.max(...amounts);
  if (!max) return null;
  return <fieldset className={styles.bars}>
    <legend>Value comparison</legend>
    {labels.map((label, index) => <div key={label} className={styles.barRow}>
      <span>{label}</span>
      <span aria-hidden="true" className={styles.barTrack}><span style={{ width: (amounts[index] / max * 100) + "%" }} /></span>
      <strong>{values[index]}</strong>
    </div>)}
  </fieldset>;
}

type AskReviewProps = { role: AskRole; projectName?: string; dailySuggestion?: DailyAskLink };

function AllocationConversation(props: AskReviewProps) {
  const allocation = useAllocationReview();
  return <AskConversation {...props} allocation={allocation} />;
}

export function AskReview(props: AskReviewProps) {
  return props.role === "finance" ? <AskConversation {...props} /> : <AllocationConversation {...props} />;
}

function AskConversation({ role, projectName = primaryProject, allocation, dailySuggestion }: AskReviewProps & { allocation?: AllocationReviewState }) {
  const reportScope = dailySuggestion ? dailyEntitlementScope(role, dailySuggestion.projectId) : undefined;
  const scopedContext = dailySuggestion && reportScope !== "alderbank-works" ? reportScope ?? projectName : projectName;
  const session = useAskSession(role, scopedContext);
  const access = useReviewAiAccess(role, reportScope);
  const [question, setQuestion] = useDailyAskDraft(role, scopedContext, dailySuggestion, access.available);
  const [attach, setAttach] = useState(false);
  const actor = reviewRoles[role].actor;
  const photos = usePhotoAttachments({ actor, maxFiles: 3 });
  const messages = session.thread?.messages ?? [];
  const latest = messages.at(-1);
  const showComposerAttachments = attach && !(role === "gate" && latest?.reply?.draft);

  function say(text: string) {
    if (latest) meterReviewConfirmation(role, latest.id, latest.interactionId, reportScope);
    session.append([{ id: crypto.randomUUID(), kind: "answer", text }]);
  }
  function ask(raw: string, selectedSuggestion = false) {
    const started = performance.now();
    const original = raw.trim();
    if (!access.available || !original || original.length > 500 || photos.busy) return;
    const assessed = assessAiPrompt(original, { allowFollowUp: Boolean(latest?.reply?.draft || latest?.reply?.choices?.length) });
    if (assessed.status === "empty") return;
    const text = assessed.text ?? (assessed.status === "restricted" ? "[Restricted content]" : original);
    const fromDaily = dailyReportQuestionSelected(dailySuggestion, text);
    const usesReport = Boolean(dailySuggestion && (fromDaily || needsDatedAskSource(role, dailySuggestion)));
    const response = assessed.status === "domain" ? dailySuggestion && usesReport
      ? answerDailyReportQuestion(role, dailySuggestion, fromDaily)
      : answerAsk(role, text, [], {
      ...readAskDemo,
      loads: () => allocation ? getAskGateLoads(allocation) : [],
      visits: () => getReviewGateVisits().map(toAskGateVisit),
      programme: () => allocation ? allocationGroups.filter(group => group.date === "2026-12-14").map(group => {
        const routes = getAllocationRoutes(allocation, group.id);
        const unallocated = getAllocationTotals(allocation, group).unallocated;
        return { order: group.reference, activity: group.material, quantity: formatAllocationQuantity(group.quantity, group.unit),
          location: routes.length ? routes.map(route => route.locationName).join(", ") : "Allocation awaiting review",
          unallocated };
      }) : readAskDemo.programme(),
    }, projectName) : { text: assessed.message ?? "I can only assist with Flowgrithm operations and authorised company information." };
    const requestId = crypto.randomUUID();
    const outcome = assessed.status === "restricted" ? "denied" : assessed.status === "out-of-domain" ? "unsupported"
      : response.choices?.length ? "clarification" : response.draft || response.workDraft || response.action ? "drafted" : reviewAnswerOutcome(response.text);
    const interactionId = meterReviewReply({ role, scope: reportScope, requestId, prompt: text, response: response.text, outcome, selectedSuggestion: selectedSuggestion || fromDaily, images: photos.ready.length,
      needsModel: assessed.status === "domain" && !usesReport, fromDaily: assessed.status === "domain" && usesReport, elapsedMs: performance.now() - started });
    const attached = assessed.status === "domain" && photos.ready.length ? photos.ready.map((_, index) => "Photo " + (index + 1)) : undefined;
    const next: AskMessage[] = [
      { id: requestId, kind: "user", text, attachments: attached },
      { id: crypto.randomUUID(), kind: "answer", text: response.text, reply: response, interactionId, feedbackAvailable: outcome === "answered" },
    ];
    session.append(next);
    setQuestion("");
    setAttach(false);
    if (!(role === "gate" && (response.draft || response.action === "chooseArrival"))) photos.reset();
  }

  function answer(reply: AskReply, message: AskMessage) {
    const isCurrent = access.available && latest?.id === message.id;
    const canExport = role === "finance" || role === "company";
    return <div className={styles.answer}>
      <p>{reply.text}</p>
      {reply.range && <p className={styles.meta}>Period · {reply.range}</p>}
      {reply.tables?.map(table => <ResultTable key={table.title} value={table} downloadable={canExport} />)}
      {canExport && reply.tables?.map(table => <ReconciliationBars key={table.title} table={table} />)}
      {!!reply.sourceLinks?.length && <div className={styles.sources} aria-label="Report records">
        {reply.sourceLinks.map(source => <Link key={source.label + source.href} className={styles.source} href={source.href}>{source.label}</Link>)}
      </div>}
      {!!reply.sources?.length && <div className={styles.sources} aria-label="Source records">
        <span className={styles.meta}>Sources</span>
        {reply.sources.map(source => <Link key={source} className={styles.source} href={reviewHref(role, role === "gate" && /^(?:PO-|L-)/.test(source) ? "allocations" : "work")}>{source}</Link>)}
      </div>}
      {isCurrent && role === "gate" && reply.action && reply.action !== "bulk" && <div className={styles.choices}>
        {reply.choices?.map(choice => <button type="button" className={styles.choice} key={choice.id}
          onClick={() => ask((reply.action === "chooseArrival" ? "Record arrival " : "Record departure ") + choice.id + (reply.plate ? " " + reply.plate : ""))}>
          <strong>{choice.label}</strong>{choice.detail && <span className={styles.meta}>{choice.detail}</span>}
        </button>)}
        {reply.action === "chooseArrival" && <button className={styles.secondary} type="button"
          onClick={() => ask("Log unexpected vehicle" + (reply.plate ? " " + reply.plate : ""))}>Log unexpected vehicle</button>}
      </div>}
      {isCurrent && role === "gate" && reply.draft && allocation &&
        <AskGateDraft key={message.id} draft={reply.draft} visits={getReviewGateVisits().map(toAskGateVisit)}
          loads={getAskGateLoads(allocation)} photos={photos} actor={actor} onSaved={say} />}
      {isCurrent && (role === "finance" || role === "procurement") && reply.workDraft &&
        <AskWorkDraft key={message.id} mode={reply.workDraft} prompt={messages.at(-2)?.text ?? ""} onStage={table => {
          const text = role === "finance" ? "Payment draft saved for review. The invoice payment status remains unconfirmed."
            : "Draft saved in this conversation for Procurement review.";
          session.append([{ id: crypto.randomUUID(), kind: "answer", text, reply: { text, tables: [table] } }]);
        }} />}
      {isCurrent && role === "site" && reply.action === "bulk" && <AskAllocationProposal key={message.id}
        prompt={messages.at(-2)?.text ?? ""} onStage={() => session.append([{
          kind: "answer", id: crypto.randomUUID(), text: "Proposal staged. Review the allocations and confirm any publication in Site Management.",
          reply: { text: "Proposal staged. Review the allocations and confirm any publication in Site Management.", sources: ["Open Site Management"] },
        }])} />}
    </div>;
  }

  return <section className={styles.workspace} aria-labelledby="ask-review-title">
    <div className={styles.heading}>
      <div><h1 id="ask-review-title">Ask Flowgrithm</h1><p className={styles.meta}>{reviewRoles[role].label} · {dailySuggestion ? (dailySuggestion.scope === "personal" ? "My Activity · " : "Daily Intelligence · ") + dailyContextLabel(dailySuggestion) : projectName}</p></div>
      <div className={styles.buttons}>
        <span className={styles.connection}>Review session</span>
        <button className={styles.secondary} type="button" onClick={() => {
          session.start(); setQuestion(""); setAttach(false); photos.reset();
        }}>New conversation</button>
      </div>
    </div>
    <ReviewAiUnavailable role={role} status={access} />
    <div className={styles.layout}>
      <details className={styles.history} open>
        <summary>Conversation history</summary>
        <div className={styles.historyBody}>
          {session.threads.length ? session.threads.map(thread => <button type="button" className={styles.secondary}
            aria-current={thread.id === session.thread?.id ? "true" : undefined} key={thread.id}
            onClick={() => { session.select(thread.id); setQuestion(""); setAttach(false); photos.reset(); }}>{thread.title}</button>)
            : <p className={styles.meta}>No conversations saved.</p>}
        </div>
      </details>
      <div className={styles.chat}>
        <div className={styles.chatBody}>
          {!messages.length && <div className={styles.empty}>
            <h2>{role === "gate" ? "Gate questions and actions" : role === "site" ? "Site questions and proposals" : "Ask about project records"}</h2>
            <p>Fictional review records · Questions and confirmed review actions stay in this session.</p>
          </div>}
          <details className={styles.suggestionDetails} open={!messages.length}>
            <summary>Suggested questions</summary>
            {access.available && <AdaptiveAiSuggestions role={role} onSelect={value => ask(value, true)} />}
          </details>
          <div className={styles.workspace} role="log" aria-label="Conversation" aria-live="polite">
            {messages.map(message => <article key={message.id}
              className={styles.message + (message.kind === "user" ? " " + styles.user : "")}>
              <p className={styles.meta}>{message.kind === "user" ? "You" : "Ask Flowgrithm"}</p>
              {message.reply ? answer(message.reply, message) : <p>{message.text}</p>}
              {message.feedbackAvailable && message.interactionId && <ReviewAnswerFeedback interactionId={message.interactionId} />}
              {message.attachments?.length ? <div className={styles.sources} aria-label="Attached photos">
                {message.attachments.map((file, index) => <span className={styles.source} key={file + index}>{file}</span>)}
              </div> : null}
            </article>)}
          </div>
        </div>
        <form className={styles.composer} onSubmit={event => { event.preventDefault(); ask(question); }}>
          <label htmlFor="ask-question">Ask a question or start an action</label>
          <textarea id="ask-question" maxLength={500} value={question} onChange={event => setQuestion(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); ask(question); }
            }} />
          {showComposerAttachments && <PhotoAttachments value={photos} label="Conversation photo attachments" />}
          <div className={styles.composerButtons}>
            <div className={styles.buttons}>
              <button type="button" className={styles.secondary} aria-expanded={showComposerAttachments}
                onClick={() => setAttach(current => !current)} disabled={Boolean(role === "gate" && latest?.reply?.draft)}>
                Attach photo
              </button>
              <button type="button" disabled className={styles.secondary} title="Voice input is planned for a future release.">Voice · Planned</button>
            </div>
            <button type="submit" className={styles.primary} disabled={!access.available || !question.trim() || photos.busy}>Send</button>
          </div>
        </form>
      </div>
    </div>
  </section>;
}
