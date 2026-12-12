import Link from "next/link";
import { MarketingBrand } from "./brand";
import { MarketingHeader } from "./header";
import styles from "./marketing.module.css";

export default function MarketingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={styles.site}>
      <a className={styles.skipLink} href="#public-content">Skip to content</a>
      <MarketingHeader />
      <main id="public-content" className={styles.main} tabIndex={-1}>{children}</main>
      <footer className={styles.footer}>
        <div className={styles.container}>
          <div className={styles.footerTop}>
            <div className={styles.footerBrand}>
              <MarketingBrand />
              <p>Construction operations and project reconciliation.</p>
            </div>
            <nav className={styles.footerGroup} aria-label="Product">
              <h2>Product</h2>
              <Link href="/features">Features</Link>
              <Link href="/how-it-works">How it works</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/book-demo">Book a demo</Link>
            </nav>
            <nav className={styles.footerGroup} aria-label="Company and access">
              <h2>Company and access</h2>
              <Link href="/about">About</Link>
              <Link href="/contact">Contact</Link>
              <Link href="/register">Register your company</Link>
              <Link href="/join">Join a project</Link>
              <Link href="/login">Sign in</Link>
            </nav>
          </div>
          <div className={styles.footerBottom}>
            <span>Flowgrithm</span>
            <nav aria-label="Legal">
              <Link href="/privacy">Privacy</Link>
              <Link href="/terms">Terms</Link>
              <Link href="/cookies">Cookies</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
