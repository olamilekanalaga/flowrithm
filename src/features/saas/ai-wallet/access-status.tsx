"use client";

import { useActionState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, DetailList, Notice } from "@/components/ui";
import type { EmployeeAccessActionState, EmployeeAccessRequest } from "./model";

const requestTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

function displayTime(value: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? requestTime.format(date) : "—";
}

export function EmployeeAccessStatus({ request, requestAccess, approvalRequired, spendingLimit, restoredAccess }: {
  request: EmployeeAccessRequest | null;
  requestAccess: () => Promise<EmployeeAccessActionState>;
  approvalRequired: boolean;
  spendingLimit?: boolean;
  restoredAccess: boolean;
}) {
  const router = useRouter();
  const [state, submit, submitting] = useActionState(async () => requestAccess(), {} as EmployeeAccessActionState);
  const [checking, refresh] = useTransition();
  const current = request && (!state.request || request.requested_at > state.request.requested_at
    || request.id === state.request.id && request.status === "restored") ? request : state.request;
  const pending = current?.status === "pending";
  const restored = current?.status === "restored" && restoredAccess;

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [pending, router]);

  if (!approvalRequired && !pending && !restored && !state.error) return null;
  return <div className="stack" aria-live="polite">
    {(approvalRequired || pending) && <Notice title="Awaiting administrator approval" tone="warning">
      {spendingLimit ? "Your approved AI spending limit has been reached. Request additional AI access from your company administrator to continue."
        : "Your company's AI allowance has been exhausted. Request additional AI access from your company administrator to continue."}
    </Notice>}
    {restored && <Notice title="AI access restored" tone="positive" />}
    {current && (pending || restored) && <DetailList label="AI access request" items={[
      { label: "Status", value: pending ? "Pending approval" : "Restored" },
      { label: "Requested", value: displayTime(current.requested_at) },
      ...(restored ? [{ label: "Restored", value: displayTime(current.restored_at) }] : []),
    ]} />}
    {state.error && <Notice title={state.error} tone="negative" />}
    {(approvalRequired || pending) && <div className="actions">
      {pending ? <Button variant="secondary" disabled={checking} onClick={() => refresh(() => router.refresh())}>Check approval status</Button>
        : <form action={submit}><Button type="submit" disabled={submitting}>
          {submitting ? "Requesting access" : "Request AI Access"}
        </Button></form>}
    </div>}
  </div>;
}
