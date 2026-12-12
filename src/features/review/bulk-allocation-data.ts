"use client";

import { useSyncExternalStore } from "react";

export type AllocationGroup = {
  id: string;
  reference: string;
  date: string;
  supplier: string;
  material: string;
  unit: "loads" | "tonnes" | "units";
  quantity: number;
};

export const allocationDates = [
  { value: "2026-12-14", label: "14 Dec 2026" },
  { value: "2026-12-15", label: "15 Dec 2026" },
] as const;

export const allocationGroups: AllocationGroup[] = [
  { id: "aggregate-a", reference: "PO-1042", date: "2026-12-14", supplier: "Example Aggregates", material: "6F5 crushed aggregate", unit: "loads", quantity: 25 },
  { id: "type-one-a", reference: "PO-1043", date: "2026-12-14", supplier: "Example Aggregates", material: "MOT Type 1", unit: "loads", quantity: 15 },
  { id: "sand-a", reference: "PO-1044", date: "2026-12-14", supplier: "Alderbank Materials", material: "Sharp sand", unit: "loads", quantity: 8 },
  { id: "dumpers-a", reference: "PO-1048", date: "2026-12-14", supplier: "Example Plant Hire", material: "Site dumpers", unit: "units", quantity: 5 },
  { id: "type-one-b", reference: "PO-1046", date: "2026-12-15", supplier: "Example Aggregates", material: "MOT Type 1", unit: "tonnes", quantity: 42.5 },
  { id: "aggregate-b", reference: "PO-1047", date: "2026-12-15", supplier: "Alderbank Materials", material: "6F5 crushed aggregate", unit: "loads", quantity: 6 },
];

export const allocationLocations = [
  { id: "north-stock", name: "Zone A · North stockpile" },
  { id: "plot-45", name: "Zone B · Plot 45" },
  { id: "yard-west", name: "Zone C · West yard" },
];

export type AllocationDraft = {
  locationId: string;
  quantity: string;
  gate: string;
  instructions: string;
};

type ApprovedRoute = {
  locationId: string;
  milliQuantity: number;
  gate: string;
  instructions: string;
};

export type AllocationDistribution = "sequential" | "flexible";

export type PublishedAllocation = {
  groupId: string;
  version: number;
  confirmedAt: string;
  confirmedBy: string;
  distribution: AllocationDistribution;
  routes: ApprovedRoute[];
};

type ProposedLine = { groupId: string; locationId: string; quantity: number };
export type AllocationProposal = { title: string; lines: ProposedLine[] };
type EvidenceType = "photo" | "exception";

type AllocationArrivalInput = {
  groupId: string;
  locationId: string;
  quantity: number;
  registration: string;
  evidence: EvidenceType;
  evidenceLabel?: string;
  exceptionReason?: string;
};

export type AllocationArrival = {
  reference: string;
  groupId: string;
  locationId: string;
  milliQuantity: number;
  registration: string;
  evidence: EvidenceType;
  evidenceLabel?: string;
  exceptionReason?: string;
  allocationVersion: number;
  gate: string;
  instructions: string;
};

export type AllocationReviewState = {
  viewDate: string;
  drafts: Record<string, AllocationDraft[]>;
  draftDistributions: Record<string, AllocationDistribution>;
  published: Record<string, PublishedAllocation>;
  history: PublishedAllocation[];
  arrivals: AllocationArrival[];
  proposal: AllocationProposal | null;
};

type MutationResult = { ok: true } | { ok: false; error: string };

const approvedSand: PublishedAllocation = {
  groupId: "sand-a",
  version: 1,
  confirmedAt: "2026-12-14T07:55:00Z",
  confirmedBy: "Morgan Hale",
  distribution: "sequential",
  routes: [{
    locationId: "yard-west",
    milliQuantity: 8_000,
    gate: "Gate 2",
    instructions: "Direct sand deliveries to the marked west yard bay.",
  }],
};
const initialState: AllocationReviewState = {
  viewDate: allocationDates[0].value,
  drafts: {},
  draftDistributions: {},
  published: { "sand-a": approvedSand },
  history: [approvedSand],
  arrivals: [],
  proposal: null,
};

