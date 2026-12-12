import type { Metadata } from "next";
import Link from "next/link";
import { continueWithInvitation } from "../enquiry-actions";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Join a project" };

export default async function JoinProjectPage({
  searchParams,
}: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <div className={styles.pageShell}>
    <header className={styles.pageIntro}>
      <h1>Join a project</h1>
      <p className={styles.lede}>Use the invitation link or code your project manager shared with you.</p>
    </header>
    <section className={styles.section}>
      <form action={continueWithInvitation} className={styles.form}>
        {error === "invitation" && <p role="alert" className={styles.notice}>Check the invitation link or code and try again.</p>}
        <div className={styles.formField}>
          <label htmlFor="project-invitation">Invitation link or code</label>
          <input id="project-invitation" name="invitation" type="text" required maxLength={500}
            autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </div>
        <div><button type="submit" className={styles.button + " " + styles.buttonPrimary}>Continue</button></div>
        <p className={styles.inlineLinks}>Already have access? <Link href="/login">Sign in</Link></p>
      </form>
    </section>
  </div>;
}
