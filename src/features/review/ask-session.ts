"use client";

import { useCallback, useSyncExternalStore } from "react";
import { redactAiCredentials } from "@/lib/saas/ai-runtime";
import type { AskReply, AskRole } from "./ask-engine";

export type ConfirmedReviewAction = { id: string; operation: string; actor: string; at: string; resultRef: string; resultLabel?: string };
export type AskCharge = { credits: number; chargeMinor: number; remainingCredits: number };
export type AskMessage = { id: string; kind: "user" | "answer"; text: string; reply?: AskReply; interactionId?: string; feedbackAvailable?: boolean; attachments?: string[]; receipt?: ConfirmedReviewAction; charge?: AskCharge };
export type AskThread = { id: string; title: string; messages: AskMessage[] };
type AskSession = { active: string | null; threads: AskThread[] };
const initial: AskSession = { active: null, threads: [] };
const cache = new Map<string, { state: AskSession; raw: string | null }>();
const events = new EventTarget();

function read(key: string) {
  if (typeof window === "undefined") return initial;
  const stored = cache.get(key);
  try {
    const raw = sessionStorage.getItem(key);
    if (stored?.raw === raw) return stored.state;
    if (raw) {
      const state = JSON.parse(raw) as AskSession;
      cache.set(key, { state, raw });
      return state;
    }
  } catch {
    // A blocked browser storage setting leaves an in-memory session.
  }
  return stored?.state ?? initial;
}

function write(key: string, state: AskSession) {
  const raw = JSON.stringify(state);
  cache.set(key, { state, raw });
  try { sessionStorage.setItem(key, raw); } catch { /* current tab remains usable */ }
  events.dispatchEvent(new Event(key));
}

export function useAskSession(role: AskRole | "owner", project: string) {
  const key = "flowgrithm-ask-review-v1-" + role + "-" + encodeURIComponent(project);
  const subscribe = useCallback((listener: () => void) => {
    events.addEventListener(key, listener);
    return () => events.removeEventListener(key, listener);
  }, [key]);
  const snapshot = useCallback(() => read(key), [key]);
  const state = useSyncExternalStore(subscribe, snapshot, () => initial);
  const thread = state.threads.find(row => row.id === state.active);

  function start() {
    const next = { id: crypto.randomUUID(), title: "New conversation", messages: [] };
    write(key, { ...state, active: next.id, threads: [next, ...state.threads].slice(0, 12) });
  }
  function append(messages: AskMessage[]) {
    const current = read(key);
    const previous = current.threads.find(row => row.id === current.active);
    const title = previous?.messages.length ? previous.title : messages.find(message => message.kind === "user")?.text.slice(0, 75);
    const next = { id: previous?.id ?? crypto.randomUUID(), title: title ?? "Review conversation",
      messages: [...(previous?.messages ?? []), ...messages].slice(-60) };
    write(key, { active: next.id,
      threads: [next, ...current.threads.filter(row => row.id !== next.id)].slice(0, 12) });
  }
  function select(id: string) {
    const current = read(key);
    if (current.threads.some(row => row.id === id)) write(key, { ...current, active: id });
  }
  return { thread, threads: state.threads, start, append, select };
}

const draftCache = new Map<string, string>();
const emptyDraft = () => "";

export function useAskDraft(role: AskRole | "owner", project: string) {
  const key = "flowgrithm-ask-draft-" + role + "-" + encodeURIComponent(project);
  const subscribe = useCallback((listener: () => void) => {
    events.addEventListener(key, listener);
    return () => events.removeEventListener(key, listener);
  }, [key]);
  const snapshot = useCallback(() => {
    try { return sessionStorage.getItem(key) ?? draftCache.get(key) ?? ""; }
    catch { return draftCache.get(key) ?? ""; }
  }, [key]);
  const draft = useSyncExternalStore(subscribe, snapshot, emptyDraft);

  function storeDraft(value: string) {
    const safe = redactAiCredentials(value);
    if (safe) draftCache.set(key, safe);
    else draftCache.delete(key);
    try {
      if (safe) sessionStorage.setItem(key, safe);
      else sessionStorage.removeItem(key);
    } catch { /* The current tab can still keep its in-memory draft. */ }
    events.dispatchEvent(new Event(key));
  }
  return [draft, storeDraft] as const;
}
