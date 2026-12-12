"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import styles from "./password-field.module.css";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label?: string;
  hint?: string;
  showIcon?: boolean;
};

export function PasswordField({
  id, label = "Password", hint, showIcon, className, disabled, "aria-describedby": describedBy, ...inputProps
}: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  const hintId = hint ? `${inputId}-hint` : undefined;
  const description = [describedBy, hintId].filter(Boolean).join(" ") || undefined;

  return <div className="field">
    <label htmlFor={inputId}>{label}</label>
    <div className={`${styles.control} ${showIcon ? styles.withIcon : ""}`}>
      {showIcon && <svg className={styles.lock} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
      </svg>}
      <input {...inputProps} id={inputId} className={className ? `${styles.input} ${className}` : styles.input}
        type={visible ? "text" : "password"} aria-describedby={description} disabled={disabled} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className={styles.toggle} aria-controls={inputId} disabled={disabled}
        aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(current => !current)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {visible ? <>
            <path d="M10.7 5.1A10.7 10.7 0 0 1 22 12a10.7 10.7 0 0 1-1.5 2.8M17.5 17.5A10.7 10.7 0 0 1 2 12a10.7 10.7 0 0 1 4.5-5.5" />
            <path d="M14.1 14.1a3 3 0 0 1-4.2-4.2M3 3l18 18" />
          </> : <>
            <path d="M2 12a10.7 10.7 0 0 1 20 0 10.7 10.7 0 0 1-20 0Z" />
            <circle cx="12" cy="12" r="3" />
          </>}
        </svg>
      </button>
    </div>
    {hint && <small id={hintId}>{hint}</small>}
  </div>;
}
