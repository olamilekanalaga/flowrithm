"use client";

import { useSyncExternalStore } from "react";
import type { ReviewRole } from "./review-navigation";

export type DailyReviewMode = "daily-intelligence" | "my-activity";
export type DailyReportPreferences = {
  reportCadence: "daily" | "weekly" | "monthly" | "off";
  personalSummaryTime: string;
  actionReminders: boolean;
};

type Selection = { date?: string; projectId?: string };
type CachedInterpretation = { scope: string; version: string };
type ReviewState = {
  preferences: Partial<Record<ReviewRole, DailyReportPreferences>>;
  selections: Record<string, Selection>;
  interpretations: Record<string, CachedInterpretation>;
};

const defaultPreferences: DailyReportPreferences = { reportCadence: "daily", personalSummaryTime: "", actionReminders: true };
const initial: ReviewState = { preferences: {}, selections: {}, interpretations: {} };
const storageKey = "flowgrithm-review-daily-intelligence-v1";
let snapshot = initial;
let previousRaw: string | null = null;
const listeners = new Set<() => void>();

function readState() {
  if (typeof window === "undefined") return initial;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw !== previousRaw) {
      snapshot = raw ? JSON.parse(raw) as ReviewState : initial;
      previousRaw = raw;
    }
  } catch {
    // Keep the fictional review usable when browser storage is unavailable.
  }
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function saveState(state: ReviewState) {
  snapshot = state;
  try {
    const raw = JSON.stringify(state);
    window.sessionStorage.setItem(storageKey, raw);
    previousRaw = raw;
  } catch {
    // This tab can continue without a persisted preference.
  }
  listeners.forEach(listener => listener());
}

export function useDailyIntelligenceReviewState() {
  return useSyncExternalStore(subscribe, readState, () => initial);
}

export function useDailyReportPreferences(role: ReviewRole) {
  return useDailyIntelligenceReviewState().preferences[role] ?? defaultPreferences;
}

export function saveDailyReportPreferences(role: ReviewRole, preferences: DailyReportPreferences) {
  if (!["daily", "weekly", "monthly", "off"].includes(preferences.reportCadence)) return false;
  if (preferences.personalSummaryTime && !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(preferences.personalSummaryTime)) return false;
  const current = readState();
  saveState({ ...current, preferences: { ...current.preferences, [role]: preferences } });
  return true;
}

export function dailyReviewSelectionKey(role: ReviewRole, mode: DailyReviewMode) {
  return role + ":" + mode;
}

export function saveDailyReportSelection(role: ReviewRole, mode: DailyReviewMode, selection: Selection) {
  const current = readState();
  const key = dailyReviewSelectionKey(role, mode);
  saveState({ ...current, selections: { ...current.selections, [key]: { ...current.selections[key], ...selection } } });
}

export function rememberDailyInterpretation(key: string, scope: string, version: string) {
  const current = readState();
  const interpretations = Object.fromEntries(Object.entries(current.interpretations).filter(([id]) => id !== key).slice(-59));
  saveState({ ...current, interpretations: { ...interpretations, [key]: { scope, version } } });
}

export function forgetDailyInterpretations(scope: string) {
  const current = readState();
  const entries = Object.entries(current.interpretations);
  const remaining = entries.filter(([, entry]) => entry.scope !== scope);
  if (remaining.length !== entries.length) saveState({ ...current, interpretations: Object.fromEntries(remaining) });
}
