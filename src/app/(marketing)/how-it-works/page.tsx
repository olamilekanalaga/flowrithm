import type { Metadata } from "next";
import { MarketingDemoPanel } from "../product-content";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "How it works",
  description: "Follow a construction purchase order through load scheduling, gate operations, receiving and invoice reconciliation.",
};

const steps = [
  { title: "Create the purchase order", description: "Procurement records the supplier, order lines, quantities, units and agreed prices." },
  { title: "Schedule loads and approve routing", description: "Procurement schedules each vehicle load. Site management approves where the marshal should direct it and adds gate instructions." },
  { title: "Record the vehicle visit", description: "The marshal logs arrivals and departures, checks the load’s instructions and records unexpected operational vehicles when needed." },
  { title: "Confirm what was accepted", description: "The supervisor records delivered, accepted and rejected quantities, with shortages, damage and evidence references where relevant." },
  { title: "Reconcile the invoice", description: "Finance compares the invoice against the purchase order and accepted receipts, then reviews any quantity or price difference." },
  { title: "Review project performance", description: "Authorised management reviews outstanding orders, delivery activity and project expenditure in the project workspace." },
];

export default function HowItWorksPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <h1>How it works</h1>
        <p className={styles.lede}>Follow an order through the people and records that determine what a project receives and pays for.</p>
      </header>
      <ol className={styles.steps}>
        {steps.map(({ title, description }, index) => (
          <li key={title}>
            <span className={styles.stepCount} aria-hidden="true">{index + 1}</span>
            <div>
              <h2>{title}</h2>
              <p>{description}</p>
            </div>
          </li>
        ))}
      </ol>
      <MarketingDemoPanel />
    </div>
  );
}
