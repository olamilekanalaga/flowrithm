"use client";

import { useSyncExternalStore } from "react";
import type { ReviewRole } from "./review-navigation";

type WalletRole = Exclude<ReviewRole, "owner">;
type Entry = {
  id: string;
  at: string;
  kind: "package" | "usage" | "simulation";
  credits: number;
  minor: number;
  role?: WalletRole;
  scope?: string;
};
type AccessRequest = { id: string; role: WalletRole; scope: string; at: string; status: "pending" | "restored" };
type Wallet = {
  version: 1;
  mode: "prepaid" | "payg";
  paygLimitMinor: number;
  paygSpentMinor: number;
  availableCredits: number;
  purchasedCredits: number;
  consumedCredits: number;
  transactions: Entry[];
  requests: AccessRequest[];
};

export type ReviewWalletReceipt = { credits: number; chargeMinor: number; remainingCredits: number };

const initial: Wallet = {
  version: 1, mode: "prepaid", paygLimitMinor: 0, paygSpentMinor: 0,
  availableCredits: 2500, purchasedCredits: 2500, consumedCredits: 0,
  transactions: [{ id: "sample-package", at: "2026-12-14T08:00:00Z", kind: "package", credits: 2500, minor: 2500 }],
  requests: [],
};

const key = "flowgrithm-billing-review-wallet-v1";
const listeners = new Set<() => void>();
let state = initial;
let previous: string | null | undefined;

function snapshot() {
  if (typeof window === "undefined") return initial;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== previous) {
      previous = raw;
      const saved = raw ? JSON.parse(raw) as Wallet : null;
      state = saved?.version === 1 && Array.isArray(saved.transactions) && Array.isArray(saved.requests) ? saved : initial;
    }
  } catch { /* Simulation can use the current tab's state. */ }
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

function publish(wallet: Wallet) {
  state = wallet;
  try {
    const raw = JSON.stringify(wallet);
    window.localStorage.setItem(key, raw);
    previous = raw;
  } catch { /* Simulation can use the current tab's state. */ }
  listeners.forEach(listener => listener());
}

export function useReviewWallet() {
  return useSyncExternalStore(subscribe, snapshot, () => initial);
}

export function reviewWalletPrice(images = 0) {
  return 2 + 18 * Math.max(0, Math.min(Math.trunc(images), 3));
}

export function reviewWalletCanSpend(wallet: Wallet, credits: number) {
  return Number.isSafeInteger(credits) && credits > 0 && (wallet.mode === "prepaid"
    ? wallet.availableCredits >= credits : wallet.paygLimitMinor - wallet.paygSpentMinor >= credits);
}

export function settleReviewWalletRequest({ role, scope, requestId, credits }: {
  role: WalletRole; scope: string; requestId: string; credits: number;
}): ReviewWalletReceipt | null {
  const current = snapshot();
  if (current.transactions.some(entry => entry.id === requestId) || !reviewWalletCanSpend(current, credits)) return null;
  const remainingCredits = current.mode === "prepaid" ? current.availableCredits - credits : current.availableCredits;
  publish({
    ...current, availableCredits: remainingCredits, consumedCredits: current.consumedCredits + credits,
    paygSpentMinor: current.paygSpentMinor + (current.mode === "payg" ? credits : 0),
    transactions: [...current.transactions, { id: requestId, at: new Date().toISOString(), kind: "usage", credits, minor: credits, role, scope }],
  });
  return { credits, chargeMinor: credits, remainingCredits };
}

export function requestReviewWalletAccess(role: WalletRole, scope: string) {
  const current = snapshot();
  if (current.requests.some(item => item.role === role && item.scope === scope && item.status === "pending")) return;
  publish({ ...current, requests: [...current.requests, { id: crypto.randomUUID(), role, scope, at: new Date().toISOString(), status: "pending" }] });
}

export function topUpReviewWallet() {
  const current = snapshot();
  publish({
    ...current, mode: "prepaid", purchasedCredits: current.purchasedCredits + 2500,
    availableCredits: current.availableCredits + 2500,
    transactions: [...current.transactions, { id: crypto.randomUUID(), at: new Date().toISOString(), kind: "package", credits: 2500, minor: 2500 }],
    requests: current.requests.map(item => item.status === "pending" ? { ...item, status: "restored" } : item),
  });
}

export function enableReviewWalletPayg(limitMinor: number) {
  const current = snapshot();
  if (!Number.isSafeInteger(limitMinor) || limitMinor <= current.paygSpentMinor || limitMinor < 100 || limitMinor > 100_000) return;
  publish({
    ...current, mode: "payg", paygLimitMinor: limitMinor,
    requests: current.requests.map(item => item.status === "pending" ? { ...item, status: "restored" } : item),
  });
}

export function exhaustReviewWallet() {
  const current = snapshot();
  if (current.mode === "payg") {
    publish({ ...current, paygSpentMinor: current.paygLimitMinor });
    return;
  }
  if (!current.availableCredits) return;
  publish({
    ...current, availableCredits: 0, consumedCredits: current.consumedCredits + current.availableCredits,
    transactions: [...current.transactions, {
      id: crypto.randomUUID(), at: new Date().toISOString(), kind: "simulation", credits: current.availableCredits, minor: current.availableCredits,
    }],
  });
}
