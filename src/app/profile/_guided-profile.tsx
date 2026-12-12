"use client";

import Image from "next/image";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button, Card, DetailList, Field } from "@/components/ui";
import { GuidedCompanyShell } from "@/features/saas/guided-company-shell";
import { updateGuidedProfile, useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { formText } from "@/lib/saas/forms";
import { prepareCompanyLogo } from "@/lib/saas/prepare-company-logo";
import { ProfileIdentity } from "./profile-identity";
import styles from "./profile.module.css";
import editorStyles from "./guided-profile.module.css";

type Registration = NonNullable<ReturnType<typeof useGuidedRegistration>["registration"]>;

function GuidedProfileEditor({ registration }: { registration: Registration }) {
  const { details } = registration;
  const name = [details.firstName, details.lastName].map(part => part.trim()).filter(Boolean).join(" ");
  const [logoDraft, setLogoDraft] = useState<string | null>();
  const [readingLogo, setReadingLogo] = useState(false);
  const [logoError, setLogoError] = useState<string>();
  const [feedback, setFeedback] = useState<"saved" | "failed">();
  const latestLogo = useRef(0);
  const logoErrorId = useId();
  const previewLogo = logoDraft === undefined ? registration.logo : logoDraft ?? undefined;

  async function selectLogo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const selection = ++latestLogo.current;
    setReadingLogo(true);
    setLogoError(undefined);
    try {
      const image = await prepareCompanyLogo(file);
      if (latestLogo.current === selection) setLogoDraft(image);
    } catch (cause) {
      if (latestLogo.current === selection) {
        setLogoError(cause instanceof Error && cause.name === "Error" && cause.message
          ? cause.message : "The company logo could not be opened.");
      }
    } finally {
      if (latestLogo.current === selection) setReadingLogo(false);
    }
  }

  function removeLogo() {
    latestLogo.current += 1;
    setLogoDraft(null);
    setReadingLogo(false);
    setLogoError(undefined);
    setFeedback(undefined);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readingLogo) return;
    const form = new FormData(event.currentTarget);
    const saved = updateGuidedProfile({
      firstName: formText(form, "first_name"),
      lastName: formText(form, "last_name"),
      companyName: formText(form, "company_name"),
      logo: previewLogo,
    });
    if (saved) setLogoDraft(undefined);
    setFeedback(saved ? "saved" : "failed");
  }

  return <main className={styles.page}>
    <section className={styles.profileCard + " " + editorStyles.identityCard} aria-label="Profile">
      <ProfileIdentity name={name || "Your profile"} role="Company Admin" assignment={details.companyName}
        companyAvatar={{ name: details.companyName.trim() || "Company", logo: registration.logo }} />
    </section>
    <form className="stack" method="post" onSubmit={save} onChange={() => setFeedback(undefined)}>
      <div className={editorStyles.columns}>
        <Card title="Personal information">
          <div className="form-grid">
            <Field label="First name"><input name="first_name" autoComplete="given-name" defaultValue={details.firstName} maxLength={80} /></Field>
            <Field label="Last name"><input name="last_name" autoComplete="family-name" defaultValue={details.lastName} maxLength={80} /></Field>
          </div>
        </Card>
        <Card title="Company details">
          <div className={editorStyles.imageRow}>
            <div className={editorStyles.logoPreview}>
              {previewLogo ? <Image src={previewLogo} fill sizes="120px" alt="Company logo preview" unoptimized /> : <span>No logo</span>}
            </div>
            <div className={editorStyles.imageActions}>
              <label className={editorStyles.picker}>
                <span className="button button-secondary">{previewLogo ? "Change company logo" : "Add company logo"}</span>
                <input className={editorStyles.fileInput} type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={selectLogo} aria-invalid={Boolean(logoError)} aria-describedby={logoError ? logoErrorId : undefined} />
              </label>
              {previewLogo && <Button type="button" variant="ghost" onClick={removeLogo}>Remove company logo</Button>}
            </div>
          </div>
          {readingLogo && <p className="subtle" role="status">Preparing company logo…</p>}
          {logoError && <p className="field-error" id={logoErrorId} role="alert">{logoError}</p>}
          <Field label="Company name"><input name="company_name" autoComplete="organization" defaultValue={details.companyName} maxLength={160} /></Field>
        </Card>
      </div>
      <div className="actions">
        <Button type="submit" disabled={readingLogo}>Save changes</Button>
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
