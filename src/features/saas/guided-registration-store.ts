"use client";

import { useSyncExternalStore } from "react";
import { reviewRegistrationFieldLabels, type ReviewRegistrationField } from "./review-registration-fields";

import { guidedRegistrationKey as storageKey } from "./guided-storage-keys";
const detailFields = Object.keys(reviewRegistrationFieldLabels) as ReviewRegistrationField[];
const subscribers = new Set<() => void>();
let temporaryRegistration: string | undefined;

type AccountDetails = Record<ReviewRegistrationField, string> & { representative: string };
type GuidedRegistration = { id: string; details: AccountDetails; photo?: string; logo?: string; signedOut?: boolean };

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

function parseRegistration(value: string): GuidedRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    const id = typeof record?.id === "string" ? record.id : "existing-registration";
    const signedOut = record?.signedOut === true;
    if (record?.details && typeof record.details === "object") {
      return {
        id,
        signedOut,
        details: detailsFrom(field => record.details[field]),
        photo: savedImage(record.photo),
        logo: savedImage(record.logo),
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

export function readGuidedRegistration() {
  return parseRegistration(readRegistration());
}

export function useGuidedRegistration() {
  const stored = useSyncExternalStore<string | null>(subscribeToRegistration, readRegistration, () => null);
  return {
    ready: stored !== null,
    registration: parseRegistration(stored ?? ""),
    persisted: temporaryRegistration === undefined,
  };
}

function writeRegistration(record: GuidedRegistration, allowTemporary = false) {
  const value = JSON.stringify(record);
  try {
    window.localStorage.setItem(storageKey, value);
    temporaryRegistration = undefined;
  } catch {
    if (!allowTemporary) return false;
    temporaryRegistration = value;
  }
  subscribers.forEach(callback => callback());
  return true;
}

export function saveGuidedRegistration(fields: FormData, logo?: string) {
  if (readGuidedRegistration()) return;
  writeRegistration({
    id: window.crypto.randomUUID(),
    details: detailsFrom(field => fields.get(field)),
    logo: savedImage(logo),
  }, true);
}

export function updateGuidedProfile({ firstName, lastName, companyName }: {
  firstName: string;
  lastName: string;
  companyName: string;
}) {
  const registration = readGuidedRegistration();
  if (!registration || registration.signedOut) return false;
  return writeRegistration({
    ...registration,
    details: { ...registration.details, firstName, lastName, companyName },
  });
}

export function updateGuidedLogo(logo?: string) {
  const registration = readGuidedRegistration();
  const image = savedImage(logo);
  if (!registration || registration.signedOut || (logo && !image)) return false;
  return writeRegistration({ ...registration, logo: image });
}

export function setGuidedSignedIn(signedIn: boolean) {
  const registration = readGuidedRegistration();
  if (!registration) return false;
  const signedOut = !signedIn;
  if (Boolean(registration.signedOut) === signedOut) return true;
  return writeRegistration({ ...registration, signedOut });
}

export function resetGuidedRegistration(expectedId: string, removeRecords: (accountId: string) => void) {
  const registration = readGuidedRegistration();
  if (registration?.id !== expectedId) return false;

  const storage = window.localStorage;
  const belongsToAccount = () => {
    const value = storage.getItem(storageKey);
    return value === null || parseRegistration(value)?.id === expectedId;
  };

  if (!belongsToAccount()) return false;
  // Close the account in other tabs before deleting its records.
  if (!registration.signedOut && !writeRegistration({ ...registration, signedOut: true })) return false;
  removeRecords(expectedId);
  if (!belongsToAccount()) return false;

  storage.removeItem(storageKey);
  temporaryRegistration = undefined;
  subscribers.forEach(callback => callback());
  return true;
}
