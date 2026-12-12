"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { setGuidedSignedIn, useGuidedRegistration } from "./guided-registration-store";

export function GuidedSignIn() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const [error, setError] = useState(false);

  function continueToWorkspace() {
    if (setGuidedSignedIn(true)) {
      router.replace("/app/projects");
    } else {
      setError(true);
    }
  }

  if (!ready) return <p className="subtle" role="status">Loading…</p>;

  if (!registration) return <div className="stack">
    <p>No test account is saved in this browser.</p>
    <div className="actions"><Link className="button button-primary" href="/register">Create account</Link></div>
  </div>;

  const { companyName, firstName, lastName, email } = registration.details;
  const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");

  return <div className="stack">
    <div className="notice">
      <strong>{companyName.trim() || "Company"}</strong>
      {name && <div>{name}</div>}
      {email && <div>{email}</div>}
      <p className="subtle">Saved in this browser.</p>
    </div>
    {error && <Notice title="This browser could not open the saved account." tone="negative" />}
    <div className="actions"><Button onClick={continueToWorkspace}>Continue to workspace</Button></div>
  </div>;
}
