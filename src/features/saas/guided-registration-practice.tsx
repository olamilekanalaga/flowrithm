"use client";

import { useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { DetailList } from "@/components/ui";
import { prepareAvatarPhoto } from "@/lib/saas/prepare-avatar-photo";
import { ReviewRegistrationFields, reviewRegistrationFieldLabels, type ReviewRegistrationField } from "./review-registration-fields";
import styles from "./registration-fields.module.css";

const storageKey = "flowgrithm-guided-registration";
const detailFields = Object.keys(reviewRegistrationFieldLabels) as ReviewRegistrationField[];

type AccountDetails = Record<ReviewRegistrationField, string>;
type StoredRegistration = { details: AccountDetails; photo?: string };

function readRegistration() {
  try {
    return window.localStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function subscribeToRegistration(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function detailsFrom(read: (field: ReviewRegistrationField) => unknown): AccountDetails {
  return Object.fromEntries(detailFields.map(field => {
    const value = read(field);
    return [field, typeof value === "string" ? value : ""];
  })) as AccountDetails;
}

function parseRegistration(value: string): StoredRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    if (record?.details && typeof record.details === "object") {
      const photo = typeof record.photo === "string" && /^data:image\/(?:webp|png);base64,/.test(record.photo)
        ? record.photo : undefined;
      return { details: detailsFrom(field => record.details[field]), photo };
    }
    if (typeof record?.name === "string") {
      return { details: detailsFrom(field => field === "firstName" ? record.name : record[field]) };
    }
  } catch {
    return null;
  }
  return null;
}

export function GuidedRegistrationPractice() {
  const stored = useSyncExternalStore<string | null>(subscribeToRegistration, readRegistration, () => null);
  const [saved, setSaved] = useState<{ registration: StoredRegistration; persisted: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>();
  const [photoError, setPhotoError] = useState<string>();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const photoRequest = useRef(0);
  const registration = saved?.registration ?? parseRegistration(stored ?? "");
  const photo = selectedPhoto === null ? undefined : selectedPhoto ?? registration?.photo;

  async function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const request = ++photoRequest.current;
    setPhotoError(undefined);
    setReadingPhoto(true);
    try {
      const prepared = await prepareAvatarPhoto(file);
      if (photoRequest.current === request) setSelectedPhoto(prepared);
    } catch {
      if (photoRequest.current === request) setPhotoError("The photo could not be opened. Choose another image.");
    } finally {
      if (photoRequest.current === request) setReadingPhoto(false);
    }
  }

  function removePhoto() {
    photoRequest.current += 1;
    setSelectedPhoto(null);
    setPhotoError(undefined);
    setReadingPhoto(false);
  }

  function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readingPhoto) return;
    const fields = new FormData(event.currentTarget);
    const registration = { details: detailsFrom(field => fields.get(field)), photo };
    let persisted = true;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(registration));
    } catch {
      persisted = false;
    }
    setSaved({ registration, persisted });
    setEditing(false);
  }

  if (registration && !editing) return <div className="stack">
    <h2>Account details</h2>
    {photo && <ProfileAvatar name={registration.details.firstName + " " + registration.details.lastName} src={photo} size={92} />}
    <DetailList label="Account details" items={detailFields.filter(field => registration.details[field] !== "").map(field => ({
      label: reviewRegistrationFieldLabels[field],
      value: <span className={styles.accountValue}>{registration.details[field]}</span>,
    }))} />
    <p className="subtle" role="status">{saved?.persisted === false ? "Saved for this visit" : "Saved in this browser"}</p>
    <div className="actions"><button type="button" className="button button-secondary" onClick={() => setEditing(true)}>Edit</button></div>
  </div>;

  return <form className="stack" method="post" noValidate onSubmit={saveRegistration}>
    <ReviewRegistrationFields
      values={registration?.details ?? {}}
      photo={photo}
      photoError={photoError}
      onPhotoChange={changePhoto}
      onPhotoRemove={removePhoto}
    />
    <button className="button button-primary" disabled={stored === null || readingPhoto}>Create account</button>
  </form>;
}
