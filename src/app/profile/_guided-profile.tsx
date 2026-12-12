"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button, Card, DetailList, Field } from "@/components/ui";
import { GuidedCompanyShell } from "@/features/saas/guided-company-shell";
import { setGuidedSignedIn, updateGuidedLogo, updateGuidedProfile, useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { formText } from "@/lib/saas/forms";
import { prepareCompanyLogo } from "@/lib/saas/prepare-company-logo";
import { ProfileIdentity } from "./profile-identity";
import styles from "./profile.module.css";
import editorStyles from "./guided-profile.module.css";

type Registration = NonNullable<ReturnType<typeof useGuidedRegistration>["registration"]>;

function GuidedProfileEditor({ registration }: { registration: Registration }) {
  const { details } = registration;
  const name = [details.firstName, details.lastName].map(part => part.trim()).filter(Boolean).join(" ");
  const [readingLogo, setReadingLogo] = useState(false);
  const [logoFeedback, setLogoFeedback] = useState<{ text: string; error?: boolean }>();
  const [feedback, setFeedback] = useState<"saved" | "failed">();
  const [signOutError, setSignOutError] = useState(false);
  const latestLogo = useRef(0);
  const logoErrorId = useId();
  const logo = registration.logo;

  useEffect(() => () => { latestLogo.current += 1; }, []);

  async function selectLogo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const selection = ++latestLogo.current;
    setReadingLogo(true);
    setLogoFeedback(undefined);
    try {
      const image = await prepareCompanyLogo(file);
      if (latestLogo.current !== selection) return;
      const saved = updateGuidedLogo(image);
      setLogoFeedback(saved ? { text: "Company logo saved." }
        : { text: "The company logo could not be saved to this browser.", error: true });
    } catch (cause) {
      if (latestLogo.current === selection) {
        const text = cause instanceof Error && cause.name === "Error" && cause.message
          ? cause.message : "The company logo could not be opened.";
        setLogoFeedback({ text, error: true });
      }
    } finally {
      if (latestLogo.current === selection) setReadingLogo(false);
    }
  }

  function removeLogo() {
    latestLogo.current += 1;
    setReadingLogo(false);
    const saved = updateGuidedLogo();
    setLogoFeedback(saved ? { text: "Company logo removed." }
      : { text: "The company logo could not be removed from this browser.", error: true });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = updateGuidedProfile({
      firstName: formText(form, "first_name"),
      lastName: formText(form, "last_name"),
      companyName: formText(form, "company_name"),
    });
    setFeedback(saved ? "saved" : "failed");
  }

  function signOut() {
    if (setGuidedSignedIn(false)) latestLogo.current += 1;
    else setSignOutError(true);
  }

  return <main className={styles.page}>
    <section className={styles.profileCard + " " + editorStyles.identityCard} aria-label="Profile">
      <ProfileIdentity name={name || "Your profile"} role="Company Admin" assignment={details.companyName}
        companyAvatar={{ name: details.companyName.trim() || "Company", logo: registration.logo }} />
    </section>
    <form className="stack" method="post" onSubmit={save} onChange={event => {
      if (event.target instanceof HTMLInputElement && event.target.type !== "file") setFeedback(undefined);
    }}>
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
              {logo ? <Image src={logo} fill sizes="120px" alt="Company logo preview" unoptimized /> : <span>No logo</span>}
            </div>
            <div className={editorStyles.imageActions}>
              <label className={editorStyles.picker}>
                <span className="button button-secondary">{logo ? "Change company logo" : "Add company logo"}</span>
                <input className={editorStyles.fileInput} type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={selectLogo} aria-invalid={Boolean(logoFeedback?.error)} aria-describedby={logoFeedback?.error ? logoErrorId : undefined} />
              </label>
              {logo && <Button type="button" variant="ghost" onClick={removeLogo}>Remove company logo</Button>}
            </div>
          </div>
          {readingLogo && <p className="subtle" role="status">Preparing company logo…</p>}
          {logoFeedback && <p className={logoFeedback.error ? "field-error" : "notice notice-positive"}
            id={logoFeedback.error ? logoErrorId : undefined} role={logoFeedback.error ? "alert" : "status"}>{logoFeedback.text}</p>}
          <Field label="Company name"><input name="company_name" autoComplete="organization" defaultValue={details.companyName} maxLength={160} /></Field>
        </Card>
      </div>
      <div className="actions">
        <Button type="submit">Save changes</Button>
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
      <div className="actions"><Button variant="secondary" onClick={signOut}>Sign out</Button></div>
      {signOutError && <p className="notice notice-negative" role="alert">Could not sign out. Try again.</p>}
    </Card>
  </main>;
}

export function GuidedProfile() {
  const { registration } = useGuidedRegistration();

  return <GuidedCompanyShell>
    {registration && <GuidedProfileEditor key={registration.id} registration={registration} />}
  </GuidedCompanyShell>;
}
