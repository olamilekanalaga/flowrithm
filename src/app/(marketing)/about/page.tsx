import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "About",
  description: "Flowgrithm grew out of practical construction site experience and connects logistics records to finance.",
};

export default function AboutPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <h1>About Flowgrithm</h1>
        <p className={styles.lede}>Flowgrithm grew out of practical construction site experience. Valuable details about what was ordered, delivered or hired often stay in conversations, on paper or in separate systems.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>From the order to the invoice</h2>
          <p>Procurement, site management, traffic marshals and finance each record a different part of the same job. Connected records help teams trace delays, follow equipment from arrival to collection and explain differences between receipts and invoices.</p>
        </section>
        <section>
          <h2>Organised around projects</h2>
          <p>Companies manage their own projects. Each project has its own records and approved team, and authorised company managers can review activity across their projects.</p>
        </section>
      </div>
      <div className={styles.actions}>
        <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/book-demo">Book a demo</Link>
        <Link className={`${styles.button} ${styles.buttonSecondary}`} href="/contact">Contact us</Link>
      </div>
    </div>
  );
}
