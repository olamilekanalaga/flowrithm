import Link from "next/link";
import { ArrowRight, FeatureCard, features, MarketingDemoPanel } from "./product-content";
import { ProjectReportPreview } from "./report-miniature";
import styles from "./marketing.module.css";

export default function MarketingHome() {
  return (
    <>
      <section className={`${styles.container} ${styles.hero}`} aria-labelledby="marketing-heading">
        <div className={styles.heroText}>
          <h1 className={styles.heroTitle} id="marketing-heading">Construction logistics. Connected intelligence.</h1>
          <p className={styles.lede}>Flowgrithm connects procurement, site logistics, equipment hire and finance, turning everyday site activity into reliable operational and financial records.</p>
          <div className={styles.actions}>
            <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/book-demo">Book a demo <ArrowRight /></Link>
            <Link className={`${styles.button} ${styles.buttonSecondary}`} href="/how-it-works">How it works</Link>
          </div>
        </div>
        <ProjectReportPreview />
      </section>
      <div className={styles.contentBand}>
        <section className={`${styles.container} ${styles.section} ${styles.homeSection}`} aria-labelledby="workflow-heading">
          <div className={styles.sectionIntro}>
            <h2 className={styles.sectionTitle} id="workflow-heading">One connected project record</h2>
            <p>Follow orders, vehicle visits, accepted deliveries and individual assets through to finance.</p>
          </div>
          <div className={styles.cardGrid}>
            {features.slice(0, 4).map((feature) => <FeatureCard key={feature.title} feature={feature} />)}
          </div>
          <div className={styles.actions}>
            <Link className={`${styles.button} ${styles.buttonSecondary}`} href="/features">Explore features <ArrowRight /></Link>
          </div>
        </section>
      </div>
      <div className={`${styles.container} ${styles.homeSection}`}>
        <MarketingDemoPanel />
      </div>
    </>
  );
}
