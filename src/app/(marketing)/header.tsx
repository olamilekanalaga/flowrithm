"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type MouseEvent } from "react";
import { MarketingBrand } from "./brand";
import styles from "./marketing.module.css";

const sections = [
  ["Features", "/features"],
  ["How it works", "/how-it-works"],
  ["Example report", "/report-preview"],
  ["Pricing", "/pricing"],
  ["About", "/about"],
  ["Contact", "/contact"],
] as const;

function dismissMobileMenu(event: MouseEvent<HTMLAnchorElement>) {
  const menu = event.currentTarget.closest("details");
  if (menu) menu.open = false;
}

export function MarketingHeader() {
  const pathname = usePathname();
  const mobileToggle = useRef<HTMLElement>(null);

  function navigationLinks(onClick?: (event: MouseEvent<HTMLAnchorElement>) => void) {
    return sections.map(([label, href]) => (
      <Link
        key={href}
        className={styles.navLink}
        href={href}
        aria-current={pathname === href ? "page" : undefined}
        onClick={onClick}
      >
        {label}
      </Link>
    ));
  }

  return (
    <header className={styles.header}>
      <div className={`${styles.container} ${styles.headerInner}`}>
        <MarketingBrand />
        <nav className={styles.nav} aria-label="Main navigation">
          {navigationLinks()}
        </nav>
        <div className={styles.headerActions}>
          <Link className={styles.loginLink} href="/login">Sign in</Link>
          <Link className={`${styles.button} ${styles.buttonPrimary} ${styles.desktopCta}`} href="/book-demo">Book a demo</Link>
          <details
            className={styles.mobileNav}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                mobileToggle.current?.focus();
              }
            }}
          >
            <summary ref={mobileToggle} className={styles.menuToggle} aria-label="Menu">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </summary>
            <nav className={styles.mobileNavLinks} aria-label="Main navigation">
              {navigationLinks(dismissMobileMenu)}
              <Link className={styles.navLink} href="/register" onClick={dismissMobileMenu}>Register your company</Link>
              <Link className={styles.navLink} href="/join" onClick={dismissMobileMenu}>Join a project</Link>
              <Link className={`${styles.button} ${styles.buttonPrimary}`} href="/book-demo" onClick={dismissMobileMenu}>Book a demo</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
