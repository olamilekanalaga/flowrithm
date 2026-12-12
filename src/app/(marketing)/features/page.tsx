import type { Metadata } from "next";
import { FeatureCard, features, MarketingDemoPanel } from "../product-content";
import { ReconciliationReportPreview } from "../report-miniature";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "Features",
  description: "Explore Flowgrithm purchase orders, gate operations, goods receiving, invoice reconciliation and project reporting.",
};

export default function FeaturesPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <h1>Features</h1>
        <p className={styles.lede}>Manage construction orders, vehicle movements, receiving and supplier invoices in one project workspace.</p>
      </header>
      <div className={styles.cardGrid}>
        {features.map((feature) => <FeatureCard key={feature.title} feature={feature} heading="h2" />)}
      </div>
      <ReconciliationReportPreview />
      <MarketingDemoPanel />
    </div>
  );
}
