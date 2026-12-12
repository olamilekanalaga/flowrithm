"use client";

import { useSyncExternalStore } from "react";
import { reviewRegistrationFieldLabels, type ReviewRegistrationField } from "./review-registration-fields";

const storageKey = "flowgrithm-guided-registration";
const detailFields = Object.keys(reviewRegistrationFieldLabels) as ReviewRegistrationField[];
const subscribers = new Set<() => void>();
let temporaryRegistration: string | undefined;

type AccountDetails = Record<ReviewRegistrationField, string>;
type GuidedRegistration = { id: string; details: AccountDetails; photo?: string; logo?: string };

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

function detailsFrom(read: (field: ReviewRegistrationField) => unknown): AccountDetails {
  return Object.fromEntries(detailFields.map(field => {
    const value = read(field);
    return [field, typeof value === "string" ? value : ""];
  })) as AccountDetails;
}

function savedImage(value: unknown): string | undefined {
  return typeof value === "string" && /^data:image\/(?:webp|png);base64,/.test(value) ? value : undefined;
}

function parseRegistration(value: string): GuidedRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    const id = typeof record?.id === "string" ? record.id : "existing-registration";
    if (record?.details && typeof record.details === "object") {
      return {
        id,
        details: detailsFrom(field => record.details[field]),
        photo: savedImage(record.photo),
        logo: savedImage(record.logo),
      };
    }
    if (typeof record?.name === "string") {
      return { id, details: detailsFrom(field => field === "firstName" ? record.name : record[field]) };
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

export function saveGuidedRegistration(fields: FormData, photo?: string) {
  if (readGuidedRegistration()) return;
  writeRegistration({
    id: window.crypto.randomUUID(),
    details: detailsFrom(field => fields.get(field)),
    photo: savedImage(photo),
  }, true);
}

export function updateGuidedProfile({ firstName, lastName, companyName, photo, logo }: {
  firstName: string;
  lastName: string;
  companyName: string;
  photo?: string;
  logo?: string;
}) {
  const registration = readGuidedRegistration();
  if (!registration) return false;
  return writeRegistration({
    id: registration.id,
    details: { ...registration.details, firstName, lastName, companyName },
    photo: savedImage(photo),
    logo: savedImage(logo),
  });
}
