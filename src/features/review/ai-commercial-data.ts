"use client";

import { useSyncExternalStore } from "react";
import type { ReviewRole } from "./review-navigation";

export type EmployeeAiRole = Exclude<ReviewRole, "company" | "owner">;
export type AiInteractionOutcome = "answered" | "drafted" | "clarification" | "completed" | "denied" | "unavailable" | "unsupported" | "cancelled";
export type AiProviderStatus = "operational" | "rate-limited" | "outage" | "credits-depleted";
export type AiAlert = "50" | "75" | "90" | "95" | "before-grant" | "credit-expiry" | "recharge-failed" | "payment-failed" | "spike" | "model-cost" | "outage" | "rate-limit";
export type UsageRange = "day" | "week" | "month" | "custom";
export type UsageDates = { start: string; end: string };
export type AiEvent = {
  id: string; date: string; company: string; scope: string; department: string; user: string; outcome: AiInteractionOutcome;
  messages: number; providerRequests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; images: number;
  clarifications: number; completedActions: number; questionsAnswered: number; suggested: boolean; model: string;
  estimateMicros: number; reconciledMicros: number | null;
};
type Entitlement = { enabled: boolean; allowance: number | null };
type RechargeConfiguration = { thresholdMinor: number; amountMinor: number; monthlyLimitMinor: number };
type ProviderSimulation = {
  status: AiProviderStatus; extraSpendMinor: number; additionalErrors: number; additionalRateLimits: number;
  billingIncident: "none" | "recharge-failed" | "payment-failed"; statementBalanceMinor: number | null;
  alerts: AiAlert[]; recharge: RechargeConfiguration;
};
export type AiCommercialState = {
  version: 1; company: Entitlement; sharedAllowance: number; warningPercent: number;
  projects: Record<string, Entitlement>; employees: Record<EmployeeAiRole, Entitlement>;
  additionalPurchases: { id: string; date: string; units: number; chargeMinor: number | null }[];
  events: AiEvent[];
  provider: ProviderSimulation;
};

export const reviewDate = "2026-12-14";
export const reviewCompanyId = "alderbank";
export const defaultAiProject = "alderbank-works";
export const reviewChronology = { start: "2026-12-01", end: "2026-12-31" };
export const aiReviewProjects = [
  { id: defaultAiProject, name: "Alderbank Works" },
  { id: "capstone-vistry", name: "Capstone Vistry" },
  { id: "rochester", name: "Rochester" },
  { id: "kingsmere", name: "Kingsmere" },
] as const;
export const aiReviewEmployees = {
  gate: { name: "Casey Reed", department: "Gate Operations", projects: [defaultAiProject, "capstone-vistry", "rochester"] },
  site: { name: "Morgan Hale", department: "Site Management", projects: [defaultAiProject, "capstone-vistry", "kingsmere"] },
  procurement: { name: "Riley Shah", department: "Procurement", projects: [defaultAiProject, "rochester"] },
  finance: { name: "Avery Foster", department: "Finance", projects: [defaultAiProject, "capstone-vistry", "rochester"] },
} satisfies Record<EmployeeAiRole, {name: string; department: string; projects: string[]}>;
const externalCompany = "westmere";
const externalProject = "bridgefield";
const companyNames: Record<string, string> = { [reviewCompanyId]: "Alderbank Civils Ltd", [externalCompany]: "Westmere Infrastructure" };

