import type { Metadata } from "next";
import { FeatureCard, features, MarketingDemoPanel, ProductFigure } from "../product-content";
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
      <ProductFigure
        src="/marketing/invoice-reconciliation.png"
        alt="Flowgrithm invoice reconciliation showing the related order, accepted receipt and amount difference."
        sizes="(max-width: 1264px) 92vw, 1176px"
      />
      <MarketingDemoPanel />
    </div>
  );
}
