"use client";

import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/password-field";
import { Button, Notice } from "@/components/ui";
import { AuthEmailField } from "./auth-fields";
import { setGuidedPassword, signInGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";
import { SignInOptions } from "./sign-in-options";

export function GuidedSignIn({ passwordUpdated }: { passwordUpdated: boolean }) {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const submitLock = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [setupId, setSetupId] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const passwordId = "guided-sign-in-password";

  useEffect(() => {
    if (attempt) document.getElementById(passwordId)?.focus();
  }, [attempt]);

  function failed(message: string) {
    setError(message);
    setSetupId(undefined);
    setPassword("");
    setConfirmation("");
    setAttempt(previous => previous + 1);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitLock.current || !password) return;
    setError(undefined);

    if (!registration) {
      failed("Open the browser where you created your account.");
      return;
    }

    if (setupId && password !== confirmation) {
      setError("Enter the same password twice.");
      return;
    }

    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") ?? "");
    const keepSignedIn = fields.has("keep_signed_in");

    submitLock.current = true;
    setPending(true);
    try {
      const result = setupId
        ? await setGuidedPassword({ email, password, keepSignedIn, expectedId: setupId, mode: "setup" })
        : await signInGuidedRegistration({ email, password, keepSignedIn });
      if (result === "signed-in") {
        setPassword("");
        setConfirmation("");
        router.replace("/app/projects");
      } else if (result === "setup-required") {
        setSetupId(registration.id);
      } else {
        failed(result === "credentials" ? "Check your email and password." : "This browser could not open the saved account. Try again.");
      }
    } finally {
      setPending(false);
      submitLock.current = false;
    }
  }

  return <form className="stack" method="post" onSubmit={signIn}>
    {passwordUpdated && !attempt && !error && <Notice title="Password saved" tone="positive">Sign in with your new password.</Notice>}
    {setupId && <Notice title="Confirm your password to finish setting up sign-in on this browser." />}
    {error && <Notice title={error} tone="negative" />}
    <AuthEmailField type="text" inputMode="email" autoCapitalize="none" spellCheck={false} required />
    <PasswordField key={attempt} id={passwordId} autoComplete="current-password" placeholder="Enter your password"
      value={password} onChange={event => setPassword(event.target.value)} showIcon required />
    {setupId && <PasswordField label="Confirm password" autoComplete="new-password" value={confirmation}
      onChange={event => setConfirmation(event.target.value)} showIcon required />}
    <SignInOptions />
    <Button type="submit" aria-busy={pending} disabled={!ready || pending}>
      {pending ? "Signing in…" : setupId ? "Save password and sign in" : "Sign in"}
    </Button>
  </form>;
}
