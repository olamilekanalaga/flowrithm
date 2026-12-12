"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Card, Field, Notice } from "@/components/ui";
import {
  oversightCompanies, oversightIncidents, oversightNumber, oversightProjects, oversightTimestamp,
} from "./ai-oversight-data";
import {
  closeConversationAccess, decideConversationAccess, expireInvestigationGrants, investigationPurposes,
  isInvestigationActive, openRestrictedConversation, requestConversationAccess, simulateInvestigatorReauthentication,
  useInvestigationReview, type InvestigationProof,
} from "./ai-oversight-investigations";
import { OversightTable } from "./ai-oversight-shared";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import styles from "./ai-oversight.module.css";

type Incident = (typeof oversightIncidents)[number];
type NoticeState = { text: string; error?: boolean };
const incidentFilters = { severity: "", status: "", search: "" };

function RestrictedInvestigation({ incident, now: clock }: { incident: Incident; now: number }) {
  const state = useInvestigationReview();
  const [conversationId, setConversation] = useState(incident.conversations[0] ?? "");
  const [proof, setProof] = useState<InvestigationProof>();
  const [challengeConfirmed, setChallengeConfirmed] = useState(false);
  const [opened, setOpened] = useState<{ id: string; messages: readonly { sender: string; text: string }[] }>();
  const [feedback, setFeedback] = useState<NoticeState>();
  const companyId = oversightProjects[incident.projectId].companyId;
  const scopedRequest = state.requests.toReversed().find(request => request.incidentId === incident.id && request.conversationId === conversationId);
  const now = clock;
  const available = isInvestigationActive(scopedRequest, now);
  const visibleExcerpt = available && opened && opened.id === scopedRequest?.id ? opened.messages : undefined;

  function report(result: { ok: true } | { ok: false; error: string }, text: string) {
    setFeedback(result.ok ? { text } : { text: result.error, error: true });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = requestConversationAccess({
      incidentId: incident.id, projectId: incident.projectId, companyId, conversationId,
      purpose: String(form.get("purpose") ?? ""), justification: String(form.get("justification") ?? ""),
      supportReference: String(form.get("support") ?? ""), minutes: Number(form.get("minutes")),
    });
    report(result, "Request submitted for simulated approval.");
  }

  function chooseConversation(value: string) {
    setConversation(value);
    setProof(undefined);
    setOpened(undefined);
    setFeedback(undefined);
    setChallengeConfirmed(false);
  }

  function decide(approved: boolean) {
    if (!scopedRequest) return;
    report(decideConversationAccess(scopedRequest.id, approved),
      approved ? "Approval recorded. Verify identity before opening the conversation." : "Request declined.");
  }

  function verify() {
    if (!scopedRequest) return;
    const result = simulateInvestigatorReauthentication(scopedRequest.id, challengeConfirmed);
    if (result.ok) {
      setProof(result.value);
      setChallengeConfirmed(false);
    }
    report(result, "Simulated verification completed.");
  }

  function reveal() {
    if (!scopedRequest) return;
    const result = openRestrictedConversation(scopedRequest.id, proof);
    if (result.ok) setOpened({ id: scopedRequest.id, messages: result.value });
    setProof(undefined);
    report(result, "Conversation access recorded.");
  }

  function close(expire: boolean) {
    if (!scopedRequest) return;
    report(closeConversationAccess(scopedRequest.id, expire),
      expire ? "The simulated access window expired." : "Conversation access closed.");
    setOpened(undefined);
    setProof(undefined);
    setChallengeConfirmed(false);
  }

  return <Card title="Restricted conversation investigation" subtitle="Simulated identities, approval and access. Use fictional details.">
    <div className="stack">
      {incident.conversations.length === 0 ? <Notice title="No conversation is linked to this incident" /> : <>
        <ReviewFactTable label="Investigation scope" rows={[
          { label: "Incident", value: incident.id },
          { label: "Company", value: oversightCompanies[companyId] },
          { label: "Project", value: oversightProjects[incident.projectId].name },
        ]} />
        <Field label="Conversation"><select value={conversationId} onChange={event => chooseConversation(event.currentTarget.value)}>
          {incident.conversations.map(id => <option key={id} value={id}>{id}</option>)}
        </select></Field>
        {scopedRequest && <ReviewFactTable label="Conversation access request" rows={[
          { label: "Request", value: scopedRequest.id },
          { label: "Status", value: scopedRequest.status },
          ...(scopedRequest.expiresAt ? [{ label: "Access ends", value: oversightTimestamp.format(scopedRequest.expiresAt) }] : []),
        ]} />}
        {(!scopedRequest || ["Declined", "Expired", "Closed"].includes(scopedRequest.status)) &&
          <form className={"stack " + styles.phase} onSubmit={submit}>
            <div className={styles.fields}>
              <Field label="Investigation reason"><select name="purpose" required defaultValue="">
                <option value="" disabled>Choose a reason</option>
                {investigationPurposes.map(purpose => <option key={purpose}>{purpose}</option>)}
              </select></Field>
              <Field label="Access duration"><select name="minutes" defaultValue="15">
                <option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option>
              </select></Field>
              <Field label="Support reference (optional)"><input name="support" maxLength={30} /></Field>
            </div>
            <Field label="Specific justification"><textarea name="justification" rows={2} minLength={16} maxLength={360} required /></Field>
            <div className={styles.actions}><Button type="submit">Request conversation access</Button></div>
          </form>}
        {scopedRequest?.status === "Pending" && <div className={"stack " + styles.phase}>
          <h3>Simulate independent approval</h3>
          <ReviewFactTable label="Approval request details" rows={[
            { label: "Requested by", value: scopedRequest.requestedBy },
            { label: "Reason", value: scopedRequest.purpose },
            { label: "Justification", value: scopedRequest.justification },
            { label: "Duration", value: scopedRequest.minutes + " minutes" },
          ]} />
          <div className={styles.actions}>
            <Button onClick={() => decide(true)}>Simulate approval</Button>
            <Button variant="secondary" onClick={() => decide(false)}>Decline request</Button>
          </div>
        </div>}
        {available && <div className={"stack " + styles.phase}>
          {!visibleExcerpt && <>
            <h3>Reauthentication required</h3>
            {!proof && <label className={styles.check}>
              <input type="checkbox" checked={challengeConfirmed} onChange={event => setChallengeConfirmed(event.currentTarget.checked)} />
              Confirm the simulated identity challenge
            </label>}
            <div className={styles.actions}>
              {!proof && <Button variant="secondary" onClick={verify} disabled={!challengeConfirmed}>Simulate reauthentication</Button>}
              <Button onClick={reveal} disabled={!proof}>Open restricted conversation</Button>
            </div>
          </>}
          {visibleExcerpt && <div className="stack" aria-label="Restricted conversation excerpt">
            <h3>Restricted conversation excerpt</h3>
            <p className={styles.caption}>Redacted fictional messages · Read only</p>
            <ReviewMatrix label="Redacted conversation" columns={["Sender", "Message"]}
              rows={visibleExcerpt.map(message => [message.sender, message.text])} />
          </div>}
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => close(false)}>Close access</Button>
            <Button variant="secondary" onClick={() => close(true)}>Simulate expiry</Button>
          </div>
        </div>}
      </>}
      {feedback && (feedback.error ? <Notice title={feedback.text} tone="negative" />
        : <p role="status" className={styles.caption}>{feedback.text}</p>)}
    </div>
  </Card>;
}

