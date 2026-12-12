import Link from "next/link";
import { ArrowRight, FeatureCard, features, MarketingDemoPanel, ProductFigure } from "./product-content";
import styles from "./marketing.module.css";

export default function MarketingHome() {
  return (
    <>
      <section className={`${styles.container} ${styles.hero}`} aria-labelledby="marketing-heading">
        <div className={styles.heroText}>
          <p className={styles.eyebrow}>Construction operations</p>
          <h1 className={styles.heroTitle} id="marketing-heading">From purchase order to project intelligence.</h1>
          <p className={styles.lede}>Connect procurement, site logistics, goods receiving and finance in one platform.</p>
          <div className={styles.actions}>
            <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/book-demo">Book a demo <ArrowRight /></Link>
            <Link className={`${styles.button} ${styles.buttonSecondary}`} href="/how-it-works">How it works</Link>
          </div>
        </div>
        <ProductFigure
          src="/marketing/project-overview.png"
          alt="Flowgrithm project overview showing key metrics, navigation and operating records."
          sizes="(max-width: 940px) 92vw, (max-width: 1264px) 50vw, 630px"
          preload
        />
      </section>
      <div className={styles.contentBand}>
        <section className={`${styles.container} ${styles.section} ${styles.homeSection}`} aria-labelledby="workflow-heading">
          <div className={styles.sectionIntro}>
            <h2 className={styles.sectionTitle} id="workflow-heading">One connected project record</h2>
            <p>Follow the same order across procurement, the gate, goods receiving and finance.</p>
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
