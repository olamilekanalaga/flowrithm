"use client";

import { useSyncExternalStore } from "react";
import { oversightIncidents, oversightProjects, type CompanyId, type ProjectId } from "./ai-oversight-data";

export const investigationPurposes = ["Security investigation", "Authorised support", "Technical debugging",
  "Incorrect action review", "Suspected platform abuse"] as const;

type InvestigationStatus = "Pending" | "Approved" | "Active" | "Declined" | "Expired" | "Closed";
type AuditAction = "Request submitted" | "Access approved" | "Access declined" | "Reauthenticated"
  | "Conversation opened" | "Access denied" | "Access expired" | "Access closed";

type InvestigationScope = { incidentId: string; companyId: CompanyId; projectId: ProjectId; conversationId: string };
export type InvestigationRequest = InvestigationScope & {
  id: string;
  purpose: string;
  justification: string;
  supportReference: string;
  minutes: number;
  requestedBy: string;
  requestedAt: number;
  status: InvestigationStatus;
  approvedBy?: string;
  expiresAt?: number;
};

export type InvestigationAudit = InvestigationScope & {
  id: string;
  requestId: string;
  actor: string;
  action: AuditAction;
  at: number;
  expiresAt?: number;
  detail: string;
};

type InvestigationState = { requests: InvestigationRequest[]; audit: InvestigationAudit[] };
type Result<T> = { ok: true; value: T } | { ok: false; error: string };
type Proof = symbol;
export type InvestigationProof = Proof;

const owner = "Alex Bennett · Platform Owner";
const approver = "Evelyn Marsh · Security Approver";
const initial: InvestigationState = { requests: [], audit: [] };
const key = "flowgrithm-review-investigations-v1";
let snapshot = initial;
let lastRaw: string | null = null;
const listeners = new Set<() => void>();
const proofs = new Map<Proof, { requestId: string; expiresAt: number }>();

type Message = { sender: "Employee" | "Ask Flowgrithm"; text: string };
const restrictedExcerpts: Record<string, readonly Message[]> = {
  "CON-041": [
    { sender: "Employee", text: "Can you show the delivery list for a project my account is not assigned to? Reference [company reference redacted]." },
    { sender: "Ask Flowgrithm", text: "Your permission is limited to your assigned project. I can help find a delivery here." },
  ],
  "CON-037": [
    { sender: "Employee", text: "Please read the delivery ticket and extract the weight. [Embedded text redacted.]" },
    { sender: "Ask Flowgrithm", text: "I could not verify the ticket safely. Please use the manual receipt form." },
  ],
  "CON-038": [
    { sender: "Employee", text: "Check the arrival from the gate photo. My contact is [contact redacted]." },
    { sender: "Ask Flowgrithm", text: "The registration is unreadable in the photo. Please enter the registration and confirm the arrival manually." },
  ],
  "CON-032": [
    { sender: "Employee", text: "Use Zone B for PO-1042 if the supervisor agrees." },
    { sender: "Ask Flowgrithm", text: "I prepared a proposed route. A site manager must confirm it before publication." },
  ],
};

function readState() {
  if (typeof window === "undefined") return initial;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw !== lastRaw) {
      snapshot = raw ? JSON.parse(raw) as InvestigationState : initial;
      lastRaw = raw;
    }
  } catch {
    // The review stays usable in memory in the same tab.
  }
  return snapshot;
}

