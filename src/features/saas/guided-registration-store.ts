"use client";

import { useSyncExternalStore } from "react";
import { reviewRegistrationFieldLabels, type ReviewRegistrationField } from "./review-registration-fields";

const storageKey = "flowgrithm-guided-registration";
const detailFields = Object.keys(reviewRegistrationFieldLabels) as ReviewRegistrationField[];
const subscribers = new Set<() => void>();
let temporaryRegistration: string | undefined;

type AccountDetails = Record<ReviewRegistrationField, string>;
type GuidedRegistration = { id: string; details: AccountDetails; photo?: string };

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

function parseRegistration(value: string): GuidedRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    const id = typeof record?.id === "string" ? record.id : "existing-registration";
    if (record?.details && typeof record.details === "object") {
      const photo = typeof record.photo === "string" && /^data:image\/(?:webp|png);base64,/.test(record.photo)
        ? record.photo : undefined;
      return { id, details: detailsFrom(field => record.details[field]), photo };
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

export function saveGuidedRegistration(fields: FormData, photo?: string) {
  const id = readGuidedRegistration()?.id ?? window.crypto.randomUUID();
  const registration = JSON.stringify({ id, details: detailsFrom(field => fields.get(field)), photo });
  try {
    window.localStorage.setItem(storageKey, registration);
    temporaryRegistration = undefined;
  } catch {
    temporaryRegistration = registration;
  }
  subscribers.forEach(callback => callback());
}
