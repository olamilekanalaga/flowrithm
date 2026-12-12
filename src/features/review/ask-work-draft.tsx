"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import type { AskTable, AskWorkDraftMode } from "./ask-engine";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import {
  confirmWorkDraft, prepareWorkDraft, useReviewWorkSnapshot, workDraftDefinitions, workDraftOptionLabel, workDraftOptions, workPaymentStatus,
  workRecordDescription, workRecordTable, workRecordsForRole, type ReviewWorkRecord, type WorkDraftRole, type WorkDraftValues,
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
  const formId = useId();
  const records = useReviewWorkSnapshot();
  const definition = workDraftDefinitions[mode];
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ table: AskTable; values: WorkDraftValues } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [edit, setEdit] = useState<WorkDraftValues>({});
  const [relatedRecord, setRelatedRecord] = useState<string>();
  const refMatch = prompt.match(/\b(?:po-r|sched-r|hire-r|off-r|po|inv|pl|cp|g|ar)-\d+\b/i)?.[0]?.toUpperCase();
  const relatedOptions = mode === "exception-draft" ? workRecordsForRole(records, "procurement") : [];
  const matchedRecord = relatedOptions.find(record => record.id === refMatch);
  const selectedRecord = relatedRecord ?? matchedRecord?.id ?? "";
  const hints = explicitHints(prompt, mode);

  function makePreview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(definition.fields.map(row => [row.key, String(data.get(row.key) ?? "")]));
    if (mode === "exception-draft" && selectedRecord) values.reference = selectedRecord;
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
    <ReviewFactTable label={"Proposed " + definition.record.toLowerCase()} rows={[
      ...preview.table.rows.map(([label, value]) => ({ label, value })),
      { label: "Confirmation", value: <label><input type="checkbox" checked={confirmed}
        onChange={event => setConfirmed(event.target.checked)} /> I confirm this simulated action.</label> },
      { label: "Actions", value: <div className={styles.buttons}>
        <button type="button" className={styles.primary} onClick={apply} disabled={!confirmed}>Confirm action</button>
        <button type="button" className={styles.secondary} onClick={() => { setPreview(null); setError(""); }}>Edit draft</button>
        <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
      </div> },
    ]} />
  </section>;

  return <form className={styles.draft} onSubmit={makePreview}>
    <h3>{definition.title}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <ReviewFactTable label={definition.title + " fields"} rows={[
      ...(mode === "payment-draft" ? [{ label: "Payment requirement", value: "Verified matching balance" }] : []),
      ...(relatedOptions.length ? [{ label: "Saved review record", value: <select aria-label="Saved review record" value={selectedRecord}
        onChange={event => setRelatedRecord(event.target.value)}>
        <option value="">Enter a reference instead</option>
        {relatedOptions.map(record => <option key={record.id} value={record.id}>{workRecordDescription(record, records)}</option>)}
      </select> }] : []),
      ...definition.fields.map(input => {
        const allowed = workDraftOptions(input, records);
        const reference = allowed?.find(option => option === refMatch || option.startsWith(refMatch + " · ")) ?? "";
        const manualReference = input.key === "reference" && mode === "exception-draft";
        const remembered = edit[input.key] ?? hints[input.key] ?? (manualReference ? refMatch ?? "" : reference);
        const initial = manualReference && relatedOptions.some(record => record.id === remembered) ? "" : remembered;
        const inputId = formId + "-" + input.key;
        return { label: input.label, value: <>
          <label className="sr-only" htmlFor={inputId}>{input.label}</label>
          {allowed ? <select id={inputId} name={input.key} required={!input.optional} defaultValue={initial}>
            <option value="">Select an option</option>
            {allowed.map(option => <option key={option} value={option}>{workDraftOptionLabel(input, option, records)}</option>)}
          </select> : <input id={inputId} name={input.key} type={input.type ?? "text"} min={input.min} step={input.step}
            maxLength={150} required={!input.optional} disabled={manualReference && Boolean(selectedRecord)} defaultValue={initial} />}
        </> };
      }),
      { label: "Actions", value: <div className={styles.buttons}>
        <button type="submit" className={styles.primary}>Review draft</button>
        <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
      </div> },
    ]} />
  </form>;
}

export function ReviewConfirmedWork({ role }: { role: WorkDraftRole }) {
  const snapshot = useReviewWorkSnapshot();
  const work = workRecordsForRole(snapshot, role);
  return <>
    {role === "finance" && <Card title="Supplier payment records">
      <ReviewMatrix label="Supplier payment status" columns={["Invoice value", "Recorded paid", "Status", "Invoice reference", "Order and receipt references"]}
        rows={workPaymentStatus(snapshot).map(row => [row.invoiced, row.paid,
          <Badge key={row.reference} tone={row.discrepancy ? "warning" : "neutral"}>{row.status}</Badge>, row.reference, row.order + " · " + row.receipt])} />
    </Card>}
    {!!work.length && <Card title="Confirmed review records">
      <ReviewMatrix label="Confirmed review records" columns={["Record", "Details"]} rows={work.map(record => {
        const summary = workRecordTable(record, snapshot);
        const description = workRecordDescription(record, snapshot);
        return [<span key={record.id} id={record.id}>{description}</span>, <details key={record.id + "-details"}>
          <summary aria-label={`View ${description}`}>View record</summary>
          <ReviewFactTable label={description + " fields"} rows={summary.rows.map(([label, value]) => ({ label, value }))} />
        </details>];
      })} />
      <ReviewFactTable label="Review record actions" rows={[
        { label: "Ask Flowgrithm", value: <Link href={`/review?role=${role}&view=ask`}>Open Ask Flowgrithm</Link> },
      ]} />
    </Card>}
  </>;
}
