import Link from "next/link";
import styles from "./marketing.module.css";

export const features = [
  {
    title: "Purchase orders",
    description: "Capture suppliers, specifications, quantities and agreed prices. Schedule deliveries, collections and services against each order.",
    icon: "M8 7h8M8 11h8M8 15h5M6 3h9l3 3v15H6z",
  },
  {
    title: "Gate and logistics",
    description: "Record vehicle arrivals and departures. Give marshals the unloading location and approved instructions for each load.",
    icon: "M3 6h11v10H3zM14 10h4l3 4v2h-7M8 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0ZM20 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z",
  },
  {
    title: "Goods receiving",
    description: "Record delivered, accepted and rejected quantities. Document shortages, damage and supporting evidence.",
    icon: "M4 7h16v13H4zM3 3h18v4H3zM9 13l2 2 4-4",
  },
  {
    title: "Invoice reconciliation",
    description: "Compare invoices with purchase orders and accepted receipts. Trace discrepancies to the individual load and record the outcome.",
    icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  },
  {
    title: "Equipment hire",
    description: "Identify each asset and track arrival, off-hire, collection and repair history. Compare time on site with contractual hire charges.",
    icon: "M3 16h18M5 16V9h8l3 3h3v4M8 19h.01M16 19h.01M5 19h14",
  },
  {
    title: "Visitor register",
    description: "Check visitors in and out, and give authorised site teams a current roll call.",
    icon: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-4",
  },
  {
    title: "Project reporting",
    description: "See outstanding orders, delivery activity, vehicle turnaround and project expenditure in one workspace.",
    icon: "M4 19h16M7 15v-4M12 15V6M17 15V9",
  },
  {
    title: "Company and project access",
    description: "Manage separate projects under one company account. Issue scoped invitations and control access.",
    icon: "M4 20V8h6v12M10 20V4h10v16M3 20h18M13 8h4M13 12h4M13 16h4",
  },
] as const;

export function ArrowRight() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" /></svg>;
}

export function FeatureCard({ feature, heading = "h3" }: { feature: (typeof features)[number]; heading?: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <article className={styles.card}>
      <span className={styles.cardIcon}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={feature.icon} /></svg>
      </span>
      <Heading>{feature.title}</Heading>
      <p>{feature.description}</p>
    </article>
  );
}

export function MarketingDemoPanel() {
  return (
    <section className={styles.actionPanel} aria-label="Book a demonstration">
      <div>
        <h2 className={styles.sectionTitle}>See Flowgrithm in action</h2>
        <p>Follow a purchase order from scheduling through invoice reconciliation.</p>
      </div>
      <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/book-demo">Book a demo <ArrowRight /></Link>
    </section>
  );
}
