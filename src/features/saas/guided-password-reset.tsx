"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { PasswordField } from "@/components/password-field";
import { Button, Notice } from "@/components/ui";
import { AuthEmailField } from "./auth-fields";
import { readGuidedPassword } from "./guided-credentials";
import { setGuidedPassword, useGuidedRegistration } from "./guided-registration-store";

export function GuidedPasswordReset() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const submitLock = useRef(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitLock.current) return;
    const form = event.currentTarget;
    const password = readGuidedPassword(form, "guided-reset-password");
    if (!password) return;

    if (!registration) {
      setError("Open the browser where you created your account.");
      return;
    }
    if (password !== readGuidedPassword(form, "guided-reset-confirmation")) {
      setError("Enter the same password twice.");
      return;
    }
    const email = String(new FormData(form).get("email") ?? "");
    setError(undefined);
    submitLock.current = true;
    setPending(true);
    try {
      const result = await setGuidedPassword({ email, password, keepSignedIn: false, expectedId: registration.id, mode: "reset" });
      if (result === "saved") {
        router.replace("/login?password=updated");
      } else {
        setError(result === "credentials" ? "Check the email you used to register." : "This browser could not save the password. Try again.");
      }
    } finally {
      setPending(false);
      submitLock.current = false;
    }
  }

  return <form className="stack" method="post" onSubmit={savePassword}>
    {error && <Notice title={error} tone="negative" />}
    <AuthEmailField type="text" inputMode="email" autoCapitalize="none" spellCheck={false} required />
    <PasswordField id="guided-reset-password" label="New password" autoComplete="new-password" showIcon required />
    <PasswordField id="guided-reset-confirmation" label="Confirm password" autoComplete="new-password" showIcon required />
    <Button type="submit" aria-busy={pending} disabled={!ready || pending}>{pending ? "Saving…" : "Save password"}</Button>
  </form>;
}
