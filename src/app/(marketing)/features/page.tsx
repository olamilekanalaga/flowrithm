import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { FeatureCard, features, MarketingDemoPanel } from "../product-content";
import { ReconciliationReportPreview } from "../report-miniature";
import styles from "../marketing.module.css";
import screenshot from "./feature-screenshot.module.css";

export const metadata: Metadata = {
  title: "Features",
  description: "Explore Flowgrithm orders, gate operations, equipment hire, visitors, invoice reconciliation and project reporting.",
};

export default function FeaturesPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <h1>Features</h1>
        <p className={styles.lede}>Manage orders, vehicle movements, equipment hire and supplier invoices in one project workspace.</p>
      </header>
      <div className={styles.cardGrid}>
        {features.map((feature) => <FeatureCard key={feature.title} feature={feature} heading="h2" />)}
      </div>
      <figure className={screenshot.figure}>
        <a
          className={screenshot.preview}
          href="/product/gate-logistics-review.webp"
          aria-label="Open full-size Gate and logistics screenshot"
        >
          <Image
            src="/product/gate-logistics-review.webp"
            alt="Flowgrithm Gate and logistics screen with two expected aggregate deliveries and one vehicle on site."
            width={1224}
            height={590}
            unoptimized
          />
        </a>
        <figcaption className={screenshot.caption}>Gate and logistics · Fictional project data</figcaption>
      </figure>
      <ReconciliationReportPreview />
      {process.env.VERCEL_ENV !== "production" && <div className={styles.actions}>
        <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/review">Open interactive review</Link>
      </div>}
      <MarketingDemoPanel />
    </div>
  );
}