export const aiAlertLabels: Record<AiAlert, string> = {
  "50": "50% credit consumption", "75": "75% credit consumption", "90": "90% credit consumption", "95": "95% credit consumption",
  "before-grant": "Forecast exhaustion before next grant", "credit-expiry": "Promotional credit expiration",
  "recharge-failed": "Automatic recharge failed", "payment-failed": "Payment failed", spike: "Unusual usage spike",
  "model-cost": "Unexpected model costs", outage: "Provider outage", "rate-limit": "Rate-limit activity",
};
export const aiProviderLabels: Record<AiProviderStatus, string> = {
  operational: "Operational", "rate-limited": "Rate-limited", outage: "Unavailable", "credits-depleted": "Credits depleted",
};
export const creditGrants = [
  { kind: "Promotional grant", date: "2026-12-01", amountMinor: 15000, expires: "2026-12-28" },
  { kind: "Purchased credits", date: "2026-12-05", amountMinor: 3500, expires: null },
] as const;
const totalCreditsMinor = creditGrants.reduce((sum, row) => sum + row.amountMinor, 0);
export const nextExpectedCreditGrant = "2027-01-03";

const cycleCharges = [
  { company: reviewCompanyId, date: "2026-12-01", kind: "subscription", amountMinor: 6800 },
  { company: reviewCompanyId, date: "2026-12-09", kind: "allowance", amountMinor: 1800 },
  { company: externalCompany, date: "2026-12-01", kind: "subscription", amountMinor: 4600 },
] as const;

export function demoProjectName(scope: string) {
  return aiReviewProjects.find(project => project.id === scope)?.name
    ?? (scope === "company" ? "Company workspace" : scope === "platform" ? "Platform workspace" : scope === externalProject ? "Bridgefield Viaduct" : scope);
}
export function demoCompanyName(company: string) {
  return companyNames[company] ?? (company === "platform" ? "Flowgrithm internal" : company);
}
export function offsetReviewDate(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function formatReviewDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}
export function usageDates(preset: UsageRange): UsageDates {
  if (preset === "day") return { start: reviewDate, end: reviewDate };
  if (preset === "week") return { start: offsetReviewDate(reviewDate, -6), end: reviewDate };
  return { start: reviewChronology.start, end: reviewDate };
}

const actorUsage = Object.entries(aiReviewEmployees) as [EmployeeAiRole, typeof aiReviewEmployees[EmployeeAiRole]][];
const modelNames = ["Demo routing small", "Demo reasoning standard"] as const;
function demoCostMicros(input: number, output: number, reasoning: number, images: number, model: string) {
  const standard = model === modelNames[1];
  return Math.round(input * (standard ? 3.2 : 1.1) + (output + reasoning) * (standard ? 12 : 4.4) + images * 2900);
}

function seededEvents(): AiEvent[] {
  const events: AiEvent[] = [];
  for (let day = 0; day < 14; day++) {
    const date = offsetReviewDate(reviewDate, -day);
    actorUsage.forEach(([role, employee], index) => {
      const messages = Math.max(4, (role === "gate" ? 92 : 33 - index * 4) + ((day + 1) * (index + 3)) % 27 - 9);
      const providerRequests = messages + Math.ceil(messages * 0.41);
      const inputTokens = providerRequests * (2400 + index * 160);
      const outputTokens = providerRequests * (510 + index * 40);
      const reasoningTokens = index % 2 ? providerRequests * 190 : 0;
      const images = index === 0 ? Math.floor(messages / 5) : index === 1 ? Math.floor(messages / 12) : 0;
      const model = modelNames[index % 2];
      const estimateMicros = demoCostMicros(inputTokens, outputTokens, reasoningTokens, images, model);
      events.push({
        id: "seed-" + role + "-" + day, date, company: reviewCompanyId,
        scope: day % 4 === 1 && employee.projects.includes("capstone-vistry") ? "capstone-vistry" : defaultAiProject,
        department: employee.department, user: role, messages, providerRequests, inputTokens, outputTokens, reasoningTokens, images,
        outcome: "answered", clarifications: Math.floor(messages * 0.12), completedActions: Math.floor(messages * 0.46),
        questionsAnswered: Math.floor(messages * 0.3), suggested: day % 4 === 0, model, estimateMicros,
        reconciledMicros: day > 1 ? Math.round(estimateMicros * 0.96) : null,
      });
    });
    const model = modelNames[day % 2];
    const messages = 111 + day % 9 * 6;
    const providerRequests = Math.ceil(messages * 1.5);
    const inputTokens = providerRequests * 2200;
    const outputTokens = providerRequests * 490;
    const reasoningTokens = day % 2 ? providerRequests * 170 : 0;
    const images = 24;
    const estimateMicros = demoCostMicros(inputTokens, outputTokens, reasoningTokens, images, model);
    events.push({
      id: "seed-westmere-" + day, date, company: externalCompany, scope: externalProject, department: "Gate Operations",
      user: "westmere-gate", messages, providerRequests, inputTokens, outputTokens, reasoningTokens, images, outcome: "answered",
      clarifications: 20, completedActions: Math.floor(messages * 0.63), questionsAnswered: Math.floor(messages * 0.21),
      suggested: false, model, estimateMicros, reconciledMicros: day > 1 ? Math.round(estimateMicros * 1.02) : null,
    });
  }
  return events;
}

