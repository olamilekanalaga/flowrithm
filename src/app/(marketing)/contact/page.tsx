import type { Metadata } from "next";
import { supabaseConfig } from "@/lib/saas/config";
import { EnquiryForm } from "../enquiry-form";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Contact" };

export default function Contact() {
  return <div className={styles.pageShell}>
    <header className={styles.pageIntro}>
      <h1>Contact Flowgrithm</h1>
      <p className={styles.lede}>Ask about your project setup, company account or the workflows your team needs.</p>
    </header>
    <section className={styles.section}>
      <EnquiryForm kind="contact" ready={Boolean(supabaseConfig())} />
    </section>
  </div>;
}
