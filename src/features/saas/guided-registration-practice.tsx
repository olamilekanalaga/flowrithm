"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { prepareCompanyLogo } from "@/lib/saas/prepare-company-logo";
import { saveGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";
import { ReviewRegistrationFields } from "./review-registration-fields";

export function GuidedRegistrationPractice() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const [logo, setLogo] = useState<string>();
  const [logoError, setLogoError] = useState<string>();
  const [readingLogo, setReadingLogo] = useState(false);
  const logoRequest = useRef(0);
  const [nameError, setNameError] = useState(false);

  const next = registration ? registration.signedOut ? "/login" : "/app/projects" : null;
  useEffect(() => {
    if (ready && next) router.replace(next);
  }, [next, ready, router]);

  async function changeLogo(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    const request = ++logoRequest.current;
    setLogoError(undefined);
    setReadingLogo(true);
    try {
      const prepared = await prepareCompanyLogo(file);
      if (logoRequest.current === request) setLogo(prepared);
    } catch {
      if (logoRequest.current === request) setLogoError("The company logo could not be opened. Choose another image.");
    } finally {
      if (logoRequest.current === request) setReadingLogo(false);
    }
  }

  function removeLogo() {
    logoRequest.current += 1;
    setLogo(undefined);
    setLogoError(undefined);
    setReadingLogo(false);
  }

  function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || registration || readingLogo) return;
    const fields = new FormData(event.currentTarget);
    if (!String(fields.get("firstName") ?? "").trim() || !String(fields.get("lastName") ?? "").trim()) {
      setNameError(true);
      return;
    }
    saveGuidedRegistration(fields, logo);
  }

  if (!ready || next) return <p className="subtle" role="status">Loading…</p>;

  return <form className="stack" method="post" onSubmit={saveRegistration} onChange={() => setNameError(false)}>
    {nameError && <p className="field-error" role="alert">Enter your first and last names.</p>}
    <ReviewRegistrationFields
      values={{}}
      logo={logo}
      logoError={logoError}
      onLogoChange={changeLogo}
      onLogoRemove={removeLogo}
    />
    <button className="button button-primary" disabled={readingLogo}>Create account</button>
  </form>;
}
