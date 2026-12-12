import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "About",
  description: "Flowgrithm connects construction delivery records from procurement to finance.",
};

export default function AboutPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <h1>About Flowgrithm</h1>
        <p className={styles.lede}>Flowgrithm is a construction operations workspace for teams that need to trace what they ordered, what arrived and what they paid.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>From the order to the invoice</h2>
          <p>Procurement, traffic marshals, site supervisors and finance each record a different part of a delivery. Flowgrithm connects those records so colleagues can follow the same order and see where a difference first appeared.</p>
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
