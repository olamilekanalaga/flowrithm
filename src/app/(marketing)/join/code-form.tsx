"use client";

import { useEffect, useRef } from "react";
import { enterProjectInvitation } from "@/lib/saas/auth-actions";
import { isInvitation } from "@/lib/saas/forms";
import styles from "../marketing.module.css";

export function InvitationLinkReader() {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function acceptLink() {
      const code = window.location.hash.slice(1);
      if (!isInvitation(code) || !input.current || !form.current) return;
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      input.current.value = code;
      form.current.requestSubmit();
    }

    acceptLink();
    window.addEventListener("hashchange", acceptLink);
    return () => window.removeEventListener("hashchange", acceptLink);
  }, []);

  return <form ref={form} action={enterProjectInvitation} hidden><input ref={input} name="invitation" type="hidden" /></form>;
}

export function InvitationCodeForm() {
  return (
    <form action={enterProjectInvitation} className={styles.form}>
      <label className={styles.formField}>
        Invitation code or link
        <input name="invitation" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={500} required />
      </label>
      <button className={`${styles.button} ${styles.buttonPrimary}`}>Continue</button>
    </form>
  );
}
