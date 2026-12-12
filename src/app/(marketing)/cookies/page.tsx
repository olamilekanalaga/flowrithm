import type { Metadata } from "next";
import Link from "next/link";
import styles from "../marketing.module.css";

export const metadata: Metadata = { title: "Cookies" };

export default function CookiesPage() {
  return (
    <div className={styles.pageShell}>
      <header className={styles.pageIntro}>
        <p className={styles.eyebrow}>Review draft</p>
        <h1>Cookies</h1>
        <p className={styles.lede}>How Flowgrithm uses cookies to support sign-in and workspace access.</p>
      </header>
      <div className={styles.prose}>
        <section>
          <h2>Essential cookies</h2>
          <p>Flowgrithm uses essential cookies for authentication and to keep your sign-in session active when you move between workspace pages.</p>
        </section>
        <section>
          <h2>Browser controls</h2>
          <p>Your browser settings let you clear or block cookies. Blocking essential cookies can affect sign-in and account features.</p>
        </section>
        <section>
          <h2>More information</h2>
          <p>See the <Link href="/privacy">privacy notice</Link> for how Flowgrithm uses account information and how to contact us.</p>
        </section>
        <p className={styles.notice}>Exact cookie names, providers and expiry details will be confirmed before public launch.</p>
      </div>
    </div>
  );
}