const initialState: AiCommercialState = {
  version: 1, company: { enabled: true, allowance: null }, sharedAllowance: 6500, warningPercent: 15,
  projects: {
    [defaultAiProject]: { enabled: true, allowance: 4250 }, "capstone-vistry": { enabled: true, allowance: 2000 },
    rochester: { enabled: false, allowance: null }, kingsmere: { enabled: false, allowance: null },
  },
  employees: {
    gate: { enabled: true, allowance: null }, site: { enabled: true, allowance: null },
    procurement: { enabled: true, allowance: null }, finance: { enabled: true, allowance: null },
  },
  additionalPurchases: [{ id: "seed-purchase", date: "2026-12-09", units: 1000, chargeMinor: 1800 }],
  events: seededEvents(),
  provider: {
    status: "operational", extraSpendMinor: 0, additionalErrors: 0, additionalRateLimits: 0, billingIncident: "none",
    statementBalanceMinor: null, alerts: Object.keys(aiAlertLabels) as AiAlert[],
    recharge: { thresholdMinor: 2500, amountMinor: 5000, monthlyLimitMinor: 12000 },
  },
};
const storageKey = "flowgrithm-review-ai-commercial-v1";
const listeners = new Set<() => void>();
let snapshot = initialState;
let rawCache: string | null | undefined;
export function getAiCommercialSnapshot() {
  if (typeof window === "undefined") return initialState;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === rawCache) return snapshot;
    rawCache = raw;
    const stored = raw ? JSON.parse(raw) as AiCommercialState : initialState;
    snapshot = stored?.version === 1 && stored.projects && stored.employees && stored.company && stored.provider
      && Array.isArray(stored.events) && Array.isArray(stored.additionalPurchases)
      ? (typeof stored.warningPercent === "number" ? stored : { ...stored, warningPercent: initialState.warningPercent })
      : initialState;
  } catch {
    return snapshot;
  }
  return snapshot;
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined") window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", listener);
  };
}
export function useAiCommercial() {
  return useSyncExternalStore(subscribe, getAiCommercialSnapshot, () => initialState);
}
function changeState(update: (previous: AiCommercialState) => AiCommercialState) {
  const previous = getAiCommercialSnapshot();
  const next = update(previous);
  if (previous === next) return;
  snapshot = next;
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(storageKey, raw);
    rawCache = raw;
  } catch { /* The current tab can still use the simulated settings. */ }
  listeners.forEach(notify => notify());
}
function bounded(value: number, upper = 10_000_000) {
  return Number.isFinite(value) ? Math.max(0, Math.min(upper, Math.round(value))) : 0;
}
export function updateEntitlement(input: {
  kind: "project" | "employee" | "company"; id?: string; enabled: boolean; allowance: number | null;
}) {
  const value = { enabled: input.enabled, allowance: input.allowance === null ? null : bounded(input.allowance) };
  changeState(state => {
    if (input.kind === "company") return { ...state, company: value };
    if (input.kind === "project" && input.id && Object.hasOwn(state.projects, input.id)) {
      return { ...state, projects: { ...state.projects, [input.id]: value } };
    }
    if (input.kind === "employee" && input.id && Object.hasOwn(state.employees, input.id)) {
      return { ...state, employees: { ...state.employees, [input.id]: value } };
    }
    return state;
  });
}
export function saveSharedAllowance(value: number, warningPercent?: number) {
  changeState(state => ({ ...state, sharedAllowance: bounded(value), warningPercent: warningPercent === undefined
    ? state.warningPercent : bounded(warningPercent, 100) }));
}
export function addSimulatedAllowance(units: number) {
  if (bounded(units) < 1) return;
  changeState(state => ({
    ...state,
    additionalPurchases: [...state.additionalPurchases, { id: crypto.randomUUID(), date: reviewDate, units: bounded(units), chargeMinor: null }],
  }));
}
export function setProviderSimulation(patch: Partial<ProviderSimulation>) {
  changeState(state => ({ ...state, provider: { ...state.provider, ...patch } }));
}
export function filteredEvents(state: AiCommercialState, dates: UsageDates, criteria?: { company?: string; scope?: string; user?: string }) {
  return state.events.filter(event => event.date >= dates.start && event.date <= dates.end
    && (!criteria?.company || event.company === criteria.company)
    && (!criteria?.scope || event.scope === criteria.scope)
    && (!criteria?.user || event.user === criteria.user));
}
export function sumAiUsage(events: AiEvent[]) {
  return events.reduce((totals, event) => ({
    messages: totals.messages + event.messages,
    requests: totals.requests + event.providerRequests,
    inputTokens: totals.inputTokens + event.inputTokens,
    outputTokens: totals.outputTokens + event.outputTokens,
    reasoningTokens: totals.reasoningTokens + event.reasoningTokens,
    images: totals.images + event.images,
    clarifications: totals.clarifications + event.clarifications,
    actions: totals.actions + event.completedActions,
    questions: totals.questions + event.questionsAnswered,
    suggested: totals.suggested + Number(event.suggested),
    estimated: totals.estimated + event.estimateMicros,
    reconciled: totals.reconciled + (event.reconciledMicros ?? 0),
    reconciledRequests: totals.reconciledRequests + (event.reconciledMicros === null ? 0 : event.providerRequests),
  }), { messages: 0, requests: 0, inputTokens: 0, outputTokens: 0, reasoningTokens: 0, images: 0, clarifications: 0,
    actions: 0, questions: 0, suggested: 0, estimated: 0, reconciled: 0, reconciledRequests: 0 });
}