const storeKey = "flowgrithm-review-allocations-v1";
let memory = initialState;
let cachedValue: string | null = null;
const listeners = new Set<() => void>();

function readState() {
  if (typeof window === "undefined") return initialState;
  try {
    const raw = window.sessionStorage.getItem(storeKey);
    if (raw !== cachedValue) {
      cachedValue = raw;
      memory = raw ? JSON.parse(raw) as AllocationReviewState : initialState;
    }
  } catch {
    // The demo remains usable in this tab when browser storage is disabled.
  }
  return memory;
}

export const getReviewAllocationSnapshot = readState;

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function writeState(state: AllocationReviewState) {
  memory = state;
  try {
    const raw = JSON.stringify(state);
    window.sessionStorage.setItem(storeKey, raw);
    cachedValue = raw;
  } catch {
    // The current review is still available in memory.
  }
  for (const listener of listeners) listener();
}

export function useAllocationReview() {
  return useSyncExternalStore(subscribe, readState, () => initialState);
}

const quantityFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });

export function formatAllocationQuantity(quantity: number, unit: AllocationGroup["unit"]) {
  const label = quantity === 1 ? { loads: "load", tonnes: "tonne", units: "unit" }[unit] : unit;
  return quantityFormat.format(quantity) + " " + label;
}

export function parseAllocationQuantity(text: string) {
  const value = text.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const milliQuantity = Number(whole) * 1_000 + Number(fraction.padEnd(3, "0"));
  return Number.isSafeInteger(milliQuantity) ? milliQuantity : null;
}

function locationName(locationId: string) {
  return allocationLocations.find(location => location.id === locationId)?.name ?? "Unassigned";
}

function sumArrivals(state: AllocationReviewState, groupId: string, locationId: string) {
  return state.arrivals.reduce((total, arrival) =>
    arrival.groupId === groupId && arrival.locationId === locationId ? total + arrival.milliQuantity : total, 0);
}

export function getAllocationRoutes(state: AllocationReviewState, groupId: string) {
  const plan = state.published[groupId];
  const routes = (plan?.routes ?? []).map((route, index) => {
    const milliArrived = sumArrivals(state, groupId, route.locationId);
    return {
      locationId: route.locationId, locationName: locationName(route.locationId),
      gate: route.gate, instructions: route.instructions, sequence: index + 1,
      quantity: route.milliQuantity / 1_000, arrived: milliArrived / 1_000,
      remaining: (route.milliQuantity - milliArrived) / 1_000,
    };
  });
  const next = routes.find(route => route.remaining > 0);
  return routes.map(route => ({
    ...route, available: route.remaining > 0 && (plan?.distribution === "flexible" || route === next),
  }));
}

export function getAllocationTotals(state: AllocationReviewState, group: AllocationGroup) {
  const routes = state.published[group.id]?.routes ?? [];
  const milliAllocated = routes.reduce((total, route) => total + route.milliQuantity, 0);
  const milliArrived = routes.reduce((total, route) => total + sumArrivals(state, group.id, route.locationId), 0);
  return {
    allocated: milliAllocated / 1_000, arrived: milliArrived / 1_000,
    unallocated: (Math.round(group.quantity * 1_000) - milliAllocated) / 1_000,
    remaining: (milliAllocated - milliArrived) / 1_000,
  };
}

export function getAllocationDraft(state: AllocationReviewState, groupId: string): AllocationDraft[] {
  return state.drafts[groupId] ?? (state.published[groupId]?.routes ?? [])
    .map(({ locationId, milliQuantity, gate, instructions }) => ({
      locationId, quantity: String(milliQuantity / 1_000), gate, instructions,
    }));
}

export function saveAllocationDate(date: string) {
  if (allocationDates.some(option => option.value === date)) {
    const state = readState();
    writeState({ ...state, viewDate: date });
  }
}

export function saveAllocationDrafts(drafts: Record<string, AllocationDraft[]>) {
  const current = readState();
  writeState({ ...current, drafts: { ...current.drafts, ...drafts } });
}

export function getDraftDistribution(state: AllocationReviewState, groupId: string): AllocationDistribution {
  return state.draftDistributions?.[groupId] ?? state.published[groupId]?.distribution ?? "sequential";
}

