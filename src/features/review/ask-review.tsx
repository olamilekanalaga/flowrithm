"use client";

import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/components/ui";
import { assessAiPrompt } from "@/lib/saas/ai-runtime";
import { meterReviewConfirmation, meterReviewReply, ReviewAiUnavailable, ReviewAnswerFeedback, reviewAnswerOutcome, useReviewAiAccess } from "./ai-review-access";
import { AdaptiveAiSuggestions } from "./ai-suggestions";
import { AskWorkspaceLinks } from "./ask-workspace-links";
import { AskAllocationProposal } from "./ask-allocation";
import { answerAsk, askTableCsv, isVisitorQuestion, primaryProject, readAskDemo, visitorNameFromPrompt, type AskReply, type AskRole, type AskTable } from "./ask-engine";
import { AskGateDraft, getAskGateLoads } from "./ask-gate";
import { AskVisitorDraft } from "./review-visitors";
import { getReviewVisitorSummaries } from "./review-visitor-data";
import { AskWorkDraft } from "./ask-work-draft";
import { readConfirmedWork, workDraftDefinitions, workDraftRoles } from "./ask-work-data";
import { answerDailyReportQuestion, dailyContextLabel, dailyReportQuestionSelected, needsDatedAskSource, useDailyAskDraft } from "./daily-ask-context";
import { dailyEntitlementScope, type DailyAskLink } from "./daily-suggestion-registry";
import { useAskSession, type AskMessage } from "./ask-session";
import { allocationGroups, formatAllocationQuantity, getAllocationRoutes, getAllocationTotals, type AllocationReviewState, useAllocationReview } from "./bulk-allocation-data";
import { getReviewGateVisits, reviewGateClock, toAskGateVisit } from "./manual-gate-data";
import { PhotoAttachments, usePhotoAttachments } from "./photo-attachments";
import { reviewHref, reviewRoles } from "./review-navigation";
import { isGeneratedReviewReference } from "./review-reference";
import { ReviewConversationTable, ReviewFactTable, ReviewMatrix } from "./review-tables";
import { defaultAiProject } from "./ai-commercial-data";
import {
  requestReviewWalletAccess, reviewWalletCanSpend, reviewWalletPrice, settleReviewWalletRequest, useReviewWallet,
} from "./ai-wallet-review-data";
import styles from "./ask-review.module.css";

const walletNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const walletCurrency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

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
    {value.rows.length === 1 && value.columns.length > 6
      ? <ReviewFactTable label={value.title} rows={value.columns.map((label, index) => ({ label, value: value.rows[0][index] }))} />
      : <ReviewMatrix label={value.title} columns={value.columns} rows={value.rows} />}
  </section>;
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
  const wallet = useReviewWallet();
  const walletScope = reportScope ?? defaultAiProject;
  const minimumCost = reviewWalletPrice();
  const walletAllows = reviewWalletCanSpend(wallet, minimumCost);
  const canSend = access.available && walletAllows;
  const request = wallet.requests.findLast(row => row.role === role && row.scope === walletScope);
  const [estimate, setEstimate] = useState<{ original: string; selectedSuggestion: boolean; credits: number }>();
  const [shortfallCredits, setShortfallCredits] = useState<number>();
  const walletShortfall = shortfallCredits !== undefined && !reviewWalletCanSpend(wallet, shortfallCredits);
  const [question, setQuestion] = useDailyAskDraft(role, scopedContext, dailySuggestion, access.available);
  const [attach, setAttach] = useState(false);
  const actor = reviewRoles[role].actor;
  const gateContext = role === "gate" && projectName === primaryProject && (!reportScope || reportScope === "alderbank-works");
  const [visitorPrefill, setVisitorPrefill] = useState<{ messageId: string; name: string }>();
  const photos = usePhotoAttachments({ actor, maxFiles: 3, clock: gateContext ? reviewGateClock : undefined });
  const messages = session.thread?.messages ?? [];
  const latest = messages.at(-1);
  const showComposerAttachments = attach && !(role === "gate" && latest?.reply?.draft);

  function say(text: string, visit?: { reference: string; registration: string }) {
    setVisitorPrefill(undefined);
    if (latest) meterReviewConfirmation(role, latest.id, latest.interactionId, reportScope);
    const visitor = gateContext ? text.match(/\bVIS-[A-Z0-9-]+\b/)?.[0] : undefined;
    const sourceLinks = visit && gateContext ? [{ label: visit.registration, href: reviewHref("gate", "work") + "#" + visit.reference }]
      : visitor ? [{ label: "Visitor register", href: reviewHref("gate", "overview") + "#visitor-report-sources" }] : undefined;
    session.append([{ id: crypto.randomUUID(), kind: "answer", text, ...(sourceLinks ? { reply: { text, sourceLinks } } : {}) }]);
  }
  function cancelGateDraft() {
    setVisitorPrefill(undefined);
    photos.reset();
    session.append([{ id: crypto.randomUUID(), kind: "answer", text: "Draft cancelled." }]);
  }

  function ask(raw: string, selectedSuggestion = false, confirmed = false) {
    const started = performance.now();
    const original = raw.trim();
    if (!canSend || !original || original.length > 500 || photos.busy) return;
    const assessed = assessAiPrompt(original, { allowFollowUp: Boolean(latest?.reply?.draft || latest?.reply?.visitorDraft || latest?.reply?.choices?.length) });
    if (assessed.status === "empty") return;
    const text = assessed.text ?? (assessed.status === "restricted" ? "[Restricted content]" : original);
    const fromDaily = dailyReportQuestionSelected(dailySuggestion, text);
    const usesReport = Boolean(dailySuggestion && (fromDaily || needsDatedAskSource(role, dailySuggestion)));
    const visitorQuestion = assessed.status === "domain" && isVisitorQuestion(text);
    const imageCount = visitorQuestion ? 0 : photos.ready.length;
    const candidateCost = reviewWalletPrice(imageCount);
    const needsModel = assessed.status === "domain" && !usesReport;
    if (needsModel && candidateCost > minimumCost && (!confirmed || estimate?.credits !== candidateCost)) {
      setEstimate({ original, selectedSuggestion, credits: candidateCost });
      return;
    }
    if (needsModel && !reviewWalletCanSpend(wallet, candidateCost)) {
      setEstimate(undefined);
      setShortfallCredits(candidateCost);
      return;
    }
    setEstimate(undefined);
    setShortfallCredits(undefined);
    const response = assessed.status === "domain" ? dailySuggestion && usesReport
      ? answerDailyReportQuestion(role, dailySuggestion, fromDaily)
      : answerAsk(role, text, [], {
      ...readAskDemo,
      work: readConfirmedWork(role),
      loads: () => allocation ? getAskGateLoads(allocation) : [],
      visits: () => role !== "gate" || gateContext ? getReviewGateVisits().map(toAskGateVisit) : [],
      visitors: () => role === "site" || gateContext ? getReviewVisitorSummaries() : [],
      programme: () => allocation ? allocationGroups.filter(group => group.date === "2026-12-14").map(group => {
        const routes = getAllocationRoutes(allocation, group.id);
        const unallocated = getAllocationTotals(allocation, group).unallocated;
        return { order: group.reference, activity: group.material, quantity: formatAllocationQuantity(group.quantity, group.unit),
          location: routes.length ? routes.map(route => route.locationName).join(", ") : "Allocation awaiting review",
          unallocated };
      }) : readAskDemo.programme(),
    }, projectName) : { text: assessed.message ?? "I can only assist with Flowgrithm operations and authorised company information." };
    const requestId = crypto.randomUUID();
    const answerId = crypto.randomUUID();
    const safePrompt = !visitorQuestion ? text : response.visitorDraft?.mode === "visitor-arrival" ? "Register a visitor"
      : response.visitorDraft?.mode === "visitor-departure" ? "Record visitor departure" : "Ask about the visitor register";
    const visitorName = gateContext && response.visitorDraft?.mode === "visitor-arrival" ? visitorNameFromPrompt(text) : undefined;
    setVisitorPrefill(visitorName ? { messageId: answerId, name: visitorName } : undefined);
    const outcome = assessed.status === "restricted" ? "denied" : assessed.status === "out-of-domain" ? "unsupported"
      : response.choices?.length ? "clarification" : response.draft || response.visitorDraft || response.workDraft || response.action ? "drafted" : reviewAnswerOutcome(response.text);
    const billable = needsModel && (outcome === "answered" || outcome === "clarification" || outcome === "drafted");
    const charge = billable ? settleReviewWalletRequest({ role, scope: walletScope, requestId, credits: candidateCost }) : undefined;
    if (billable && !charge) { setShortfallCredits(candidateCost); return; }
    const interactionId = meterReviewReply({ role, scope: reportScope, requestId, prompt: safePrompt, response: response.text, outcome,
      selectedSuggestion: selectedSuggestion || fromDaily, images: imageCount, needsModel, fromDaily: assessed.status === "domain" && usesReport,
      elapsedMs: performance.now() - started });
    const attached = assessed.status === "domain" && !visitorQuestion && photos.ready.length ? photos.ready.map((_, index) => "Photo " + (index + 1)) : undefined;
    const next: AskMessage[] = [
      { id: requestId, kind: "user", text: safePrompt, attachments: attached },
      { id: answerId, kind: "answer", text: response.text, reply: response, interactionId, feedbackAvailable: outcome === "answered", charge: charge ?? undefined },
    ];
    session.append(next);
    setQuestion("");
    setAttach(false);
    if (!(gateContext && (response.draft && response.draft.mode !== "departure" || response.action === "chooseArrival"))) photos.reset();
  }

  function answer(reply: AskReply, message: AskMessage) {
    const isCurrent = access.available && latest?.id === message.id;
    const canExport = role === "finance" || role === "company";
    const hasReferences = reply.sources?.some(source => !isGeneratedReviewReference(source));
    return <div className={styles.answer}>
      <p>{reply.text}</p>
      {reply.range && <ReviewFactTable label="Reporting period" rows={[{ label: "Period", value: reply.range }]} />}
      {reply.tables?.map(table => <ResultTable key={table.title} value={table} downloadable={canExport} />)}
      {!!reply.sourceLinks?.length && <ReviewMatrix label="Report records" columns={["Source record"]} rows={
        reply.sourceLinks.map(source => [<Link key={source.href + ":" + source.label} href={source.href}>{source.label}</Link>])
      } />}
      {!!reply.sources?.length && <ReviewMatrix label="Source records" columns={hasReferences ? ["Record", "Reference"] : ["Record"]} rows={
        reply.sources.map(source => [
          <Link key={source} href={reviewHref(role, role === "gate" && /^(?:PO-|L-)/.test(source) ? "allocations" : "work")}>{reply.sourceLabels?.[source] ?? "Open source record"}</Link>,
          ...(hasReferences ? [isGeneratedReviewReference(source) ? "—" : source] : []),
        ])
      } />}
      {isCurrent && gateContext && reply.action && reply.action !== "bulk" && <>
        {Boolean(reply.choices?.length) && <ReviewMatrix label="Matching records" columns={["Record", "Details", "Action"]} rows={
          reply.choices!.map(choice => [choice.label, choice.detail ?? "—",
            <button type="button" className={styles.secondary} key={choice.id}
              onClick={() => ask((reply.action === "chooseArrival" ? "Record arrival " : "Record departure ") + choice.id + (reply.plate ? " " + reply.plate : ""))}>
              Select {choice.label}
            </button>])
        } />}
        {reply.action === "chooseArrival" && <button className={styles.secondary} type="button"
          onClick={() => ask("Log unexpected vehicle" + (reply.plate ? " " + reply.plate : "") + (reply.material ? " delivering " + reply.material : ""))}>Log unexpected vehicle</button>}
      </>}
      {isCurrent && gateContext && reply.draft && allocation &&
        <AskGateDraft key={message.id} draft={reply.draft} loads={getAskGateLoads(allocation)}
          photos={photos} actor={actor} onSaved={say} onCancel={cancelGateDraft} />}
      {isCurrent && gateContext && reply.visitorDraft &&
        <AskVisitorDraft key={message.id} draft={reply.visitorDraft} actor={actor}
          initialName={visitorPrefill?.messageId === message.id ? visitorPrefill.name : undefined}
          onSaved={say} onCancel={cancelGateDraft} />}
      {isCurrent && access.available && workDraftRoles(role) && reply.workDraft &&
        <AskWorkDraft key={message.id} role={role} requestId={message.id} mode={reply.workDraft} prompt={messages.at(-2)?.text ?? ""}
          onStage={(table, record) => {
            const label = record.values.material || record.values.equipment || record.values.category || workDraftDefinitions[record.mode].record;
            const text = label + " recorded in this review.";
            meterReviewConfirmation(role, message.id, message.interactionId, reportScope);
            session.append([{ id: crypto.randomUUID(), kind: "answer", text,
              reply: { text, tables: [table], sourceLinks: [{ label, href: reviewHref(role, "work") + "#" + record.id }] } }]);
          }} onCancel={() => {
            const text = "Draft cancelled. You can start another action when ready.";
            session.append([{ id: crypto.randomUUID(), kind: "answer", text }]);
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
      <h1 id="ask-review-title">Ask Flowgrithm</h1>
      <div className={styles.buttons}>
        <button className={styles.secondary} type="button" onClick={() => {
          session.start(); setQuestion(""); setEstimate(undefined); setShortfallCredits(undefined); setAttach(false); photos.reset(); setVisitorPrefill(undefined);
        }}>New conversation</button>
      </div>
    </div>
    <ReviewMatrix label="Workspace context" columns={["Role", "Scope", "Session"]} rows={[
      [reviewRoles[role].label, dailySuggestion ? (dailySuggestion.scope === "personal" ? "My Activity · " : "Daily Intelligence · ") + dailyContextLabel(dailySuggestion) : projectName, "Fictional review"],
    ]} />
    <AskWorkspaceLinks role={role} />
    <ReviewFactTable label="Company AI wallet" rows={[
      { label: "Billing mode", value: wallet.mode === "prepaid" ? "Prepaid" : "Pay-as-you-go" },
      { label: "Company credit balance", value: walletNumber.format(wallet.availableCredits) + " credits" },
      { label: "GBP equivalent", value: walletCurrency.format(wallet.availableCredits / 100) },
      { label: "My credits used", value: walletNumber.format(wallet.transactions
        .reduce((sum, row) => row.role === role && row.kind === "usage" ? sum + row.credits : sum, 0)) },
      { label: "My simulated AI charges", value: walletCurrency.format(wallet.transactions
        .reduce((sum, row) => row.role === role && row.kind === "usage" ? sum + row.minor : sum, 0) / 100) },
      ...(wallet.mode === "payg" ? [{ label: "Period spend / limit", value: walletCurrency.format(wallet.paygSpentMinor / 100)
        + " / " + walletCurrency.format(wallet.paygLimitMinor / 100) }] : []),
    ]} />
    <ReviewAiUnavailable role={role} status={access} />
    {((access.available && !walletAllows) || request?.status === "pending" || walletShortfall) && <div className="stack" aria-live="polite">
      <Notice title="Awaiting administrator approval" tone="warning">{wallet.mode === "payg"
        ? "Your approved AI spending limit has been reached. Request additional AI access from your company administrator to continue."
        : "Your company's AI allowance has been exhausted. Request additional AI access from your company administrator to continue."}</Notice>
      {request?.status === "pending" ? <span role="status">Pending approval</span>
        : <div className="actions"><button type="button" className={styles.secondary}
          onClick={() => requestReviewWalletAccess(role, walletScope)}>Request AI Access</button></div>}
      <Link href={reviewHref(role, "work")}>Continue manually</Link>
    </div>}
    {request?.status === "restored" && canSend && <Notice title="AI access restored" tone="positive" />}
    <div className={styles.layout}>
      <details className={styles.history}>
        <summary>Conversation history</summary>
        <div className={styles.historyBody}>
          <ReviewMatrix label="Saved conversations" columns={["Conversation"]} rows={session.threads.map(thread => [
            <button type="button" className={styles.secondary}
              aria-current={thread.id === session.thread?.id ? "true" : undefined} key={thread.id}
              onClick={() => { session.select(thread.id); setQuestion(""); setEstimate(undefined); setShortfallCredits(undefined); setAttach(false); photos.reset(); setVisitorPrefill(undefined); }}>{thread.title}</button>,
          ])} empty="No conversations saved." />
        </div>
      </details>
      <div className={styles.chat}>
        <div className={styles.chatBody}>
          {!messages.length && <div className={styles.empty}>
            <h2>{role === "gate" ? "Gate questions and actions" : role === "site" ? "Site questions and proposals" : "Ask about project records"}</h2>
          </div>}
          <details className={styles.suggestionDetails} open={!messages.length}>
            <summary>Suggested questions</summary>
            {canSend && <AdaptiveAiSuggestions role={role} onSelect={value => ask(value, true)} />}
          </details>
          <ReviewConversationTable rows={messages.map(message => ({
            id: message.id, speaker: message.kind === "user" ? "You" : "Ask Flowgrithm",
            body: <article className={styles.message}>
              {message.reply ? answer(message.reply, message) : <p>{message.text}</p>}
              {message.charge && <ReviewFactTable label="Response charge" rows={[
                { label: "Simulated cost", value: walletNumber.format(message.charge.credits) + " credits (" + walletCurrency.format(message.charge.chargeMinor / 100) + ")" },
                { label: "Remaining company balance", value: walletNumber.format(message.charge.remainingCredits) + " credits" },
              ]} />}
              {message.feedbackAvailable && message.interactionId && <ReviewAnswerFeedback interactionId={message.interactionId} />}
              {message.attachments?.length ? <ReviewMatrix label="Attached photos" columns={["Attachment"]}
                rows={message.attachments.map(file => [file])} /> : null}
            </article>,
          }))} />
        </div>
        {estimate && canSend && <div className="stack" aria-live="polite">
          <ReviewFactTable label="Request estimate" rows={[
            { label: "Estimated simulated cost", value: walletNumber.format(estimate.credits) + " credits (" + walletCurrency.format(estimate.credits / 100) + ")" },
          ]} />
          <div className={styles.buttons}>
            <button type="button" className={styles.primary} onClick={() => ask(estimate.original, estimate.selectedSuggestion, true)}>Confirm and send</button>
            <button type="button" className={styles.secondary} onClick={() => setEstimate(undefined)}>Cancel estimate</button>
          </div>
        </div>}
        <form className={styles.composer} onSubmit={event => { event.preventDefault(); if (!estimate) ask(question); }}>
          <label htmlFor="ask-question">Ask a question or start an action</label>
          <textarea id="ask-question" maxLength={500} value={question} onChange={event => { setQuestion(event.target.value); setEstimate(undefined); setShortfallCredits(undefined); }}
            onKeyDown={event => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); if (!estimate) ask(question); }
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
            <button type="submit" className={styles.primary} disabled={!canSend || !question.trim() || photos.busy || Boolean(estimate)}>Send</button>
          </div>
        </form>
      </div>
    </div>
  </section>;
}
