"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { PasswordField } from "@/components/password-field";
import { Notice } from "@/components/ui";
import { signIn, type SignInState } from "@/lib/saas/auth-actions";
import { authPath } from "@/lib/saas/forms";
import { AuthEmailField } from "./auth-fields";
import { AuthSubmit } from "./auth-submit";
import styles from "./auth-screen.module.css";

const messages = {
  configuration: "Authentication is awaiting configuration.",
  credentials: "Check your email and password.",
  unverified: "Verify your email before signing in.",
  link: "This link has expired or is invalid.",
};

const initialState: SignInState = { email: "", attempt: 0, keepSignedIn: true };

export function SignInForm({ next, configured, initialError }: {
  next: string;
  configured: boolean;
  initialError?: string;
}) {
  const [state, action] = useActionState(signIn, initialState, authPath("/login", { next }));
  const form = useRef<HTMLFormElement>(null);
  const error = configured ? state.error ?? initialError : "configuration";
  const message = error && Object.hasOwn(messages, error) ? messages[error as keyof typeof messages] : undefined;

  useEffect(() => {
    if (state.error) form.current?.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
  }, [state]);

  return <form ref={form} action={action} className="stack">
    {message && <Notice title={message} tone="negative" />}
    <input type="hidden" name="next" value={next} />
    <AuthEmailField defaultValue={state.email} required />
    <PasswordField key={state.attempt} name="password" autoComplete="current-password" placeholder="Enter your password" showIcon required />
    <div className={styles.options}>
      <label className={styles.remember}>
        <input name="keep_signed_in" type="checkbox" defaultChecked={state.keepSignedIn} />
        Keep me signed in
      </label>
      <Link href="/forgot-password">Forgot your password?</Link>
    </div>
    <AuthSubmit disabled={!configured} pendingLabel="Signing in…">Sign in</AuthSubmit>
  </form>;
}
