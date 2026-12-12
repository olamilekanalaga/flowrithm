"use client";

import { useSyncExternalStore } from "react";
import { reviewGateClock } from "./manual-gate-data";
import { reviewVisitorSessions } from "./daily-intelligence-supplements";

export type ReviewVisitorSummary = {
  id: string; registeredAt: string; departedAt: string | null; recordedBy: string; departedBy?: string;
};
type VisitorDetails = { fullName: string; organisation: string; purpose: string; personVisiting: string; vehicleRegistration: string };
type VisitorResult = { ok: true; visit: ReviewVisitorSummary } | { ok: false; error: string };

const storageKey = "flowgrithm-review-visitor-timing-v1";
const initial: readonly ReviewVisitorSummary[] = reviewVisitorSessions;
let loaded = false;
let visits = initial;
const people = new Map<string, VisitorDetails>();
const listeners = new Set<() => void>();

export function getReviewVisitorSummaries() {
  if (typeof window === "undefined") return initial;
  if (!loaded) {
    loaded = true;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) visits = JSON.parse(saved) as ReviewVisitorSummary[];
    } catch { /* use in-memory review records when browser storage is unavailable */ }
  }
  return visits;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReviewVisitorSummaries() {
  return useSyncExternalStore(subscribe, getReviewVisitorSummaries, () => initial);
}

// The authorised manual register can display temporary details. Summaries for
// Ask, analytics and browser persistence never include personal visitor fields.
export function getReviewVisitorDetails(id: string) {
  return people.get(id);
}

function save(next: readonly ReviewVisitorSummary[]) {
  visits = next;
  try { window.sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* tab remains usable */ }
  for (const listener of listeners) listener();
}

function nextVisitorTimestamp(existing: readonly ReviewVisitorSummary[]) {
  const latest = existing.reduce((max, visit) => {
    const recorded = Date.parse(visit.departedAt ?? visit.registeredAt);
    return Number.isFinite(recorded) ? Math.max(max, recorded) : max;
  }, 0);
  return new Date(Math.max(reviewGateClock().getTime(), latest + 1)).toISOString();
}

export function recordReviewVisitorArrival(
  input: VisitorDetails, actor: string, requestId: string,
): VisitorResult {
  const existing = getReviewVisitorSummaries();
  const cleaned = {
    fullName: input.fullName.trim(), organisation: input.organisation.trim(), purpose: input.purpose.trim(),
    personVisiting: input.personVisiting.trim(), vehicleRegistration: input.vehicleRegistration.trim().toUpperCase(),
  };
  if (!actor.trim() || !cleaned.fullName || !cleaned.purpose || cleaned.fullName.length > 120 || cleaned.purpose.length > 160
    || cleaned.organisation.length > 120 || cleaned.personVisiting.length > 120 || cleaned.vehicleRegistration.length > 16) {
    return { ok: false, error: "Enter the visitor’s name and reason for the visit." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { ok: false, error: "Open a new visit draft." };
  const id = "VIS-" + requestId.replaceAll("-", "").slice(0, 12).toUpperCase();
  const previous = existing.find(row => row.id === id);
  if (previous) return { ok: true, visit: previous };
  const visit: ReviewVisitorSummary = { id, registeredAt: nextVisitorTimestamp(existing), departedAt: null, recordedBy: actor.trim() };
  people.set(id, cleaned);
  save([visit, ...existing]);
  return { ok: true, visit };
}

export function recordReviewVisitorDeparture(id: string, actor: string): VisitorResult {
  const existing = getReviewVisitorSummaries();
  const current = existing.find(row => row.id === id);
  if (!current || !actor.trim()) return { ok: false, error: "Choose a visitor currently checked in." };
  if (current.departedAt) return { ok: false, error: "This visitor already has a recorded departure." };
  const visit = { ...current, departedAt: nextVisitorTimestamp(existing), departedBy: actor.trim() };
  save(existing.map(row => row.id === id ? visit : row));
  return { ok: true, visit };
}
