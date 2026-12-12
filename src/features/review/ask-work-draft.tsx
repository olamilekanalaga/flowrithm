"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import type { AskTable, AskWorkDraftMode } from "./ask-engine";
import {
  confirmWorkDraft, prepareWorkDraft, useReviewWorkSnapshot, workDraftDefinitions, workDraftOptions, workPaymentStatus,
  workRecordTable, workRecordsForRole, type ReviewWorkRecord, type WorkDraftRole, type WorkDraftValues,
} from "./ask-work-data";
import styles from "./ask-review.module.css";

type WorkDraftProps = {
  mode: AskWorkDraftMode; role: WorkDraftRole; requestId: string; prompt: string;
  onStage: (table: AskTable, record: ReviewWorkRecord) => void; onCancel: () => void;
};

function explicitHints(prompt: string, mode: AskWorkDraftMode): WorkDraftValues {
  const iso = prompt.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  const uk = prompt.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  const written = prompt.match(/\b(\d{1,2}) (Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{4})\b/i);
  const month = written ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(written[2].slice(0, 3).toLowerCase()) + 1 : 0;
  const dateHint = iso ?? (uk ? uk[3] + "-" + uk[2].padStart(2, "0") + "-" + uk[1].padStart(2, "0")
    : written && month > 0 ? written[3] + "-" + String(month).padStart(2, "0") + "-" + written[1].padStart(2, "0") : "");
  const qty = prompt.match(/\b(\d+(?:\.\d{1,3})?) (tonnes?|loads?|units?)\b/i);
  const amount = prompt.match(/£\s*([\d,]+(?:\.\d{1,2})?)/)?.[1]?.replaceAll(",", "") ?? "";
  if (mode === "payment-draft") return { paymentDate: dateHint, amount };
  if (mode === "schedule-draft") return { expected: dateHint, quantity: qty?.[1] ?? "" };
  if (mode === "hire-draft") return { start: dateHint, rate: amount };
  if (mode === "offhire-draft") return { requested: dateHint };
  if (mode !== "order-draft" || !qty) return { expected: dateHint };
  const unit = qty[2].toLowerCase();
  const description = prompt.match(/\b(?:tonnes?|loads?|units?) of (.+?)(?=\s+(?:from|for|at|on|due)\b|[.!?]|$)/i)?.[1]?.trim();
  return { expected: dateHint, quantity: qty[1], unit: unit.startsWith("tonne") ? "Tonnes" : unit.startsWith("load") ? "Loads" : "Units", material: description ?? "" };
}

export function AskWorkDraft({ mode, role, requestId, prompt, onStage, onCancel }: WorkDraftProps) {
  const records = useReviewWorkSnapshot();
  const definition = workDraftDefinitions[mode];
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ table: AskTable; values: WorkDraftValues } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [edit, setEdit] = useState<WorkDraftValues>({});
  const refMatch = prompt.match(/\b(?:po-r|sched-r|hire-r|po|inv|pl|cp|g|ar)-\d+\b/i)?.[0]?.toUpperCase();
  const hints = explicitHints(prompt, mode);

  function makePreview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(definition.fields.map(row => [row.key, String(data.get(row.key) ?? "")]));
    const result = prepareWorkDraft(role, mode, values);
    setEdit(values);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    setConfirmed(false);
    setPreview(result);
  }

  function apply() {
    if (!preview || !confirmed) return;
    const result = confirmWorkDraft(role, mode, requestId, preview.values, confirmed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError("");
    onStage(result.table, result.record);
  }

  if (preview) return <section className={styles.draft} aria-label="Review proposed action">
    <h3>Review {definition.record.toLowerCase()}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <dl className={styles.formGrid}>{preview.table.rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I confirm this simulated action.</label>
    <div className={styles.buttons}>
      <button type="button" className={styles.primary} onClick={apply} disabled={!confirmed}>Confirm action</button>
      <button type="button" className={styles.secondary} onClick={() => { setPreview(null); setError(""); }}>Edit draft</button>
      <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
    </div>
  </section>;

  return <form className={styles.draft} onSubmit={makePreview}>
    <h3>{definition.title}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {mode === "payment-draft" && <p className={styles.status}>A verified matching balance is required to record a payment.</p>}
    <div className={styles.formGrid}>
      {definition.fields.map(input => {
        const allowed = workDraftOptions(input, records);
        const reference = allowed?.find(option => option === refMatch || option.startsWith(refMatch + " · ")) ?? "";
        const initial = edit[input.key] ?? hints[input.key] ?? (input.key === "reference" ? refMatch ?? "" : reference);
        return <label key={input.key}>{input.label}
          {allowed ? <select aria-label={input.label} name={input.key} required={!input.optional} defaultValue={initial}>
            <option value="">Select an option</option>
            {allowed.map(option => <option key={option}>{option}</option>)}
          </select> : <input name={input.key} type={input.type ?? "text"} min={input.min} step={input.step}
            maxLength={150} required={!input.optional} defaultValue={initial} />}
        </label>;
      })}
    </div>
    <div className={styles.buttons}>
      <button type="submit" className={styles.primary}>Review draft</button>
      <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

export function ReviewConfirmedWork({ role }: { role: WorkDraftRole }) {
  const snapshot = useReviewWorkSnapshot();
  const work = workRecordsForRole(snapshot, role);
  return <>
    {role === "finance" && <Card title="Supplier payment records">
      <div className="table-scroll" role="region" aria-label="Supplier payment status" tabIndex={0}>
        <table aria-label="Supplier payment status">
          <thead><tr><th scope="col">Invoice</th><th scope="col">Order and receipt</th><th scope="col">Invoice value</th><th scope="col">Recorded paid</th><th scope="col">Status</th></tr></thead>
          <tbody>{workPaymentStatus(snapshot).map(row => <tr key={row.reference}>
            <th scope="row">{row.reference}</th><td>{row.order} · {row.receipt}</td><td>{row.invoiced}</td><td>{row.paid}</td>
            <td><Badge tone={row.discrepancy ? "warning" : "neutral"}>{row.status}</Badge></td>
          </tr>)}</tbody>
        </table>
      </div>
    </Card>}
    {!!work.length && <Card title="Confirmed review records">
      <div className="stack">{work.map(record => {
        const summary = workRecordTable(record);
        return <details key={record.id} id={record.id} className={styles.draft}>
          <summary>{record.id} · {summary.title}</summary>
          <dl className={styles.formGrid}>{summary.rows.slice(1).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </details>;
      })}</div>
      <Link href={`/review?role=${role}&view=ask`}>Open Ask Flowgrithm</Link>
    </Card>}
  </>;
}
