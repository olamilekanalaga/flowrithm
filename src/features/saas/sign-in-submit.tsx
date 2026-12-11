"use client";

import { useFormStatus } from "react-dom";
import { BrandedSplash } from "./branded-splash";

export function SignInSubmit({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();

  return <>
    <button type="submit" className="button button-primary" disabled={disabled || pending}>Sign in</button>
    {pending && <BrandedSplash overlay />}
  </>;
}
