"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import styles from "./password-field.module.css";

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: string };

export function PasswordField({ id, label = "Password", className, disabled, ...inputProps }: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);

  return <div className="field">
    <label htmlFor={inputId}>{label}</label>
    <div className={styles.control}>
      <input {...inputProps} id={inputId} className={className ? `${styles.input} ${className}` : styles.input}
        type={visible ? "text" : "password"} disabled={disabled} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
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
  </div>;
}
