"use client";

import Link from "next/link";
import { useActionState, useId, useState, type ChangeEvent } from "react";
import { submitEnquiry } from "./enquiry-actions";
import { enquiryFields, type EnquiryFieldName, type EnquiryKind, type EnquiryState } from "./enquiry-fields";
import marketing from "./marketing.module.css";
import styles from "./website-forms.module.css";

const initialState: EnquiryState = { status: "idle" };

export function EnquiryForm({
  kind, ready, earliestDate,
}: { kind: EnquiryKind; ready: boolean; earliestDate?: string }) {
  const [status, action, pending] = useActionState(submitEnquiry.bind(null, kind), initialState);
  const [values, setValues] = useState<Partial<Record<EnquiryFieldName, string>>>({});
  const baseId = useId();

  if (status.status === "success") return <div className={marketing.notice} role="status">
    <h2>{kind === "demo" ? "Demo request received" : "Message received"}</h2>
    <p>Thank you. We’ll reply to the email address you provided.</p>
  </div>;

  return <form action={action} className={marketing.form}>
    {!ready && <p className={marketing.notice} role="status">Enquiry submissions are unavailable in this preview.</p>}
    {status.message && <p className={marketing.notice} role="alert">{status.message}</p>}
    <div className={styles.fields}>
      {enquiryFields[kind].map(field => {
        const id = baseId + "-" + field.name;
        const error = status.fields?.[field.name];
        const inputProps = {
          id,
          name: field.name,
          minLength: field.minLength,
          maxLength: field.maxLength,
          autoComplete: field.autoComplete,
          required: field.required,
          value: values[field.name] ?? "",
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error ? id + "-error" : undefined,
          onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            const value = event.target.value;
            setValues(previous => ({ ...previous, [field.name]: value }));
          },
        };
        return <div key={field.name} className={marketing.formField + (field.type === "textarea" ? " " + styles.fullWidth : "")}>
          <label htmlFor={id}>{field.label}{!field.required && <span className={styles.optional}> · optional</span>}</label>
          {field.type === "textarea"
            ? <textarea {...inputProps} rows={5} />
            : <input {...inputProps} type={field.type ?? "text"} min={field.type === "date" ? earliestDate : undefined} />}
          {error && <small id={id + "-error"} className={styles.error}>{error}</small>}
        </div>;
      })}
    </div>
    <div aria-hidden="true" className={styles.trap}>
      <label htmlFor={baseId + "-website"}>Website</label>
      <input type="text" name="website" id={baseId + "-website"} tabIndex={-1} autoComplete="off" />
    </div>
    <p className={styles.formPrivacy}>We’ll use your details to respond to this enquiry. <Link href="/privacy">Privacy notice</Link></p>
    <div>
      <button className={marketing.button + " " + marketing.buttonPrimary} type="submit" disabled={!ready || pending}>
        {pending ? "Sending…" : kind === "demo" ? "Request a demo" : "Send message"}
      </button>
    </div>
  </form>;
}
