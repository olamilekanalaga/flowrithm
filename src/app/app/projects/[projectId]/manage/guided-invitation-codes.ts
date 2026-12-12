"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { employeeRoles } from "@/lib/saas/forms";
import { guidedInvitationsPrefix } from "@/features/saas/guided-storage-keys";
import { readGuidedRegistration } from "@/features/saas/guided-registration-store";

export type InvitationRole = keyof typeof employeeRoles;
type CodeRecord = { hash: string; createdAt: string; expiresAt: string; revokedAt?: string };

export type GuidedInvitation = {
  id: string;
  email: string;
  role: InvitationRole;
  days: number;
  createdAt: string;
  code?: CodeRecord;
};

const listeners = new Set<(key: string) => void>();

function readInvitations(key: string) {
  try { return window.localStorage.getItem(key) ?? ""; }
  catch { return ""; }
}

function decodeInvitations(raw: string): GuidedInvitation[] {
  try {
    const records: unknown = JSON.parse(raw);
    if (Array.isArray(records)) return records.filter((row): row is GuidedInvitation =>
      row && typeof row.id === "string" && typeof row.email === "string" && Object.hasOwn(employeeRoles, row.role)
      && Number.isInteger(row.days) && row.days >= 1 && row.days <= 30 && typeof row.createdAt === "string"
      && (row.code === undefined || (typeof row.code?.hash === "string" && /^[a-f0-9]{64}$/.test(row.code.hash)
        && typeof row.code.createdAt === "string" && Number.isFinite(Date.parse(row.code.expiresAt))
        && (row.code.revokedAt === undefined || typeof row.code.revokedAt === "string"))));
  } catch { /* Empty or unavailable browser storage means no saved invitations. */ }
  return [];
}

export function useGuidedInvitations(registrationId: string | undefined, projectId: string) {
  const key = registrationId ? `${guidedInvitationsPrefix}${registrationId}:${projectId}` : null;
  const getSnapshot = useCallback(() => key ? readInvitations(key) : "", [key]);
  const subscribe = useCallback((callback: () => void) => {
    if (!key) return () => {};
    function local(changed: string) { if (changed === key) callback(); }
    function storage(event: StorageEvent) { if (event.key === key || event.key === null) callback(); }
    listeners.add(local);
    window.addEventListener("storage", storage);
    return () => {
      listeners.delete(local);
      window.removeEventListener("storage", storage);
    };
  }, [key]);

  const stored = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const invitations = useMemo(() => decodeInvitations(stored), [stored]);

  function update(change: (current: GuidedInvitation[]) => GuidedInvitation[] | null) {
    const registration = readGuidedRegistration();
    if (!key || !registration || registration.signedOut || registration.id !== registrationId) return false;
    try {
      const next = change(decodeInvitations(readInvitations(key)));
      if (!next) return false;
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      return false;
    }
    listeners.forEach(listener => listener(key));
    return true;
  }

  return { invitations, update };
}

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");

export async function prepareGuidedCode(days: number) {
  const plaintext = "PREVIEW-" + hex(window.crypto.getRandomValues(new Uint8Array(16))).toUpperCase();
  const hash = hex(new Uint8Array(await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(plaintext))));
  const time = Date.now();
  return {
    plaintext,
    code: { hash, createdAt: new Date(time).toISOString(), expiresAt: new Date(time + days * 86_400_000).toISOString() },
    time,
  };
}

export function guidedInvitationStatus(invitation: GuidedInvitation, now: number) {
  if (!invitation.code) return "draft";
  if (invitation.code.revokedAt) return "revoked";
  return Date.parse(invitation.code.expiresAt) <= now ? "expired" : "active";
}
