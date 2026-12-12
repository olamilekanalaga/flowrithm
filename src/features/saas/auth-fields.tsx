import type { ComponentProps } from "react";
import { Field } from "@/components/ui";
import styles from "./auth-screen.module.css";

export function AuthEmailField({ label = "Email", placeholder = "Enter your email", ...props }: ComponentProps<"input"> & { label?: string }) {
  return <Field label={label}>
    <span className={styles.emailControl}>
      <svg className={styles.emailIcon} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
      <input name="email" type="email" autoComplete="email" maxLength={254} placeholder={placeholder} {...props} />
    </span>
  </Field>;
}