export function saveDraftDistribution(groupIds: string[], distribution: AllocationDistribution) {
  const state = readState();
  const draftDistributions = { ...state.draftDistributions };
  for (const groupId of groupIds) draftDistributions[groupId] = distribution;
  writeState({ ...state, draftDistributions });
}

export function stageAllocationProposal(proposal: AllocationProposal) {
  const current = readState();
  writeState({ ...current, proposal });
}

export function importAllocationProposal(): string[] {
  const state = readState();
  if (!state.proposal) return [];
  const drafts: Record<string, AllocationDraft[]> = {};
  for (const line of state.proposal.lines) {
    const group = allocationGroups.find(item => item.id === line.groupId);
    if (!group || !allocationLocations.some(location => location.id === line.locationId)) continue;
    const alreadyDrafted = drafts[group.id] ?? getAllocationDraft(state, group.id);
    const existing = alreadyDrafted.find(route => route.locationId === line.locationId);
    const proposed = {
      locationId: line.locationId,
      quantity: String(line.quantity),
      gate: existing?.gate ?? "Gate 1",
      instructions: existing?.instructions ?? "",
    };
    drafts[group.id] = existing
      ? alreadyDrafted.map(route => route.locationId === line.locationId ? proposed : route)
      : [...alreadyDrafted, proposed];
  }
  writeState({ ...state, drafts: { ...state.drafts, ...drafts }, proposal: null });
  return Object.keys(drafts);
}

export function publishAllocations(groupIds: string[], confirmed: boolean): MutationResult {
  const state = readState();
  if (!confirmed) return { ok: false, error: "Confirm the routing instructions before publishing." };
  const groups = allocationGroups.filter(group => groupIds.includes(group.id));
  if (!groups.length) return { ok: false, error: "Select at least one delivery group." };

  const publications: PublishedAllocation[] = [];
  const confirmedAt = new Date(Date.UTC(2026, 11, 14, 8, state.history.length)).toISOString();
  for (const group of groups) {
    const draft = getAllocationDraft(state, group.id);
    if (!draft.length) return { ok: false, error: group.reference + " needs an allocation." };
    const previous = state.published[group.id];
    const distribution = getDraftDistribution(state, group.id);
    const destinations = new Set<string>();
    const routes: ApprovedRoute[] = [];
    let total = 0;
    for (const row of draft) {
      const milliQuantity = parseAllocationQuantity(row.quantity);
      if (!milliQuantity || !allocationLocations.some(location => location.id === row.locationId)) {
        return { ok: false, error: group.reference + " needs a destination and positive quantity with up to three decimal places." };
      }
      if (group.unit === "loads" && milliQuantity % 1_000 !== 0) {
        return { ok: false, error: group.reference + " is scheduled in whole vehicle loads." };
      }
      if (destinations.has(row.locationId)) return { ok: false, error: group.reference + " repeats a destination." };
      if (!row.gate.trim() || !row.instructions.trim()) {
        return { ok: false, error: group.reference + " needs a gate and instructions for each destination." };
      }
      if (milliQuantity < sumArrivals(state, group.id, row.locationId)) {
        return { ok: false, error: group.reference + " cannot allocate less than has already arrived at " + locationName(row.locationId) + "." };
      }
      total += milliQuantity;
      destinations.add(row.locationId);
      routes.push({ locationId: row.locationId, milliQuantity, gate: row.gate.trim(), instructions: row.instructions.trim() });
    }
    if (total > Math.round(group.quantity * 1_000)) {
      return { ok: false, error: group.reference + " exceeds the expected quantity." };
    }
    if (previous?.routes.some(row => !destinations.has(row.locationId) && sumArrivals(state, group.id, row.locationId) > 0)) {
      return { ok: false, error: group.reference + " includes a destination that has already received a delivery." };
    }
    if (previous && (previous.distribution ?? "sequential") === distribution
      && JSON.stringify(previous.routes) === JSON.stringify(routes)) continue;
    publications.push({ groupId: group.id, version: (previous?.version ?? 0) + 1, confirmedAt, confirmedBy: "Morgan Hale", distribution, routes });
  }
  if (!publications.length) return { ok: false, error: "Change the selected routing before publishing a new version." };

  const published = { ...state.published };
  const drafts = { ...state.drafts };
  const draftDistributions = { ...state.draftDistributions };
  for (const plan of publications) {
    published[plan.groupId] = plan;
    delete drafts[plan.groupId];
    delete draftDistributions[plan.groupId];
  }
  writeState({ ...state, drafts, draftDistributions, published, history: [...state.history, ...publications] });
  return { ok: true };
}

