"use client";

import { useActionState, useState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import type { PaymentFormState } from "./saas-finance-actions";

export function PaymentForm({ action }: {
  action: (state: PaymentFormState, data: FormData) => Promise<PaymentFormState>;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [reference, setReference] = useState("");
  return <form action={submit} className="stack">
    {state.error && <Notice tone="negative" title={state.error} />}
    <div className="form-grid">
      <Field label="Amount paid excluding VAT (£)">
        <input name="amount" inputMode="decimal" value={amount} onChange={event => setAmount(event.currentTarget.value)} maxLength={16} required />
      </Field>
      <Field label="Payment date">
        <input name="date" type="date" value={paidOn} onChange={event => setPaidOn(event.currentTarget.value)} required />
      </Field>
      <Field label="Payment reference">
        <input name="reference" value={reference} onChange={event => setReference(event.currentTarget.value)} maxLength={150} required />
      </Field>
    </div>
    <div className="actions"><Button type="submit" disabled={pending}>{pending ? "Recording payment…" : "Record payment"}</Button></div>
  </form>;
}
