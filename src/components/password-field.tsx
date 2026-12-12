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
        onClick={() => setVisible(current => !current)}>
        {visible ? "Hide password" : "Show password"}
      </button>
    </div>
  </div>;
}
