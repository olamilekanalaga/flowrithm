import type { Metadata } from "next";
import { supabaseConfig } from "@/lib/saas/config";
import { EnquiryForm } from "../enquiry-form";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Book a demo" };
export const dynamic = "force-dynamic";

export default function BookDemo() {
  return <div className={styles.pageShell}>
    <header className={styles.pageIntro}>
      <h1>Book a demo</h1>
      <p className={styles.lede}>See how Flowgrithm supports your team from purchase order through to invoice reconciliation.</p>
    </header>
    <section className={styles.section}>
      <EnquiryForm kind="demo" ready={Boolean(supabaseConfig())} earliestDate={new Date().toISOString().slice(0, 10)} />
    </section>
  </div>;
}
