"use client";

import { useActionState, useEffect, useRef } from "react";
import { PasswordField } from "@/components/password-field";
import { Field, Notice } from "@/components/ui";
import { signIn, type SignInState } from "@/lib/saas/auth-actions";
import { authPath } from "@/lib/saas/forms";
import { SignInSubmit } from "./sign-in-submit";

const messages = {
  configuration: "Authentication is awaiting configuration.",
  credentials: "Check your email and password.",
  unverified: "Verify your email before signing in.",
  link: "This link has expired or is invalid.",
};

const initialState: SignInState = { email: "", attempt: 0 };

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
    <Field label="Email">
      <input name="email" type="email" autoComplete="email" defaultValue={state.email} maxLength={254} required />
    </Field>
    <PasswordField key={state.attempt} name="password" autoComplete="current-password" required />
    <SignInSubmit disabled={!configured} />
  </form>;
}
