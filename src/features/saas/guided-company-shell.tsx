"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useGuidedRegistration } from "./guided-registration-store";

const links = [
  { label: "Projects", href: "/app/projects" },
  { label: "Billing", href: "/app/billing" },
];

export function GuidedCompanyShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, registration } = useGuidedRegistration();
  const redirectTo = registration ? registration.signedOut ? "/login" : null : "/register";

  useEffect(() => {
    if (ready && redirectTo) router.replace(redirectTo);
  }, [ready, redirectTo, router]);

  if (!ready || !registration || registration.signedOut) {
    return <main className="site-container"><p className="subtle" role="status">Loading…</p></main>;
  }

  const { logo } = registration;
  const company = registration.details.companyName.trim() || "Company";

  return <>
    <header className="workspace-header">
      <div className="workspace-bar">
        <div className="workspace-brand-group">
          <Link className="workspace-brand" href="/app/projects">
            {logo ? <Image src={logo} width={48} height={30} alt=""
              className="shrink-0 object-contain" style={{ height: 30 }} unoptimized />
              : <ProfileAvatar name={company} size={30} />}
            <span className="workspace-brand-name">{company}</span>
          </Link>
        </div>
        <nav className="top-utilities guided-company-nav" aria-label="Company workspace">
          {links.map(({ label, href }) => <Link key={href} href={href}
            aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>{label}</Link>)}
          <Link className="account-link" href="/profile" aria-label="Profile" title="Profile"
            aria-current={pathname === "/profile" ? "page" : undefined}>
            <ProfileAvatar name={company} src={logo} size={34} className="company-avatar" />
          </Link>
        </nav>
      </div>
    </header>
    {children}
  </>;
}
