import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <p className={styles.eyebrow}>Review draft</p>
        <h1>Privacy</h1>
        <p className={styles.lede}>How Flowgrithm uses information submitted through this website and the workspace.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>Website enquiries</h2>
          <p>When you contact Flowgrithm or request a demo, we use the details you provide to review and respond to your enquiry.</p>
        </section>
        <section>
          <h2>Workspace information</h2>
          <p>Flowgrithm uses account details to verify sign-in and manage access. Company and project records support the construction workflows your organisation uses. Project access depends on the roles your organisation approves.</p>
        </section>
        <section>
          <h2>Privacy enquiries</h2>
          <p>Use the <Link href="/contact">contact form</Link> to ask about your personal information. Avoid including sensitive information in a website enquiry.</p>
        </section>
        <p className={styles.notice}>The final notice will confirm the legal provider, retention periods, hosting and service providers, and how to exercise privacy rights.</p>
      </div>
    </div>
  );
}
