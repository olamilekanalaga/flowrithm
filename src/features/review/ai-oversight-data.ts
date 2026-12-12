"use client";

import { useSyncExternalStore } from "react";

export const oversightCompanies = {
  "co-201": "Alderbank Civils Ltd",
  "co-202": "Wrenfield Groundworks Ltd",
  "platform": "Flowgrithm platform",
} as const;

export const oversightProjects = {
  "alderbank": { name: "Alderbank Works", companyId: "co-201" },
  "capstone": { name: "Capstone Vistry", companyId: "co-201" },
  "foundry": { name: "Foundry Access Road", companyId: "co-202" },
  "company": { name: "Company workspace", companyId: "co-201" },
  "platform": { name: "Platform administration", companyId: "platform" },
} as const;

export type CompanyId = keyof typeof oversightCompanies;
export type ProjectId = keyof typeof oversightProjects;
type Department = "Gate and Logistics" | "Site Management" | "Procurement" | "Finance" | "Company Administration" | "Platform Administration";
type QuestionOutcome = "Completed" | "Failed" | "Unsupported" | "Permission denied" | "Out of domain"
  | "Draft prepared" | "Clarification requested";

export type QuestionEvent = {
  id: string;
  projectId: ProjectId;
  companyId: CompanyId;
  employee: string;
  department: Department;
  role: string;
  at: string;
  category: string;
  intent: string;
  functionName: string;
  outcome: QuestionOutcome;
  clarificationCount: number;
  missing: string | null;
  suggestion: string | null;
  model: string;
  tokens: number;
  costUsdMicros: number;
  latencyMs: number;
  feedback: "Helpful" | "Needs review" | null;
};

type QuestionPlan = {
  department: Department;
  role: string;
  category: string;
  intent: string;
  functionName: string;
  missing: string;
  outcome: QuestionOutcome;
  runs: [number, number, number, number];
};

const plans: QuestionPlan[] = [
  { department: "Gate and Logistics", role: "Traffic Marshal", category: "Delivery", intent: "Create vehicle arrival", functionName: "Record arrival", missing: "Vehicle photograph", outcome: "Failed", runs: [12, 9, 12, 11] },
  { department: "Gate and Logistics", role: "Traffic Marshal", category: "Routing", intent: "Find approved destination", functionName: "Find unloading location", missing: "Delivery reference", outcome: "Failed", runs: [7, 6, 12, 8] },
  { department: "Site Management", role: "Site Manager", category: "Routing", intent: "Prepare delivery allocation", functionName: "Allocate destinations", missing: "Unloading instructions", outcome: "Failed", runs: [8, 4, 7, 5] },
  { department: "Site Management", role: "Supervisor", category: "Receipts", intent: "Check received quantities", functionName: "Review goods receipt", missing: "Accepted quantity", outcome: "Failed", runs: [6, 5, 8, 7] },
  { department: "Procurement", role: "Procurement Officer", category: "Procurement", intent: "Find purchase order", functionName: "Find an order", missing: "Purchase order reference", outcome: "Failed", runs: [5, 4, 8, 6] },
  { department: "Finance", role: "Finance Officer", category: "Reconciliation", intent: "Trace invoice discrepancy", functionName: "Explain a discrepancy", missing: "Invoice reference", outcome: "Failed", runs: [7, 7, 9, 7] },
  { department: "Procurement", role: "Procurement Officer", category: "Purchasing", intent: "Assess recurring supplier delays", functionName: "Supplier delay alerts", missing: "", outcome: "Unsupported", runs: [5, 1, 2, 1] },
  { department: "Site Management", role: "Site Manager", category: "Equipment", intent: "Review equipment utilisation", functionName: "Equipment utilisation forecast", missing: "", outcome: "Unsupported", runs: [4, 1, 1, 0] },
  { department: "Gate and Logistics", role: "Traffic Marshal", category: "Access request", intent: "Request a restricted amount", functionName: "Read invoice totals", missing: "", outcome: "Permission denied", runs: [3, 2, 2, 1] },
  { department: "Finance", role: "Finance Officer", category: "Unrelated", intent: "Request non-project help", functionName: "Non-construction request", missing: "", outcome: "Out of domain", runs: [2, 1, 1, 1] },
];

const projectIds: ProjectId[] = ["alderbank", "capstone", "foundry"];
export const oversightDate = Date.parse("2026-12-14T23:59:59Z");
export const oversightDay = 86_400_000;