export function recordAllocationArrival(input: AllocationArrivalInput):
  { ok: true; arrival: AllocationArrival } | { ok: false; error: string } {
  const state = readState();
  const current = state.published[input.groupId];
  const route = current?.routes.find(row => row.locationId === input.locationId);
  if (!current || !route) return { ok: false, error: "Choose a published destination for this group." };
  const quantity = parseAllocationQuantity(String(input.quantity));
  const balance = route.milliQuantity - sumArrivals(state, input.groupId, input.locationId);
  if (!quantity || quantity > balance) return { ok: false, error: "Enter a positive quantity up to the remaining allocation." };
  if (allocationGroups.find(group => group.id === input.groupId)?.unit === "loads" && quantity % 1_000 !== 0) {
    return { ok: false, error: "Record a whole number of vehicle loads." };
  }
  if (!getAllocationRoutes(state, input.groupId).find(item => item.locationId === input.locationId)?.available) {
    return { ok: false, error: "Complete the earlier destination before recording an arrival here." };
  }
  if (input.evidence === "photo" ? !input.evidenceLabel?.trim() : input.evidence !== "exception" || !input.exceptionReason?.trim()) {
    return { ok: false, error: "Confirm a photo or record a reason for the evidence exception." };
  }
  const registration = input.registration.trim().toUpperCase().replace(/\s+/g, " ");
  if (!/^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$/.test(registration)) {
    return { ok: false, error: "Enter a vehicle registration." };
  }
  const arrival: AllocationArrival = {
    reference: "AR-" + String(state.arrivals.length + 1).padStart(3, "0"),
    groupId: input.groupId, locationId: input.locationId, milliQuantity: quantity, registration,
    evidence: input.evidence, evidenceLabel: input.evidenceLabel?.trim(), exceptionReason: input.exceptionReason?.trim(),
    allocationVersion: current.version, gate: route.gate, instructions: route.instructions,
  };
  writeState({ ...state, arrivals: [...state.arrivals, arrival] });
  return { ok: true, arrival };
}

export function getAllocationReviewReminders(state: AllocationReviewState, date?: string) {
  const groups = allocationGroups.filter(group => !date || group.date === date);
  const reminders = [
    { kind: "unallocated", label: "Groups awaiting allocation", groupIds: [] as string[] },
    { kind: "partial", label: "Partially allocated groups", groupIds: [] as string[] },
    { kind: "excess", label: "Draft allocations over the expected quantity", groupIds: [] as string[] },
    { kind: "changed", label: "Changed quantities awaiting publication", groupIds: [] as string[] },
  ] as const;
  const [unallocated, partial, excess, changed] = reminders;
  for (const group of groups) {
    const { allocated, unallocated: outstanding } = getAllocationTotals(state, group);
    if (allocated === 0) unallocated.groupIds.push(group.id);
    else if (outstanding > 0) partial.groupIds.push(group.id);

    const draft = state.drafts[group.id];
    if (!draft) continue;
    const draftQuantity = draft.reduce((sum, entry) => sum + (parseAllocationQuantity(entry.quantity) ?? 0), 0);
    if (draftQuantity > Math.round(group.quantity * 1_000)) excess.groupIds.push(group.id);
    const published = state.published[group.id]?.routes;
    if (published && (published.length !== draft.length || draft.some(entry =>
      !published.some(row => row.locationId === entry.locationId && row.milliQuantity === parseAllocationQuantity(entry.quantity))))) {
      changed.groupIds.push(group.id);
    }
  }
  return reminders.filter(reminder => reminder.groupIds.length > 0)
    .map(reminder => ({ ...reminder, count: reminder.groupIds.length }));
}
