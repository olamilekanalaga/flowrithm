"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { DetailList, Field } from "@/components/ui";
import styles from "./registration-fields.module.css";

const storageKey = "flowgrithm-guided-registration";

type PracticeRegistration = {
  name: string;
  companyName: string;
  registrationNumber: string;
  representative: string;
};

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

function parseRegistration(value: string): PracticeRegistration | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value);
    if (typeof record?.name !== "string" || !record.name.trim()) return null;
    return {
      name: record.name,
      companyName: typeof record.companyName === "string" ? record.companyName : "",
      registrationNumber: typeof record.registrationNumber === "string" ? record.registrationNumber : "",
      representative: typeof record.representative === "string" ? record.representative : "",
    };
  } catch {
    return null;
  }
}

export function GuidedRegistrationPractice() {
  const stored = useSyncExternalStore<string | null>(subscribeToRegistration, readRegistration, () => null);
  const [saved, setSaved] = useState<{ registration: PracticeRegistration; persisted: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const registration = saved?.registration ?? parseRegistration(stored ?? "");

  function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    if (!name) {
      setNameError("Enter your name.");
      return;
    }

    const registration = {
      name,
      companyName: String(fields.get("companyName") ?? "").trim(),
      registrationNumber: String(fields.get("registrationNumber") ?? "").trim(),
      representative: String(fields.get("representative") ?? "").trim(),
    };
    let persisted = false;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(registration));
      persisted = true;
    } catch {
      // The entered values stay available until this page is closed or reloaded.
    }
    setSaved({ registration, persisted });
    setEditing(false);
    setNameError(undefined);
  }

  if (registration && !editing) return <>
    <DetailList label="Registration details" items={[
      { label: "Name", value: registration.name },
      ...(registration.companyName ? [{ label: "Company name", value: registration.companyName }] : []),
      ...(registration.registrationNumber ? [{ label: "Companies House registration number", value: registration.registrationNumber }] : []),
      ...(registration.representative ? [{ label: "Authorised representative", value: registration.representative }] : []),
    ]} />
    <p className="subtle" role="status">{saved?.persisted === false ? "Saved for this visit" : "Saved in this browser"}</p>
    <div className="actions"><button type="button" className="button button-secondary" onClick={() => setEditing(true)}>Edit</button></div>
  </>;

  return <form className="stack" method="post" onSubmit={saveRegistration}>
    <Field label="Name" error={nameError}>
      <input name="name" defaultValue={registration?.name ?? ""} autoComplete="off" maxLength={120} required />
    </Field>
    <Field label="Company name (optional)">
      <input name="companyName" defaultValue={registration?.companyName ?? ""} autoComplete="off" maxLength={160} />
    </Field>
    <details className={styles.companyDetails} open={Boolean(registration?.registrationNumber || registration?.representative)}>
      <summary>Company details</summary>
      <div className={styles.paired}>
        <Field label="Companies House registration number">
          <input name="registrationNumber" defaultValue={registration?.registrationNumber ?? ""} autoComplete="off" maxLength={120} />
        </Field>
        <Field label="Authorised representative">
          <input name="representative" defaultValue={registration?.representative ?? ""} autoComplete="off" maxLength={120} />
        </Field>
      </div>
    </details>
    <div className="actions"><button className="button button-primary" disabled={stored === null}>Save</button></div>
  </form>;
}
