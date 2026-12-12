import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <p className={styles.eyebrow}>Review draft</p>
        <h1>Terms</h1>
        <p className={styles.lede}>Proposed terms for using the Flowgrithm website and workspace.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>Accounts and access</h2>
          <p>Register a company only if you are authorised to represent it. Keep your sign-in details secure and use only the project permissions assigned to you.</p>
        </section>
        <section>
          <h2>Use of project records</h2>
          <p>Enter information you are authorised to share. Review operational and financial records for accuracy before relying on them. Follow site rules and instructions from authorised site personnel.</p>
        </section>
        <section>
          <h2>Subscriptions</h2>
          <p>Project subscriptions are managed through the registered company account. For questions about an account or subscription, <Link href="/contact">contact Flowgrithm</Link>.</p>
        </section>
        <section>
          <h2>Optional Ask Flowgrithm</h2>
          <p>Your company may choose an AI upgrade for individual projects. Its price, allowance and renewal terms will be set out before activation. Manual workflows remain available under Core. Check proposals before confirming operational or financial actions.</p>
          <p>The customer data-processing agreement will cover conversation processing, authorised support and AI providers. See the <Link href="/privacy">draft privacy notice</Link>.</p>
        </section>
        <p className={styles.notice}>Final provider details, subscription terms, cancellations, refunds and other commercial terms will be confirmed before paid service launches.</p>
      </div>
    </div>
  );
}