export function companyAllowance(state: AiCommercialState) {
  return state.sharedAllowance + state.additionalPurchases.reduce((sum, purchase) => sum + purchase.units, 0);
}
function monthlyEconomicCost(state: AiCommercialState) {
  const month = sumAiUsage(filteredEvents(state, usageDates("month")));
  return Math.round(month.estimated / 10_000) + state.provider.extraSpendMinor;
}
type AiAvailabilityReason = "available" | "project-disabled" | "employee-disabled" | "company-disabled" | "allowance-exhausted" | "provider-unavailable" | "scope-denied";
export function aiAvailability(state: AiCommercialState, role: ReviewRole, explicitScope?: string) {
  const scope = explicitScope ?? (role === "owner" ? "platform" : role === "company" ? "company" : defaultAiProject);
  const result = (reason: AiAvailabilityReason, remaining: number | null = null, warning = false) => ({ available: reason === "available", reason, remaining, warning });
  const providerAvailable = state.provider.status === "operational" && monthlyEconomicCost(state) < totalCreditsMinor;
  if (role === "owner") {
    if (scope !== "platform") return result("scope-denied");
    return result(providerAvailable ? "available" : "provider-unavailable");
  }
  if (role === "company" && scope === "company" && !state.company.enabled) return result("company-disabled");
  if (scope !== "company" && !Object.hasOwn(state.projects, scope)) return result("scope-denied");
  if (role !== "company" && (scope === "company" || !aiReviewEmployees[role].projects.includes(scope))) return result("scope-denied");
  if (role !== "company" && !state.employees[role].enabled) return result("employee-disabled");
  const scopedEntitlement = scope === "company" ? state.company : state.projects[scope];
  if (!scopedEntitlement.enabled) return result("project-disabled");
  const all = filteredEvents(state, reviewChronology, { company: reviewCompanyId });
  const caps = [{ limit: companyAllowance(state), used: sumAiUsage(all).messages }];
  if (scopedEntitlement.allowance !== null) {
    caps.push({ limit: scopedEntitlement.allowance, used: sumAiUsage(all.filter(event => event.scope === scope)).messages });
  }
  const employeeAllowance = role !== "company" ? state.employees[role].allowance : null;
  if (employeeAllowance !== null) caps.push({ limit: employeeAllowance, used: sumAiUsage(all.filter(event => event.user === role)).messages });
  const applicable = Math.max(0, Math.min(...caps.map(({ limit, used }) => limit - used)));
  const warning = applicable > 0 && caps.some(({ limit, used }) => (limit - used) * 100 <= limit * state.warningPercent);
  if (!providerAvailable) return result("provider-unavailable", applicable, warning);
  return result(applicable > 0 ? "available" : "allowance-exhausted", applicable, warning);
}

