"use client";

import { useCallback, useSyncExternalStore } from "react";
import { adminSuggestions } from "./admin-review-prompts";
import { useAdminReview } from "./admin-review-data";
import { askSuggestions, readAskDemo } from "./ask-engine";
import { allocationGroups, getAllocationReviewReminders, useAllocationReview } from "./bulk-allocation-data";
import { useReviewGateVisits } from "./manual-gate-data";
import {
  rankAiSuggestions, type AiSuggestionCandidate, type AiSuggestionFacts, type AiSuggestionInteraction, type AiSuggestionRole,
} from "./ai-suggestions-ranking";
import styles from "./ai-suggestions.module.css";
import { ReviewMatrix } from "./review-tables";

export type { AiSuggestionFacts, AiSuggestionInteraction, AiSuggestionRole } from "./ai-suggestions-ranking";

const timeOfReview = "2026-12-14";
const noHistory: readonly AiSuggestionInteraction[] = [];
const cache = new Map<string, { raw: string | null; items: readonly AiSuggestionInteraction[] }>();
const listeners = new EventTarget();

const contextual: Record<AiSuggestionRole, Record<string, AiSuggestionCandidate["fact"]>> = {
  gate: {
    "When is the next MOT Type 1 load?": "typeOneLoadsToday",
    "Which vehicles are on site?": "onSiteVehicles",
    "Are any gate records incomplete?": "evidenceExceptions",
  },
  site: {
    "How many activities still need a location?": "needsLocations",
  },
  procurement: {
    "Which hire assets are being collected?": "awaitingHireCollections",
    "Which assets are off-hired and awaiting collection?": "awaitingHireCollections",
  },
  finance: {
    "Which invoice has a discrepancy?": "unresolvedDiscrepancies",
  },
  company: {
    "Show unused invitations": "unusedInvitations",
    "Which project subscriptions are expiring?": "expiringSubscriptions",
  },
  owner: {
    "Which companies are awaiting verification?": "pendingRegistrations",
    "Which subscriptions are expiring?": "expiringSubscriptions",
    "Which sales leads require follow-up?": "leadsAwaitingFollowUp",
    "Show failed subscription payments": "failedPayments",
  },
};

const additional: Partial<Record<AiSuggestionRole, readonly AiSuggestionCandidate[]>> = {
  gate: [{ id: "gate-type-one-destination", role: "gate", prompt: "Where should the next MOT Type 1 go?",
    fact: "typeOneLoadsToday", requireFact: true, shiftStart: true }],
  site: [{ id: "site-location-gap", role: "site", prompt: "Which deliveries have no location instructions?",
    fact: "needsLocations", requireFact: true }],
  finance: [{ id: "finance-reconcile-now", role: "finance", prompt: "Which invoices require reconciliation?",
    fact: "unresolvedDiscrepancies", requireFact: true }],
};

function candidatesFor(role: AiSuggestionRole) {
  const defaults = role === "company" || role === "owner" ? adminSuggestions[role] : askSuggestions[role];
  return [
    ...defaults.map((prompt): AiSuggestionCandidate => ({
      id: role + "-" + prompt.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, ""), role, prompt, fact: contextual[role][prompt],
      shiftStart: /expected at the gate today|next MOT Type 1|activities are scheduled today/.test(prompt),
    })),
    ...(additional[role] ?? []),
  ];
}

function readHistory(key: string) {
  if (typeof window === "undefined") return noHistory;
  const stored = cache.get(key);
  try {
    const raw = window.sessionStorage.getItem(key);
    if (stored?.raw === raw) return stored.items;
    if (raw) {
      const value = JSON.parse(raw) as unknown;
      if (Array.isArray(value)) {
        const items = value.slice(-120).filter((item): item is AiSuggestionInteraction => item && typeof item === "object"
          && typeof item.suggestionId === "string" && typeof item.occurredAt === "string");
        cache.set(key, { raw, items });
        return cache.get(key)?.items ?? noHistory;
      }
    }
  } catch { /* Local review remains available without browser storage. */ }
  return stored?.items ?? noHistory;
}

function writeSelection(key: string, event: AiSuggestionInteraction) {
  const items = [...readHistory(key), event].slice(-120);
  const raw = JSON.stringify(items);
  cache.set(key, { raw, items });
  try { window.sessionStorage.setItem(key, raw); } catch { /* Use tab memory. */ }
  listeners.dispatchEvent(new Event(key));
}

