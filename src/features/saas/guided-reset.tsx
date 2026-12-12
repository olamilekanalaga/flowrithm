"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Notice } from "@/components/ui";
import { removeGuidedProjectRecords } from "./guided-project-store";
import { resetGuidedRegistration, useGuidedRegistration } from "./guided-registration-store";

export function GuidedReset() {
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const [error, setError] = useState(false);
  const accountId = registration?.id;

  useEffect(() => {
    if (ready && !accountId) router.replace("/register");
  }, [accountId, ready, router]);

  function deleteWorkspace() {
    if (!accountId) return;
    try {
      if (!resetGuidedRegistration(accountId, removeGuidedProjectRecords)) setError(true);
    } catch {
      setError(true);
    }
  }

  if (!ready || !registration) return <p className="subtle" role="status">Loading…</p>;

  return <div className="stack">
    <Notice title={registration.details.companyName.trim() || "Saved test company"} tone="warning">
      This permanently deletes the saved test account, company, projects and invitation records from this browser.
    </Notice>
    {error && <Notice title="This browser could not reset the test workspace. Try again." tone="negative" />}
    <div className="actions">
      <Link className="button button-secondary" href="/login">Cancel</Link>
      <Button onClick={deleteWorkspace}>Delete test workspace</Button>
    </div>
  </div>;
}
