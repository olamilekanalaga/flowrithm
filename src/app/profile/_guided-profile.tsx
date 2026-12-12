"use client";

import Image from "next/image";
import { useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button, Card, DetailList, Field } from "@/components/ui";
import { GuidedCompanyShell } from "@/features/saas/guided-company-shell";
import { updateGuidedProfile, useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { formText } from "@/lib/saas/forms";
import { prepareAvatarPhoto } from "@/lib/saas/prepare-avatar-photo";
import { prepareCompanyLogo } from "@/lib/saas/prepare-company-logo";
import { ProfileIdentity } from "./profile-identity";
import styles from "./profile.module.css";
import editorStyles from "./guided-profile.module.css";

type Registration = NonNullable<ReturnType<typeof useGuidedRegistration>["registration"]>;

function useImageDraft(saved: string | undefined, prepare: (file: File) => Promise<string>, errorMessage: string) {
  const [draft, setDraft] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const latest = useRef(0);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const selection = ++latest.current;
    setBusy(true);
    setError(undefined);
    try {
      const image = await prepare(file);
      if (latest.current === selection) setDraft(image);
    } catch (cause) {
      if (latest.current === selection) {
        setError(cause instanceof Error && cause.name === "Error" ? cause.message || errorMessage : errorMessage);
      }
    } finally {
      if (latest.current === selection) setBusy(false);
    }
  }

  function remove() {
    latest.current += 1;
    setDraft(null);
    setError(undefined);
    setBusy(false);
  }

  return {
    image: draft === undefined ? saved : draft ?? undefined,
    choose, remove, busy, error,
    accept: () => setDraft(undefined),
  };
}

function ImagePicker({ label, preview, selection, onRemove }: {
  label: "profile photo" | "company logo";
  preview: ReactNode;
  selection: ReturnType<typeof useImageDraft>;
  onRemove: () => void;
}) {
  const errorId = useId();
  return <div className="stack">
    <div className={editorStyles.imageRow}>
      {preview}
      <div className={editorStyles.imageActions}>
        <label className={editorStyles.picker}>
          <span className="button button-secondary">{selection.image ? "Change " : "Add "}{label}</span>
          <input className={editorStyles.fileInput} type="file" accept="image/jpeg,image/png,image/webp"
            onChange={selection.choose} aria-invalid={Boolean(selection.error)}
            aria-describedby={selection.error ? errorId : undefined} />
        </label>
        {selection.image && <Button type="button" variant="ghost" onClick={() => { selection.remove(); onRemove(); }}>Remove {label}</Button>}
      </div>
    </div>
    {selection.busy && <p className="subtle" role="status">Preparing {label}…</p>}
    {selection.error && <p className="field-error" id={errorId} role="alert">{selection.error}</p>}
  </div>;
}

function GuidedProfileEditor({ registration }: { registration: Registration }) {
  const { details } = registration;
  const name = [details.firstName, details.lastName].map(part => part.trim()).filter(Boolean).join(" ");
  const photo = useImageDraft(registration.photo, prepareAvatarPhoto, "The profile photo could not be opened.");
  const logo = useImageDraft(registration.logo, prepareCompanyLogo, "The company logo could not be opened.");
  const [feedback, setFeedback] = useState<"saved" | "failed">();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photo.busy || logo.busy) return;
    const form = new FormData(event.currentTarget);
    const saved = updateGuidedProfile({
      firstName: formText(form, "first_name"),
      lastName: formText(form, "last_name"),
      companyName: formText(form, "company_name"),
      photo: photo.image,
      logo: logo.image,
    });
    if (saved) {
      photo.accept();
      logo.accept();
    }
    setFeedback(saved ? "saved" : "failed");
  }

  return <main className={styles.page}>
    <section className={styles.profileCard + " " + editorStyles.identityCard} aria-label="Profile">
      <ProfileIdentity name={name || "Your profile"} photo={registration.photo}
        role="Company Admin" assignment={details.companyName} />
    </section>
    <form className="stack" method="post" onSubmit={save} onChange={() => setFeedback(undefined)}>
      <div className={editorStyles.columns}>
        <Card title="Personal information">
          <ImagePicker label="profile photo" selection={photo} onRemove={() => setFeedback(undefined)}
            preview={<ProfileAvatar name={name} src={photo.image} size={68} />} />
          <div className="form-grid">
            <Field label="First name"><input name="first_name" autoComplete="given-name" defaultValue={details.firstName} maxLength={80} /></Field>
            <Field label="Last name"><input name="last_name" autoComplete="family-name" defaultValue={details.lastName} maxLength={80} /></Field>
          </div>
        </Card>
        <Card title="Company details">
          <ImagePicker label="company logo" selection={logo} onRemove={() => setFeedback(undefined)} preview={<div className={editorStyles.logoPreview}>
            {logo.image ? <Image src={logo.image} fill sizes="120px" alt="Company logo preview" unoptimized /> : <span>No logo</span>}
          </div>} />
          <Field label="Company name"><input name="company_name" autoComplete="organization" defaultValue={details.companyName} maxLength={160} /></Field>
        </Card>
      </div>
      <div className="actions">
        <Button type="submit" disabled={photo.busy || logo.busy}>Save changes</Button>
      </div>
      {feedback === "saved" && <p className="notice notice-positive" role="status">Profile saved.</p>}
      {feedback === "failed" && <p className="notice notice-negative" role="alert">The profile could not be saved to this browser’s storage.</p>}
    </form>
    <Card title="Account details">
      <DetailList label="Account details" items={[
        { label: "Email address", value: details.email || undefined },
        { label: "Company phone number", value: details.phone || undefined },
        { label: "Companies House registration number", value: details.registrationNumber || undefined },
        { label: "Authorised representative", value: details.representative || undefined },
        { label: "Company address", value: details.address || undefined },
        { label: "Postcode", value: details.postcode || undefined },
      ]} />
    </Card>
  </main>;
}

export function GuidedProfile() {
  const { registration } = useGuidedRegistration();

  return <GuidedCompanyShell>
    {registration && <GuidedProfileEditor key={registration.id} registration={registration} />}
  </GuidedCompanyShell>;
}