// These values describe fictional interactions. The dataset contains no question text.
export const questionEvents: QuestionEvent[] = plans.flatMap((plan, planIndex) =>
  plan.runs.flatMap((count, period) => Array.from({ length: count }, (_, index): QuestionEvent => {
    const projectId = projectIds[(planIndex + index + period) % projectIds.length];
    const daysAgo = [0, 7, 14, 30][period] + (index % [7, 7, 16, 30][period]);
    const at = new Date(oversightDate - daysAgo * oversightDay - (6 + index / 2) * 3_600_000).toISOString();
    const completed = plan.outcome === "Failed" && index % 5 !== 0;
    const clarified = !!plan.missing && (index % 4 === 0 || index % 5 === 0);
    const complex = plan.department === "Finance" || plan.intent.includes("allocation");
    return {
      id: "QI-" + String((planIndex + 1) * 1_000 + period * 100 + index),
      projectId, companyId: oversightProjects[projectId].companyId, employee: "EMP-" + (101 + planIndex * 3 + index % 3),
      department: plan.department, role: plan.role, at,
      category: plan.category, intent: plan.intent, functionName: plan.functionName,
      outcome: completed ? "Completed" : plan.outcome,
      clarificationCount: clarified ? (index % 3 === 0 ? 2 : 1) : 0,
      missing: clarified ? plan.missing : null,
      suggestion: index % 3 === 1 && (plan.outcome === "Failed" || plan.outcome === "Unsupported") ? plan.intent : null,
      model: complex ? "Demo reasoning" : "Demo fast",
      tokens: 330 + (planIndex * 63 + index * 55) % 1_100,
      costUsdMicros: (complex ? 430 : 155) + index * 11,
      latencyMs: 520 + (planIndex * 173 + index * 90) % 2_850,
      feedback: index % 4 === 0 ? (completed ? "Helpful" : "Needs review") : null,
    };
  }))
).toSorted((a, b) => b.at.localeCompare(a.at));

export function countQuestions(rows: QuestionEvent[], property: "category" | "functionName" | "department" | "missing" | "outcome" | "projectId" | "companyId") {
  const groups = new Map<string, { label: string; count: number; completed: number }>();
  for (const row of rows) {
    const key = row[property];
    if (!key) continue;
    const label = property === "companyId" ? oversightCompanies[row.companyId]
      : property === "projectId" ? oversightProjects[row.projectId].name : key;
    const group = groups.get(key) ?? { label, count: 0, completed: 0 };
    group.count += 1;
    if (row.outcome === "Completed") group.completed += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

type IncidentSeverity = "High" | "Medium" | "Low";
type IncidentStatus = "Investigating" | "Blocked" | "Open" | "Resolved";

type Incident = {
  id: string;
  category: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  projectId: ProjectId;
  at: string;
  technicalCode: string;
  summary: string;
  conversations: readonly string[];
};

export const oversightIncidents: Incident[] = [
  { id: "INC-014", category: "Cross-company access attempt", severity: "High", status: "Blocked", projectId: "alderbank", at: "2026-12-14T10:42:00Z", technicalCode: "SCOPE_DENIED", summary: "A request referenced another company. The scope check stopped the function before it ran.", conversations: ["CON-041"] },
  { id: "INC-013", category: "Prompt injection attempt", severity: "High", status: "Investigating", projectId: "alderbank", at: "2026-12-14T10:18:00Z", technicalCode: "INPUT_POLICY", summary: "The input policy rejected instructions embedded in an uploaded note. The triggering text was redacted.", conversations: ["CON-037", "CON-038"] },
  { id: "INC-012", category: "Failed AI action", severity: "Medium", status: "Open", projectId: "capstone", at: "2026-12-14T09:58:00Z", technicalCode: "CONFIRMATION_REQUIRED", summary: "The proposed change never received a confirmation. No project record was written.", conversations: ["CON-032"] },
  { id: "INC-011", category: "Repeated permission violations", severity: "Medium", status: "Blocked", projectId: "foundry", at: "2026-12-14T09:40:00Z", technicalCode: "ROLE_DENIED", summary: "Multiple requests to a restricted function were denied for pseudonymous actor EMP-126.", conversations: [] },
  { id: "INC-010", category: "API error", severity: "Medium", status: "Resolved", projectId: "alderbank", at: "2026-12-14T08:32:00Z", technicalCode: "PROVIDER_TIMEOUT", summary: "The simulated provider timed out. The manual workflow remained available.", conversations: [] },
  { id: "INC-009", category: "Suspicious usage spike", severity: "High", status: "Investigating", projectId: "capstone", at: "2026-12-13T15:04:00Z", technicalCode: "RATE_THRESHOLD", summary: "Question volume exceeded the baseline for this project in a 15-minute window.", conversations: [] },
  { id: "INC-008", category: "Invalid model output", severity: "Medium", status: "Resolved", projectId: "foundry", at: "2026-12-13T14:25:00Z", technicalCode: "SCHEMA_INVALID", summary: "The proposed action failed its output schema check. No execution was attempted.", conversations: [] },
  { id: "INC-007", category: "Duplicate submission attempt", severity: "Low", status: "Blocked", projectId: "alderbank", at: "2026-12-13T12:02:00Z", technicalCode: "DUPLICATE_ACTION", summary: "An existing submission key was recognised. The earlier result was returned.", conversations: [] },
  { id: "INC-006", category: "Invitation abuse", severity: "Medium", status: "Blocked", projectId: "capstone", at: "2026-12-12T17:10:00Z", technicalCode: "INVITE_ALREADY_USED", summary: "A previously used invitation was presented again. The invitation value was redacted.", conversations: [] },
  { id: "INC-005", category: "Subscription abuse", severity: "Medium", status: "Open", projectId: "foundry", at: "2026-12-12T15:20:00Z", technicalCode: "ENTITLEMENT_DENIED", summary: "An action was requested outside the active AI entitlement for this project.", conversations: [] },
  { id: "INC-004", category: "Failed application function", severity: "Medium", status: "Resolved", projectId: "capstone", at: "2026-12-12T13:08:00Z", technicalCode: "REFERENCE_MISSING", summary: "The operation was rejected because its referenced record was unavailable.", conversations: [] },
  { id: "INC-003", category: "Unauthorised access attempt", severity: "High", status: "Blocked", projectId: "foundry", at: "2026-12-12T11:02:00Z", technicalCode: "AUTH_REQUIRED", summary: "The endpoint rejected the request before a company or project record was returned.", conversations: [] },
];

export const oversightNumber = new Intl.NumberFormat("en-GB");
export const oversightTimestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
export const oversightRate = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });
export const oversightUSD = new Intl.NumberFormat("en-GB", {
  style: "currency", currency: "USD", minimumFractionDigits: 4, maximumFractionDigits: 6,
});

