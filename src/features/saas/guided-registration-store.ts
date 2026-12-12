"use client";

import { useSyncExternalStore } from "react";
import { createGuidedCredential, parseGuidedCredential, verifyGuidedCredential, type GuidedCredential } from "./guided-credentials";
import { reviewRegistrationFieldLabels, type ReviewRegistrationField } from "./review-registration-fields";
import { guidedRegistrationKey as storageKey } from "./guided-storage-keys";

const detailFields = Object.keys(reviewRegistrationFieldLabels) as ReviewRegistrationField[];
const sessionKey = `${storageKey}:session`;
const subscribers = new Set<() => void>();
let temporaryRegistration: string | undefined;
let temporaryTabSession: string | undefined;

type AccountDetails = Record<ReviewRegistrationField, string> & { representative: string };
type GuidedSession = { version: string; scope: "browser" | "tab" | "signed-out" };
type StoredRegistration = {
  id: string;
  details: AccountDetails;
  photo?: string;
  logo?: string;
  signedOut?: boolean;
  credential?: GuidedCredential | null;
  session?: GuidedSession;
};
type GuidedRegistration = Omit<StoredRegistration, "credential" | "session" | "signedOut"> & { signedOut: boolean; hasPassword: boolean };
type SignInInput = { email: string; password: string; keepSignedIn: boolean };
type SignInResult = "signed-in" | "setup-required" | "credentials" | "unavailable";