export function AiSecurityDiagnostics() {
  const state = useInvestigationReview();
  const [now, setNow] = useState(() => Date.now());
  const [filters, setFilters] = useState(incidentFilters);
  const [limit, setLimit] = useState(6);
  const [incidentId, setIncidentId] = useState(oversightIncidents[0].id);
  const [auditRequest, setAuditRequest] = useState("");
  const detail = useRef<HTMLDivElement>(null);
  const incident = oversightIncidents.find(item => item.id === incidentId)!;

  useEffect(() => {
    function tick() {
      const current = Date.now();
      expireInvestigationGrants(current);
      setNow(current);
    }
    const timer = window.setInterval(tick, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const match = filters.search.trim().toLowerCase();
  const visible = oversightIncidents.filter(item =>
    (!filters.severity || item.severity === filters.severity)
    && (!filters.status || item.status === filters.status)
    && (!match || [item.id, item.category, oversightProjects[item.projectId].name,
      oversightCompanies[oversightProjects[item.projectId].companyId]].some(value => value.toLowerCase().includes(match))));
  const audit = state.audit.filter(entry => !auditRequest || auditRequest === entry.requestId).toReversed();
  const requestsById = new Map(state.requests.map(request => [request.id, request]));
  const active = state.requests.filter(request => isInvestigationActive(request, now)).length;

  function changeFilters(changes: Partial<typeof filters>) {
    setFilters(previous => ({ ...previous, ...changes }));
    setLimit(6);
  }

  function selectIncident(id: string) {
    setIncidentId(id);
    detail.current?.focus();
    detail.current?.scrollIntoView({ block: "start" });
  }

  return <div className={styles.workspace}>
    <Card title="Security summary"><ReviewFactTable label="Security summary" rows={[
      { label: "Simulated incidents", value: oversightNumber.format(oversightIncidents.length) },
      { label: "Blocked attempts", value: oversightIncidents.filter(item => item.status === "Blocked").length },
      { label: "Investigating", value: oversightIncidents.filter(item => item.status === "Investigating").length },
      { label: "Active access windows", value: active },
    ]} /></Card>
    <Card title="Security events" subtitle="Structured technical details from fictional incidents.">
      <div className="stack">
        <div className={styles.fields}>
          <Field label="Search incidents"><input type="search" maxLength={80} value={filters.search}
            onChange={event => changeFilters({ search: event.currentTarget.value })} /></Field>
          <Field label="Severity"><select value={filters.severity} onChange={event => changeFilters({ severity: event.currentTarget.value })}>
            <option value="">All severities</option><option>High</option><option>Medium</option><option>Low</option>
          </select></Field>
          <Field label="Status"><select value={filters.status} onChange={event => changeFilters({ status: event.currentTarget.value })}>
            <option value="">All statuses</option><option>Investigating</option><option>Blocked</option><option>Open</option><option>Resolved</option>
          </select></Field>
        </div>
        <OversightTable name="Security incidents" columns={[
          { label: "Incident" }, { label: "Event", style: "wide" }, { label: "Severity" },
          { label: "Status" }, { label: "Project", style: "wide" }, { label: "Recorded", style: "nowrap" },
        ]} rows={visible.slice(0, limit).map(item => ({ key: item.id, cells: [
          <Button key="review" variant="ghost" aria-label={"Review " + item.id} onClick={() => selectIncident(item.id)}>{item.id}</Button>,
          item.category, item.severity, item.status, oversightProjects[item.projectId].name, oversightTimestamp.format(new Date(item.at)),
        ] }))} />
        {visible.length > limit && <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setLimit(previous => previous + 6)}>Show more incidents</Button>
        </div>}
      </div>
    </Card>
    <div ref={detail} tabIndex={-1} className={styles.anchor}>
      <Card title={incident.id + " · " + incident.category}>
        <ReviewFactTable label="Selected incident metadata" rows={[
          { label: "Status", value: incident.status },
          { label: "Company", value: oversightCompanies[oversightProjects[incident.projectId].companyId] },
          { label: "Project", value: oversightProjects[incident.projectId].name },
          { label: "Technical code", value: incident.technicalCode },
          { label: "Redacted summary", value: incident.summary },
          { label: "Linked conversations", value: incident.conversations.length },
        ]} />
      </Card>
    </div>
    <RestrictedInvestigation key={incident.id} incident={incident} now={now} />
    <Card title="Conversation access audit history" subtitle="Fictional access decisions and actions recorded in this review tab.">
      <div className="stack">
        {state.requests.length > 0 && <div className={styles.fields}>
          <Field label="Audit request"><select value={auditRequest} onChange={event => setAuditRequest(event.currentTarget.value)}>
            <option value="">All requests</option>
            {state.requests.toReversed().map(request => <option key={request.id} value={request.id}>{request.id} · {request.conversationId}</option>)}
          </select></Field>
        </div>}
        <OversightTable name="Conversation access audit history" empty="No access events yet" columns={[
          { label: "Action", style: "wide" }, { label: "Actor", style: "wide" }, { label: "Request / incident", style: "nowrap" },
          { label: "Conversation" }, { label: "Company / project", style: "wide" }, { label: "Justification", style: "wide" },
          { label: "Outcome", style: "wide" },
          { label: "Recorded", style: "nowrap" }, { label: "Access ends", style: "nowrap" },
        ]} rows={audit.map(entry => ({ key: entry.id, cells: [
          entry.action, entry.actor, entry.requestId + " / " + entry.incidentId, entry.conversationId,
          oversightCompanies[entry.companyId] + " / " + oversightProjects[entry.projectId].name,
          requestsById.get(entry.requestId)?.justification ?? "—", entry.detail,
          oversightTimestamp.format(entry.at), entry.expiresAt ? oversightTimestamp.format(entry.expiresAt) : "—",
        ] }))} />
      </div>
    </Card>
  </div>;
}