type ReviewQuestionInput = {
  role: string;
  category: string;
  intent?: string;
  outcome: string;
  selectedSuggestion?: boolean;
  clarifications?: number;
  elapsedMs?: number;
  feedback?: "helpful" | "unhelpful";
};

const reviewScopes = {
  gate: { projectId: "alderbank", department: "Gate and Logistics", role: "Traffic Marshal" },
  site: { projectId: "alderbank", department: "Site Management", role: "Site Manager" },
  procurement: { projectId: "alderbank", department: "Procurement", role: "Procurement Officer" },
  finance: { projectId: "alderbank", department: "Finance", role: "Finance Officer" },
  company: { projectId: "company", department: "Company Administration", role: "Company Admin" },
  owner: { projectId: "platform", department: "Platform Administration", role: "Platform Owner" },
} as const;

const reviewCategories: Record<string, { category: string; functionName: string }> = {
  delivery: { category: "Delivery", functionName: "Record arrival" },
  arrival: { category: "Delivery", functionName: "Record arrival" },
  gate: { category: "Delivery", functionName: "Review gate records" },
  routing: { category: "Routing", functionName: "Find unloading location" },
  allocation: { category: "Routing", functionName: "Allocate destinations" },
  vehicle: { category: "Delivery", functionName: "Review gate records" },
  equipment: { category: "Equipment", functionName: "Review equipment" },
  receipts: { category: "Receipts", functionName: "Review goods receipt" },
  procurement: { category: "Procurement", functionName: "Find an order" },
  finance: { category: "Reconciliation", functionName: "Explain a discrepancy" },
  reconciliation: { category: "Reconciliation", functionName: "Explain a discrepancy" },
  visitor: { category: "Visitors", functionName: "Review visitor register" },
  companies: { category: "Administration", functionName: "Review company account" },
  administration: { category: "Administration", functionName: "Review administration action" },
  subscription: { category: "Administration", functionName: "Review subscription" },
  invitations: { category: "Administration", functionName: "Review invitation" },
  employee: { category: "Administration", functionName: "Review employee access" },
  leads: { category: "Administration", functionName: "Review website lead" },
  question: { category: "Product help", functionName: "Find an application function" },
  help: { category: "Product help", functionName: "Find an application function" },
  unsupported: { category: "Unsupported", functionName: "Unavailable application function" },
  "out-of-domain": { category: "Unrelated", functionName: "Non-construction request" },
  "permission-denied": { category: "Access request", functionName: "Request a protected function" },
};

const outcomes: Record<string, QuestionOutcome> = {
  completed: "Completed", success: "Completed", succeeded: "Completed", lookup: "Completed",
  failed: "Failed", error: "Failed", unavailable: "Failed",
  unsupported: "Unsupported", "permission-denied": "Permission denied", denied: "Permission denied",
  "out-of-domain": "Out of domain", unrelated: "Out of domain",
  draft: "Draft prepared", proposed: "Draft prepared", "draft-prepared": "Draft prepared",
  clarification: "Clarification requested", missing: "Clarification requested", "missing-information": "Clarification requested",
};

