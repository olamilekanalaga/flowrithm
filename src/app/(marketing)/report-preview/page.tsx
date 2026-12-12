import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "../product-content";
import marketingStyles from "../marketing.module.css";
import { ReportWorkspace } from "./report-workspace";
import styles from "./report.module.css";

export const metadata: Metadata = {
  title: "Project Intelligence Report",
  description: "Explore an interactive Flowgrithm report using fictional construction project data.",
};

export default function ReportPreviewPage() {
  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <header className={styles.intro}>
          <span className={styles.illustrative}>Illustrative data</span>
          <h1 className={styles.title}>Project Intelligence Report</h1>
          <p className={styles.introText}>Compare purchasing, site activity and invoices across fictional construction projects. Filter the report by project, week or supplier.</p>
        </header>
        <ReportWorkspace />
        <section className={styles.guide} aria-labelledby="report-guide">
          <h2 id="report-guide">What teams can spot</h2>
          <div className={styles.guideGrid}>
            <article>
              <h3>Procurement and logistics</h3>
              <p>Compare scheduled loads and arrivals by week or supplier to see where deliveries may need follow-up.</p>
            </article>
            <article>
              <h3>Site teams</h3>
              <p>Compare delivery shortfalls and rejected material to see where the site received less usable material than expected.</p>
            </article>
            <article>
              <h3>Finance teams</h3>
              <p>Compare invoiced and accepted values, then open an exception to trace a discrepancy to its reference.</p>
            </article>
          </div>
        </section>
        <div className={styles.cta}>
          <p>See how project records feed the report.</p>
          <Link className={`${marketingStyles.button} ${marketingStyles.buttonPrimary}`} href="/book-demo">Book a demo <ArrowRight /></Link>
        </div>
      </div>
    </div>
  );
}
