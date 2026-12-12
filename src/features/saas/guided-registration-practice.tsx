"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui";
import { prepareCompanyLogo } from "@/lib/saas/prepare-company-logo";
import { readGuidedPassword } from "./guided-credentials";
import { saveGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";
import { ReviewRegistrationFields } from "./review-registration-fields";

export function GuidedRegistrationPractice() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const [logo, setLogo] = useState<string>();
  const [logoError, setLogoError] = useState<string>();
  const [readingLogo, setReadingLogo] = useState(false);
  const logoRequest = useRef(0);
  const submitLock = useRef(false);
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);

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

  async function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || registration || readingLogo || submitLock.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (!String(fields.get("firstName") ?? "").trim() || !String(fields.get("lastName") ?? "").trim()) {
      setFormError("Enter your first and last names.");
      return;
    }
    if (!String(fields.get("email") ?? "").trim()) {
      setFormError("Enter your email address.");
      return;
    }
    const password = readGuidedPassword(form, "guided-registration-password");
    if (!password || password !== readGuidedPassword(form, "guided-registration-confirmation")) {
      setFormError("Enter the same password twice.");
      return;
    }

    // The password controls have no HTML names, so only this local handler can read them.
    fields.set("password", password);
    submitLock.current = true;
    setPending(true);
    try {
      const result = await saveGuidedRegistration(fields, logo);
      if (result === "exists") {
        router.replace("/login");
      } else if (result !== "saved") {
        setFormError("This browser could not save your account. Try again.");
      }
    } finally {
      setPending(false);
      submitLock.current = false;
    }
  }

  if (!ready || next) return <p className="subtle" role="status">Loading…</p>;

  return <form className="stack" method="post" onSubmit={saveRegistration} onChange={() => setFormError(undefined)}>
    {formError && <p className="field-error" role="alert">{formError}</p>}
    <ReviewRegistrationFields
      values={{}}
      logo={logo}
      logoError={logoError}
      onLogoChange={changeLogo}
      onLogoRemove={removeLogo}
      passwords={<>
        <PasswordField id="guided-registration-password" autoComplete="new-password" showIcon required />
        <PasswordField id="guided-registration-confirmation" label="Confirm password" autoComplete="new-password" showIcon required />
      </>}
    />
    <Button type="submit" aria-busy={pending} disabled={readingLogo || pending}>{pending ? "Creating account…" : "Create account"}</Button>
  </form>;
}