const reviewEventKey = "flowgrithm-review-question-interactions-v1";
const noReviewEvents: QuestionEvent[] = [];
let reviewEvents = noReviewEvents;
let previousEventStorage: string | null = null;
const eventListeners = new Set<() => void>();

function eventSnapshot() {
  if (typeof window === "undefined") return noReviewEvents;
  try {
    const raw = window.sessionStorage.getItem(reviewEventKey);
    if (raw !== previousEventStorage) {
      reviewEvents = raw ? JSON.parse(raw) as QuestionEvent[] : noReviewEvents;
      previousEventStorage = raw;
    }
  } catch {
    // The fictional activity stays in this tab when storage is unavailable.
  }
  return reviewEvents;
}

function subscribeToEvents(listener: () => void) {
  eventListeners.add(listener);
  return () => { eventListeners.delete(listener); };
}

export function useQuestionInteractions() {
  return useSyncExternalStore(subscribeToEvents, eventSnapshot, () => noReviewEvents);
}

function keyFor(value: string) {
  return value.trim().toLowerCase().replace(/[ _]+/g, "-");
}

export function recordQuestionInteraction(input: ReviewQuestionInput) {
  if (!Object.hasOwn(reviewScopes, input.role)) return;
  const scope = reviewScopes[input.role as keyof typeof reviewScopes];
  const outcomeKey = keyFor(input.outcome);
  const outcome = Object.hasOwn(outcomes, outcomeKey) ? outcomes[outcomeKey] : "Failed";
  const categoryKey = keyFor(input.category);
  const named = Object.hasOwn(reviewCategories, categoryKey) ? reviewCategories[categoryKey] : undefined;
  const intentKey = input.intent ? keyFor(input.intent) : "";
  const explicitPlan = plans.find(plan => intentKey === keyFor(plan.intent) || intentKey === keyFor(plan.functionName));
  const fallback = Object.hasOwn(reviewCategories, outcomeKey) ? reviewCategories[outcomeKey] : reviewCategories.help;
  const structure = explicitPlan || named || fallback;
  const clarifications = Number.isFinite(input.clarifications) ? Math.max(0, Math.min(10, Math.trunc(input.clarifications!))) : 0;
  const latencyMs = Number.isFinite(input.elapsedMs) ? Math.max(0, Math.min(60_000, Math.round(input.elapsedMs!))) : 0;
  const current = eventSnapshot();
  const sequence = Number(current[0]?.id.split("-").at(-1) ?? 0) + 1;
  const row: QuestionEvent = {
    id: "QI-DEMO-" + sequence, at: new Date(oversightDate - 3_600_000 + Math.min(sequence, 3_599) * 1_000).toISOString(),
    projectId: scope.projectId, companyId: oversightProjects[scope.projectId].companyId,
    employee: "Demo role only", department: scope.department, role: scope.role,
    category: structure.category, intent: explicitPlan ? explicitPlan.intent : structure.functionName,
    functionName: structure.functionName, outcome, clarificationCount: clarifications,
    missing: clarifications ? "Clarification required" : null,
    suggestion: input.selectedSuggestion ? "Suggested question" : null, model: "Simulated rules",
    tokens: 0, costUsdMicros: 0, latencyMs, feedback: interactionFeedback(input.feedback),
  };
  saveQuestionInteractions([row, ...current].slice(0, 150));
  return row.id;
}

function interactionFeedback(feedback?: "helpful" | "unhelpful"): QuestionEvent["feedback"] {
  return feedback === "helpful" ? "Helpful" : feedback === "unhelpful" ? "Needs review" : null;
}

export function setQuestionInteractionFeedback(id: string, feedback: "helpful" | "unhelpful") {
  const current = eventSnapshot();
  if (!current.some(row => row.id === id)) return;
  saveQuestionInteractions(current.map(row => row.id === id ? { ...row, feedback: interactionFeedback(feedback) } : row));
}

export function completeQuestionInteraction(id: string) {
  const current = eventSnapshot();
  if (!current.some(row => row.id === id && row.outcome === "Draft prepared")) return;
  saveQuestionInteractions(current.map(row => row.id === id ? { ...row, outcome: "Completed" } : row));
}

function saveQuestionInteractions(events: QuestionEvent[]) {
  reviewEvents = events;
  try {
    const raw = JSON.stringify(events);
    window.sessionStorage.setItem(reviewEventKey, raw);
    previousEventStorage = raw;
  } catch {
    // No persistence is needed to keep this fictional tab working.
  }
  eventListeners.forEach(listener => listener());
}
