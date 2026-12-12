"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { PasswordField } from "@/components/password-field";
import { Button, Notice } from "@/components/ui";
import { AuthEmailField } from "./auth-fields";
import { setGuidedPassword, useGuidedRegistration } from "./guided-registration-store";

export function GuidedPasswordReset() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const submitLock = useRef(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitLock.current || !password) return;

    if (!registration) {
      setError("Open the browser where you created your account.");
      return;
    }
    if (password !== confirmation) {
      setError("Enter the same password twice.");
      return;
    }
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setError(undefined);
    submitLock.current = true;
    setPending(true);
    try {
      const result = await setGuidedPassword({ email, password, keepSignedIn: false, expectedId: registration.id, mode: "reset" });
      if (result === "saved") {
        setPassword("");
        setConfirmation("");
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
    <PasswordField label="New password" autoComplete="new-password" value={password}
      onChange={event => setPassword(event.target.value)} showIcon required />
    <PasswordField label="Confirm password" autoComplete="new-password" value={confirmation}
      onChange={event => setConfirmation(event.target.value)} showIcon required />
    <Button type="submit" aria-busy={pending} disabled={!ready || pending}>{pending ? "Saving…" : "Save password"}</Button>
  </form>;
}