type Interaction = {
  role: ReviewRole; scope?: string; outcome: AiInteractionOutcome; requestId?: string; selectedSuggestion?: string | boolean;
  providerRequests?: number; inputTokens?: number; outputTokens?: number; reasoningTokens?: number; imageCount?: number;
  clarifications?: number; completedActions?: number; questionsAnswered?: number; userMessages?: number;
};
export function recordReviewInteraction(input: Interaction) {
  const { role, outcome } = input;
  const scope = input.scope ?? (role === "owner" ? "platform" : role === "company" ? "company" : defaultAiProject);
  changeState(state => {
    const id = input.requestId ? "interaction-" + role + "-" + input.requestId : "interaction-" + crypto.randomUUID();
    if (state.events.some(event => event.id === id)) return state;
    const status = aiAvailability(state, role, scope);
    if (status.reason === "scope-denied") return state;
    const blocked = outcome === "unavailable" || (!status.available && outcome !== "completed");
    const activity = outcome === "answered" || outcome === "drafted" || outcome === "clarification" || outcome === "unsupported" || outcome === "denied";
    const providerRequests = blocked ? 0 : bounded(input.providerRequests ?? (activity ? outcome === "drafted" ? 2 : 1 : 0));
    const inputTokens = providerRequests ? bounded(input.inputTokens ?? providerRequests * 730) : 0;
    const outputTokens = providerRequests ? bounded(input.outputTokens ?? providerRequests * 275) : 0;
    const reasoningTokens = providerRequests ? bounded(input.reasoningTokens ?? 0) : 0;
    const images = providerRequests ? bounded(input.imageCount ?? 0) : 0;
    const model = reasoningTokens > 0 ? modelNames[1] : modelNames[0];
    return { ...state, events: [...state.events, {
      id, date: reviewDate, company: role === "owner" ? "platform" : reviewCompanyId, user: role, scope,
      department: role === "owner" ? "Platform Administration" : role === "company" ? "Company Administration" : aiReviewEmployees[role].department,
      outcome: blocked ? "unavailable" : outcome, messages: blocked ? 0 : bounded(input.userMessages ?? (outcome === "completed" || outcome === "cancelled" ? 0 : 1)),
      providerRequests, inputTokens, outputTokens, reasoningTokens, images, clarifications: bounded(input.clarifications ?? Number(outcome === "clarification")),
      completedActions: blocked ? 0 : bounded(input.completedActions ?? Number(outcome === "completed")),
      questionsAnswered: blocked ? 0 : bounded(input.questionsAnswered ?? Number(outcome === "answered")),
      suggested: Boolean(input.selectedSuggestion), model, estimateMicros: demoCostMicros(inputTokens, outputTokens, reasoningTokens, images, model),
      reconciledMicros: null,
    }] };
  });
}

