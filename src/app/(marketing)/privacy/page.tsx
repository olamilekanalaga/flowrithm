import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <p className={styles.eyebrow}>Review draft</p>
        <h1>Privacy</h1>
        <p className={styles.lede}>How Flowgrithm uses information submitted through this website and the workspace.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>Website enquiries</h2>
          <p>When you contact Flowgrithm or request a demo, we use the details you provide to review and respond to your enquiry.</p>
        </section>
        <section>
          <h2>Workspace information</h2>
          <p>Flowgrithm uses account details to verify sign-in and manage access. Company and project records support the construction workflows your organisation uses. Project access depends on the roles your organisation approves.</p>
        </section>
        <section>
          <h2>Optional Ask Flowgrithm</h2>
          <p>When enabled by your organisation, Ask Flowgrithm uses your request, approved project context and any relevant evidence you choose to supply. Your organisation controls who can use it. Core workflows remain available.</p>
          <p>Conversation content, operational evidence, usage records and security logs have separate purposes and retention periods. Usage reports show activity and allowances. Flowgrithm does not use this activity to score employees or make employment decisions.</p>
        </section>
        <section>
          <h2>Support, security and service providers</h2>
          <p>Flowgrithm processes project records on behalf of customer companies. It may separately use necessary account and technical information for service security, billing and product analytics. Access to conversation content for a specific support or security case requires additional approval and is time-limited.</p>
          <p>Before optional AI goes live, the final notice and customer agreement will identify the AI providers, relevant subprocessors, retention periods, international transfer safeguards and available rights. Customer conversations are excluded from model training under this proposal.</p>
        </section>
        <section>
          <h2>Privacy enquiries</h2>
          <p>Use the <Link href="/contact">contact form</Link> to ask about your personal information. Avoid including sensitive information in a website enquiry.</p>
        </section>
        <p className={styles.notice}>The final notice will confirm the legal provider, retention periods, hosting and service providers, and how to exercise privacy rights.</p>
      </div>
    </div>
  );
}