function readRegistration() {
  if (temporaryRegistration !== undefined) return temporaryRegistration;
  try {
    return window.localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function subscribeToRegistration(callback: () => void) {
  subscribers.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    subscribers.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function detailsFrom(read: (field: keyof AccountDetails) => unknown): AccountDetails {
  const details = Object.fromEntries(detailFields.map(field => {
    const value = read(field);
    return [field, typeof value === "string" ? value : ""];
  })) as Record<ReviewRegistrationField, string>;
  const savedRepresentative = read("representative");
  const name = [details.firstName.trim(), details.lastName.trim()].filter(Boolean).join(" ");
  return { ...details, representative: typeof savedRepresentative === "string" && savedRepresentative.trim() ? savedRepresentative.trim() : name };
}

function savedImage(value: unknown): string | undefined {
  return typeof value === "string" && /^data:image\/(?:webp|png);base64,/.test(value) ? value : undefined;
}

function parseStoredRegistration(value: string): StoredRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    const id = typeof record?.id === "string" ? record.id : "existing-registration";
    const signedOut = record?.signedOut === true;
    if (record?.details && typeof record.details === "object") {
      const session = record.session;
      const scope = session?.scope;
      return {
        id,
        signedOut,
        details: detailsFrom(field => record.details[field]),
        photo: savedImage(record.photo),
        logo: savedImage(record.logo),
        credential: Object.hasOwn(record, "credential") ? parseGuidedCredential(record.credential) : undefined,
        session: typeof session?.version === "string" && session.version.length > 0 && (scope === "browser" || scope === "tab" || scope === "signed-out")
          ? { version: session.version, scope } : undefined,
      };
    }
    if (typeof record?.name === "string") {
      return {
        id,
        signedOut,
        details: detailsFrom(field => field === "firstName" ? record.name : record[field]),
        photo: savedImage(record.photo),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function readStoredRegistration() {
  return parseStoredRegistration(readRegistration());
}

function readTabSession() {
  if (temporaryTabSession !== undefined) return temporaryTabSession;
  try {
    return window.sessionStorage.getItem(sessionKey) ?? "";
  } catch {
    return "";
  }
}

function writeTabSession(version: string) {
  try {
    if (version) window.sessionStorage.setItem(sessionKey, version);
    else window.sessionStorage.removeItem(sessionKey);
    temporaryTabSession = undefined;
  } catch {
    temporaryTabSession = version;
  }
}

function visibleRegistration(record: StoredRegistration | null): GuidedRegistration | null {
  if (!record) return null;
  const { credential, session, signedOut, ...registration } = record;
  const hasPassword = credential !== undefined;
  const isSignedOut = session?.scope === "tab" ? readTabSession() !== session.version
    : session ? session.scope === "signed-out" : hasPassword || signedOut === true;
  return { ...registration, signedOut: isSignedOut, hasPassword };
}

export function readGuidedRegistration() {
  return visibleRegistration(readStoredRegistration());
}

export function useGuidedRegistration() {
  const stored = useSyncExternalStore<string | null>(subscribeToRegistration, readRegistration, () => null);
  return {
    ready: stored !== null,
    registration: visibleRegistration(parseStoredRegistration(stored ?? "")),
    persisted: temporaryRegistration === undefined,
  };
}

function writeRegistration(record: StoredRegistration, allowTemporary = temporaryRegistration !== undefined) {
  const value = JSON.stringify(record);
  try {
    const storage = window.localStorage;
    const durable = storage.getItem(storageKey);
    if (durable && parseStoredRegistration(durable)?.id !== record.id) return false;
    storage.setItem(storageKey, value);
    temporaryRegistration = undefined;
  } catch {
    if (!allowTemporary) return false;
    temporaryRegistration = value;
  }
  subscribers.forEach(callback => callback());
  return true;
}

function writeSession(record: StoredRegistration, scope: GuidedSession["scope"], allowTemporary?: boolean) {
  const previousTab = readTabSession();
  const session: GuidedSession = { scope, version: window.crypto.randomUUID() };
  writeTabSession(scope === "tab" ? session.version : "");
  if (writeRegistration({ ...record, session, signedOut: scope !== "browser" }, allowTemporary)) return true;
  writeTabSession(previousTab);
  return false;
}

function sameCredentials(before: StoredRegistration, current: StoredRegistration | null): current is StoredRegistration {
  return current?.id === before.id && current.details.email === before.details.email
    && current.signedOut === before.signedOut && current.session?.version === before.session?.version
    && JSON.stringify(current.credential) === JSON.stringify(before.credential);
}

function commitCredentials<T>(apply: () => T): Promise<T> | T {
  return navigator.locks ? navigator.locks.request(storageKey, apply) : apply();
}

function identifier(email: string) {
  return email.trim().toLowerCase();
}

export async function saveGuidedRegistration(fields: FormData, logo?: string): Promise<"saved" | "exists" | "credentials" | "unavailable"> {
  const existing = readRegistration();
  if (existing) return parseStoredRegistration(existing) ? "exists" : "unavailable";
  const details = detailsFrom(field => fields.get(field));
  const password = fields.get("password");
  if (!identifier(details.email) || typeof password !== "string" || !password) return "credentials";

  try {
    const credential = await createGuidedCredential(password);
    return await commitCredentials(() => {
      const latest = readRegistration();
      if (latest) return parseStoredRegistration(latest) ? "exists" : "unavailable";
      const record = { id: window.crypto.randomUUID(), details, credential, logo: savedImage(logo) };
      return writeSession(record, "browser", true) ? "saved" : "unavailable";
    });
  } catch {
    return "unavailable";
  }
}

export async function signInGuidedRegistration({ email, password, keepSignedIn }: SignInInput): Promise<SignInResult> {
  const registration = readStoredRegistration();
  const requestedEmail = identifier(email);
  if (!registration || !requestedEmail) return "credentials";
  const registeredEmail = identifier(registration.details.email);
  if (registration.credential === undefined) return !registeredEmail || registeredEmail === requestedEmail ? "setup-required" : "credentials";
  if (!password || registeredEmail !== requestedEmail) return "credentials";
  if (!registration.credential) return "unavailable";

  try {
    if (!await verifyGuidedCredential(password, registration.credential)) return "credentials";
    return await commitCredentials(() => {
      const current = readStoredRegistration();
      if (!sameCredentials(registration, current)) return "unavailable";
      return writeSession(current, keepSignedIn ? "browser" : "tab") ? "signed-in" : "unavailable";
    });
  } catch {
    return "unavailable";
  }
}

export async function setGuidedPassword({ email, password, keepSignedIn, expectedId, mode }: SignInInput & {
  expectedId: string;
  mode: "setup" | "reset";
}): Promise<"saved" | "signed-in" | "credentials" | "unavailable"> {
  const registration = readStoredRegistration();
  const requestedEmail = identifier(email);
  if (!registration || registration.id !== expectedId || !requestedEmail || !password) return "credentials";
  const registeredEmail = identifier(registration.details.email);
  const setup = mode === "setup";
  if (setup ? registration.credential !== undefined || (registeredEmail && requestedEmail !== registeredEmail)
    : requestedEmail !== registeredEmail) return "credentials";

  try {
    const credential = await createGuidedCredential(password);
    return await commitCredentials(() => {
      const current = readStoredRegistration();
      if (!sameCredentials(registration, current)) return "unavailable";
      const details = registeredEmail ? current.details : { ...current.details, email };
      const scope = setup ? keepSignedIn ? "browser" : "tab" : "signed-out";
      if (!writeSession({ ...current, details, credential }, scope)) return "unavailable";
      return setup ? "signed-in" : "saved";
    });
  } catch {
    return "unavailable";
  }
}

export function updateGuidedProfile({ firstName, lastName, companyName }: {
  firstName: string;
  lastName: string;
  companyName: string;
}) {
  const registration = readStoredRegistration();
  if (!registration || visibleRegistration(registration)?.signedOut) return false;
  return writeRegistration({
    ...registration,
    details: { ...registration.details, firstName, lastName, companyName },
  });
}

export function updateGuidedLogo(logo?: string) {
  const registration = readStoredRegistration();
  const image = savedImage(logo);
  if (!registration || visibleRegistration(registration)?.signedOut || (logo && !image)) return false;
  return writeRegistration({ ...registration, logo: image });
}

export function signOutGuidedRegistration() {
  const registration = readStoredRegistration();
  return registration ? writeSession(registration, "signed-out") : false;
}

export function resetGuidedRegistration(expectedId: string, removeRecords: (accountId: string) => void) {
  const registration = readStoredRegistration();
  if (registration?.id !== expectedId) return false;

  const storage = window.localStorage;
  const belongsToAccount = () => {
    const value = storage.getItem(storageKey);
    return value === null || parseStoredRegistration(value)?.id === expectedId;
  };

  if (!belongsToAccount()) return false;
  // Close the account in other tabs before deleting its records.
  if (!writeSession(registration, "signed-out")) return false;
  removeRecords(expectedId);
  if (!belongsToAccount()) return false;

  storage.removeItem(storageKey);
  writeTabSession("");
  temporaryRegistration = undefined;
  subscribers.forEach(callback => callback());
  return true;
}
