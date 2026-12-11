'use client';

import { useSyncExternalStore } from 'react';
import type { Role } from './models';

export interface DemoSession {
  profileId: string;
  role: Role;
  projectId?: string;
  mode: 'preview' | 'signed-in';
}

const key = 'siteflow:demo-session:v1';
const signedOutKey = 'siteflow:demo-signed-out:v1';
const roles = new Set<Role>([
  'main-manager', 'site-manager', 'procurement', 'traffic-marshal', 'supervisor', 'finance', 'commercial', 'platform-owner',
]);
const listeners = new Set<() => void>();
let stored: DemoSession | null | undefined;
let ended: boolean | undefined;

function parseSession(value: unknown): DemoSession | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<DemoSession>;
  if (typeof record.profileId !== 'string' || !record.profileId.trim() || !record.role || !roles.has(record.role)
    || (record.mode !== 'preview' && record.mode !== 'signed-in')) return null;
  return {
    profileId: record.profileId,
    role: record.role,
    mode: record.mode,
    ...(typeof record.projectId === 'string' && record.projectId ? { projectId: record.projectId } : {}),
  };
}

/** A tab-local demonstration selection, separate from the workspace data and from real authentication. */
export function readDemoSession(): DemoSession | null {
  if (typeof window === 'undefined') return null;
  if (stored !== undefined) return stored;
  try {
    const raw = window.sessionStorage.getItem(key);
    stored = raw ? parseSession(JSON.parse(raw)) : null;
  } catch {
    stored = null;
  }
  return stored;
}

function readSignedOut(): boolean {
  if (typeof window === 'undefined') return false;
  if (ended !== undefined) return ended;
  try {
    ended = window.sessionStorage.getItem(signedOutKey) === '1';
  } catch {
    ended = false;
  }
  return ended;
}

function publish(next: DemoSession | null) {
  if (typeof window === 'undefined') return;
  stored = next;
  ended = next === null;
  try {
    if (next) {
      window.sessionStorage.setItem(key, JSON.stringify(next));
      window.sessionStorage.removeItem(signedOutKey);
    } else {
      window.sessionStorage.removeItem(key);
      window.sessionStorage.setItem(signedOutKey, '1');
    }
  } catch {
    // The role preview still works in memory when browser storage is unavailable.
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

const serverSnapshot = () => null;
const setSession = (session: DemoSession) => publish(parseSession(session));
const signOut = () => publish(null);

export function useDemoSession() {
  const session = useSyncExternalStore(subscribe, readDemoSession, serverSnapshot);
  const signedOut = useSyncExternalStore(subscribe, readSignedOut, () => false);
  return { session, signedOut, setSession, signOut };
}