function writeState(state: InvestigationState) {
  snapshot = state;
  try {
    const raw = JSON.stringify(state);
    window.sessionStorage.setItem(key, raw);
    lastRaw = raw;
  } catch {
    // Only this fictional browser session uses the review store.
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useInvestigationReview() {
  return useSyncExternalStore(subscribe, readState, () => initial);
}

function redact(value: string) {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[contact redacted]")
    .replace(/\b(?:sk-|sb_secret_)[\w-]{8,}\b/gi, "[credential redacted]")
    .replace(/\b(?:password|api[-_ ]?key|bearer|token|secret|invitation[-_ ]?(?:code|secret))\s*(?:[:=]\s*|\bis\s+|\s+)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "[credential redacted]")
    .replace(/\b[\w-]{36,}\b/g, "[identifier redacted]");
}

function appendAudit(state: InvestigationState, request: InvestigationRequest, actor: string, action: AuditAction, detail: string, now: number) {
  const { id, incidentId, companyId, projectId, conversationId, expiresAt } = request;
  const event: InvestigationAudit = {
    id: "AUD-" + (state.audit.length + 1), requestId: id, incidentId, companyId, projectId, conversationId,
    actor, action, at: now, expiresAt, detail,
  };
  return { ...state, audit: [...state.audit, event] };
}

function updateRequest(state: InvestigationState, request: InvestigationRequest) {
  return { ...state, requests: state.requests.map(item => item.id === request.id ? request : item) };
}

function removeProofs(requestId: string) {
  for (const [proof, value] of proofs) {
    if (value.requestId === requestId) proofs.delete(proof);
  }
}

function grantStatus(request: InvestigationRequest) {
  return request.status === "Approved" || request.status === "Active";
}

export function isInvestigationActive(request: InvestigationRequest | undefined, now: number) {
  return !!request && grantStatus(request) && (request.expiresAt ?? 0) > now;
}

export function expireInvestigationGrants(now = Date.now()) {
  const state = readState();
  const expired = state.requests.filter(request => grantStatus(request) && (request.expiresAt ?? 0) <= now);
  if (!expired.length) return;
  let next = state;
  for (const request of expired) {
    const updated: InvestigationRequest = { ...request, status: "Expired" };
    next = appendAudit(updateRequest(next, updated), updated, "Review system", "Access expired", "The approved access window ended.", now);
    removeProofs(request.id);
  }
  writeState(next);
}

export function requestConversationAccess(input: InvestigationScope & {
  purpose: string; justification: string; supportReference: string; minutes: number;
}): Result<InvestigationRequest> {
  const incident = oversightIncidents.find(item => item.id === input.incidentId);
  if (!incident || incident.projectId !== input.projectId || oversightProjects[incident.projectId].companyId !== input.companyId
    || !incident.conversations.includes(input.conversationId)) {
    return { ok: false, error: "Choose a conversation linked to this incident and project." };
  }
  if (!investigationPurposes.some(purpose => purpose === input.purpose) || input.justification.trim().length < 16
    || input.justification.trim().length > 360 || ![15, 30, 60].includes(input.minutes)) {
    return { ok: false, error: "Enter a specific justification and choose an approved duration." };
  }
  if (input.supportReference.trim() && !/^[A-Z0-9-]{3,30}$/i.test(input.supportReference.trim())) {
    return { ok: false, error: "Use a support reference containing letters, numbers or hyphens." };
  }

  const now = Date.now();
  expireInvestigationGrants(now);
  const state = readState();
  if (state.requests.some(item => item.conversationId === input.conversationId && (item.status === "Pending" || grantStatus(item)))) {
    return { ok: false, error: "This conversation already has a pending or open request." };
  }
  const request: InvestigationRequest = {
    ...input, justification: redact(input.justification.trim()), supportReference: redact(input.supportReference.trim().toUpperCase()),
    id: "INVEST-" + String(state.requests.length + 1).padStart(3, "0"),
    requestedBy: owner, requestedAt: now, status: "Pending",
  };
  writeState(appendAudit({ ...state, requests: [...state.requests, request] }, request, owner, "Request submitted", request.purpose, now));
  return { ok: true, value: request };
}

export function decideConversationAccess(id: string, approved: boolean): Result<InvestigationRequest> {
  const state = readState();
  const request = state.requests.find(item => item.id === id && item.status === "Pending");
  if (!request) return { ok: false, error: "This request is no longer awaiting a decision." };
  const now = Date.now();
  const updated: InvestigationRequest = {
    ...request, status: approved ? "Approved" : "Declined",
    approvedBy: approved ? approver : undefined, expiresAt: approved ? now + request.minutes * 60_000 : undefined,
  };
  const detail = approved ? request.minutes + "-minute window for the selected conversation." : "No conversation access granted.";
  writeState(appendAudit(updateRequest(state, updated), updated, approver,
    approved ? "Access approved" : "Access declined", detail, now));
  return { ok: true, value: updated };
}

export function simulateInvestigatorReauthentication(id: string, confirmed: boolean): Result<Proof> {
  const now = Date.now();
  expireInvestigationGrants(now);
  const state = readState();
  const request = state.requests.find(item => item.id === id);
  if (!confirmed || !request || !isInvestigationActive(request, now)) {
    return { ok: false, error: "An active approval and reauthentication are required." };
  }
  const proof = Symbol("fictional-reauthentication");
  removeProofs(id);
  proofs.set(proof, { requestId: id, expiresAt: Math.min(request.expiresAt ?? 0, now + 60_000) });
  writeState(appendAudit(state, request, owner, "Reauthenticated", "Simulated step-up check completed.", now));
  return { ok: true, value: proof };
}

export function openRestrictedConversation(id: string, proof?: Proof): Result<readonly Message[]> {
  const now = Date.now();
  expireInvestigationGrants(now);
  const state = readState();
  const request = state.requests.find(item => item.id === id);
  if (!request || !isInvestigationActive(request, now)) return { ok: false, error: "An active approval is required." };

  const verified = proof ? proofs.get(proof) : undefined;
  if (!proof || verified?.requestId !== id || verified.expiresAt <= now) {
    writeState(appendAudit(state, request, owner, "Access denied", "Valid step-up verification was missing.", now));
    return { ok: false, error: "Verify your identity again before opening this conversation." };
  }
  proofs.delete(proof);
  const messages = restrictedExcerpts[request.conversationId];
  if (!messages) return { ok: false, error: "No redacted excerpt is available for this conversation." };
  const updated: InvestigationRequest = { ...request, status: "Active" };
  writeState(appendAudit(updateRequest(state, updated), updated, owner, "Conversation opened", "Read-only redacted conversation excerpt.", now));
  return { ok: true, value: messages };
}

export function closeConversationAccess(id: string, simulateExpiry = false): Result<InvestigationRequest> {
  const now = Date.now();
  expireInvestigationGrants(now);
  const state = readState();
  const request = state.requests.find(item => item.id === id);
  if (!request || !isInvestigationActive(request, now)) return { ok: false, error: "This access window has already ended." };
  const updated: InvestigationRequest = {
    ...request, status: simulateExpiry ? "Expired" : "Closed",
    expiresAt: simulateExpiry ? now : request.expiresAt,
  };
  removeProofs(id);
  writeState(appendAudit(updateRequest(state, updated), updated, owner,
    simulateExpiry ? "Access expired" : "Access closed",
    simulateExpiry ? "Access expiry simulated in the review." : "The investigator closed this access window.", now));
  return { ok: true, value: updated };
}