export function useDemoAiSuggestions(
  role: AiSuggestionRole,
  history: readonly AiSuggestionInteraction[] = noHistory,
  { facts, limit = 24, scope = "Alderbank Works", candidates, now }: {
    facts?: AiSuggestionFacts; limit?: number; scope?: string; candidates?: readonly AiSuggestionCandidate[]; now?: Date;
  } = {},
) {
  const key = "flowgrithm-review-suggestions-v1-" + role + "-" + encodeURIComponent(scope);
  const subscribe = useCallback((listener: () => void) => {
    listeners.addEventListener(key, listener);
    return () => listeners.removeEventListener(key, listener);
  }, [key]);
  const snapshot = useCallback(() => readHistory(key), [key]);
  const previous = useSyncExternalStore(subscribe, snapshot, () => noHistory);
  const suggestions = rankAiSuggestions({
    role, candidates: candidates ?? candidatesFor(role), facts, limit, now, history: [...previous, ...history],
  });
  return {
    suggestions,
    recordSelection: (suggestionId: string) => {
      if (suggestions.some(suggestion => suggestion.id === suggestionId)) {
        writeSelection(key, { suggestionId, occurredAt: new Date().toISOString() });
      }
    },
  };
}

type Props = {
  role: AiSuggestionRole;
  history?: readonly AiSuggestionInteraction[];
  onSelect: (prompt: string) => void;
  limit?: number;
};

function RankedSuggestions({ role, history, limit, onSelect, facts }: Props & { facts?: AiSuggestionFacts }) {
  const { suggestions, recordSelection } = useDemoAiSuggestions(role, history, { facts, limit });
  return <ReviewMatrix label="Suggested Flowgrithm questions" columns={["Question", "Related records"]} rows={
    suggestions.map(({ id, prompt, context }) => [
      <button className={styles.suggestion} type="button" key={id} aria-label={prompt} onClick={() => {
        recordSelection(id);
        onSelect(prompt);
      }}>{prompt}</button>,
      context ?? "—",
    ])
  } />;
}

function GateSuggestions(props: Props) {
  const visits = useReviewGateVisits();
  const groups = allocationGroups.filter(group => group.date === timeOfReview && group.unit === "loads" && group.material === "MOT Type 1");
  return <RankedSuggestions {...props} facts={{
    typeOneLoadsToday: groups.length ? groups.reduce((sum, group) => sum + group.quantity, 0) : undefined,
    onSiteVehicles: visits.filter(visit => !visit.departedAt).length,
    evidenceExceptions: visits.filter(visit => visit.exception).length,
  }} />;
}

function SiteSuggestions(props: Props) {
  const allocation = useAllocationReview();
  const reminders = getAllocationReviewReminders(allocation, timeOfReview);
  const needsLocations = new Set(reminders.filter(reminder => reminder.kind === "partial" || reminder.kind === "unallocated")
    .flatMap(reminder => reminder.groupIds)).size;
  return <RankedSuggestions {...props} facts={{ needsLocations }} />;
}

function AdministrationSuggestions(props: Props) {
  const state = useAdminReview();
  const facts = props.role === "owner" ? {
    pendingRegistrations: state.companies.filter(company => company.status === "Pending").length,
    expiringSubscriptions: state.subscriptions.filter(subscription => subscription.state === "Expiring").length,
    failedPayments: state.subscriptions.filter(subscription => subscription.state === "Payment failed").length,
    leadsAwaitingFollowUp: state.leads.filter(lead => lead.stage === "New").length,
  } : {
    unusedInvitations: state.invitations.filter(invitation => invitation.status === "Unused").length,
    expiringSubscriptions: state.projects.filter(project => project.subscription === "Expiring").length,
  };
  return <RankedSuggestions {...props} facts={facts} />;
}

export function AdaptiveAiSuggestions(props: Props) {
  if (props.role === "gate") return <GateSuggestions {...props} />;
  if (props.role === "site") return <SiteSuggestions {...props} />;
  if (props.role === "owner" || props.role === "company") return <AdministrationSuggestions {...props} />;
  if (props.role === "finance") {
    return <RankedSuggestions {...props} facts={{
      unresolvedDiscrepancies: readAskDemo.finance().filter(row => Number(row.at(-1)?.replace(/[^0-9.]/g, "")) > 0).length,
    }} />;
  }
  return <RankedSuggestions {...props} facts={{
    awaitingHireCollections: readAskDemo.hire().filter(row => row[1] === "Hire ended" && row[2] === "On site").length,
  }} />;
}
