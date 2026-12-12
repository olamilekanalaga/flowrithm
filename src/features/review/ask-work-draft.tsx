"use client";

import { useState } from "react";
import { allocationGroups } from "./bulk-allocation-data";
import type { AskTable, AskWorkDraftMode } from "./ask-engine";
import styles from "./ask-review.module.css";

type DraftField = { label: string; type?: "date" | "number"; options?: string[]; required?: boolean; min?: number; step?: string };
const orders = allocationGroups.map(group => group.reference);
const assets = ["PL-014 · Roller", "CP-011 · Compacting plate"];

const drafts: Record<AskWorkDraftMode, { title: string; fields: DraftField[] }> = {
  "order-draft": { title: "Purchase order draft", fields: [
    { label: "Supplier" }, { label: "Material or service" }, { label: "Quantity", type: "number", min: 0.001, step: "0.001" },
    { label: "Unit", options: ["Loads", "Tonnes", "Units", "Service"] }, { label: "Expected arrival date", type: "date" },
  ] },
  "schedule-draft": { title: "Delivery schedule draft", fields: [
    { label: "Purchase order", options: orders }, { label: "Expected arrival date", type: "date" },
    { label: "Vehicle registration", required: false }, { label: "Driver name", required: false },
  ] },
  "hire-draft": { title: "Equipment hire draft", fields: [
    { label: "Supplier" }, { label: "Equipment" }, { label: "Agreed start date", type: "date" }, { label: "Hire reference" },
  ] },
  "offhire-draft": { title: "Off-hire request draft", fields: [
    { label: "Equipment", options: assets }, { label: "Requested off-hire date", type: "date" }, { label: "Supplier reference", required: false },
  ] },
  "payment-draft": { title: "Supplier payment draft", fields: [
    { label: "Invoice", options: ["INV-2118"] }, { label: "Amount (£)", type: "number", min: 0.01, step: "0.01" },
    { label: "Payment date", type: "date" }, { label: "Payment reference" },
  ] },
};

export function AskWorkDraft({ mode, prompt, onStage }: { mode: AskWorkDraftMode; prompt: string; onStage: (table: AskTable) => void }) {
  const [error, setError] = useState("");
  const { title, fields } = drafts[mode];
  const idHint = prompt.match(/\b(?:po|inv|pl|cp)-\d+\b/i)?.[0]?.toUpperCase();
  const dateHint = prompt.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? "";

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rows = fields.flatMap(field => {
      const value = form.get(field.label);
      return typeof value === "string" && value.trim() ? [[field.label, value.trim()]] : [];
    });
    if (fields.some(field => field.required !== false && !rows.some(([label]) => label === field.label))) {
      setError("Complete the required draft fields.");
      return;
    }
    if (mode === "payment-draft" && Number(form.get("Amount (£)")) > 12500) {
      setError("Enter an amount up to the recorded invoice subtotal of £12,500.");
      return;
    }
    onStage({ title, columns: ["Field", "Draft value"], rows });
  }
  return <form className={styles.draft} onSubmit={submit}>
    <h3>{title}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {mode === "payment-draft" && <p className={styles.status}>A payment record can only be confirmed after the invoice discrepancy is resolved.</p>}
    <div className={styles.formGrid}>
      {fields.map(field => <label key={field.label}>{field.label}
        {field.options ? <select name={field.label} required={field.required !== false}
          defaultValue={field.options.find(option => option === idHint || option.startsWith(idHint + " · ")) ?? ""}>
          <option value="">Select an option</option>
          {field.options.map(option => <option key={option}>{option}</option>)}
        </select> : <input name={field.label} type={field.type ?? "text"} min={field.min}
          step={field.step} maxLength={150} required={field.required !== false}
          defaultValue={field.type === "date" ? dateHint : undefined} />}
      </label>)}
    </div>
    <div className={styles.buttons}><button type="submit" className={styles.primary}>Save review draft</button></div>
  </form>;
}