export function aiRevenue(dates: UsageDates, company?: string) {
  const rows = cycleCharges.filter(row => row.date >= dates.start && row.date <= dates.end && (!company || row.company === company));
  return {
    subscriptionMinor: rows.filter(row => row.kind === "subscription").reduce((sum, row) => sum + row.amountMinor, 0),
    allowanceMinor: rows.filter(row => row.kind === "allowance").reduce((sum, row) => sum + row.amountMinor, 0),
  };
}

function forecastExhaustion(usageMinor: number, dailyMinor: number) {
  if (dailyMinor <= 0) return null;
  let date = reviewDate;
  let credits = creditGrants.map(row => ({ remaining: Number(row.amountMinor), expires: row.expires }));
  function consume(quantity: number) {
    credits = credits.map(credit => {
      const used = Math.min(quantity, credit.remaining);
      quantity -= used;
      return { ...credit, remaining: credit.remaining - used };
    });
  }
  consume(usageMinor);
  const currentBalance = () => credits.reduce((sum, row) => sum + row.remaining, 0);
  for (const expiry of [...new Set(creditGrants.flatMap(credit => credit.expires ? [credit.expires] : []))].sort()) {
    const days = Math.max(0, (Date.parse(expiry) - Date.parse(date)) / 86_400_000);
    if (currentBalance() <= dailyMinor * days) return offsetReviewDate(date, Math.ceil(currentBalance() / dailyMinor));
    consume(dailyMinor * days);
    credits = credits.filter(credit => credit.expires !== expiry);
    date = expiry;
  }
  return offsetReviewDate(date, Math.ceil(currentBalance() / dailyMinor));
}

export function infrastructureSummary(state: AiCommercialState) {
  const week = sumAiUsage(filteredEvents(state, usageDates("week")));
  const day = sumAiUsage(filteredEvents(state, usageDates("day")));
  // Ledger records economic API consumption independently of promotional offsets.
  const monthlyMinor = monthlyEconomicCost(state);
  const todayMinor = Math.round(day.estimated / 10_000) + state.provider.extraSpendMinor;
  const averageDailyMinor = Math.round((week.estimated / 10_000 + state.provider.extraSpendMinor) / 7);
  const estimatedMinor = Math.max(0, totalCreditsMinor - monthlyMinor);
  const percent = Math.floor(Math.min(1, monthlyMinor / totalCreditsMinor) * 100);
  const exhaustion = forecastExhaustion(monthlyMinor, averageDailyMinor);
  const promoExpiry = creditGrants[0].expires;
  const alertConditions: Record<AiAlert, boolean> = {
    "50": percent >= 50, "75": percent >= 75, "90": percent >= 90, "95": percent >= 95,
    "before-grant": exhaustion !== null && exhaustion < nextExpectedCreditGrant,
    "credit-expiry": promoExpiry <= offsetReviewDate(reviewDate, 14),
    "recharge-failed": state.provider.billingIncident === "recharge-failed",
    "payment-failed": state.provider.billingIncident === "payment-failed",
    spike: todayMinor > averageDailyMinor * 2.5 && averageDailyMinor > 0,
    "model-cost": state.provider.extraSpendMinor > 2000,
    outage: state.provider.status === "outage",
    "rate-limit": state.provider.status === "rate-limited" || state.provider.additionalRateLimits > 0,
  };
  return {
    estimatedMinor, percent, monthlyMinor, todayMinor, averageDailyMinor, exhaustion, totalCreditsMinor,
    errors: state.provider.additionalErrors + Number(state.provider.status === "outage"),
    rateLimits: state.provider.additionalRateLimits + Number(state.provider.status === "rate-limited"),
    notifications: state.provider.alerts.filter(alert => alertConditions[alert]),
  };
}
