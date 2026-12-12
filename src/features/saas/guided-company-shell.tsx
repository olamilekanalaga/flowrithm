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
  const hasRegistration = registration !== null;

  useEffect(() => {
    if (ready && !hasRegistration) router.replace("/register");
  }, [ready, hasRegistration, router]);

  const logo = registration?.logo;
  const brandName = logo ? registration?.details.companyName.trim() || "Flowgrithm" : "Flowgrithm";
  const name = registration
    ? [registration.details.firstName, registration.details.lastName].filter(Boolean).join(" ")
    : "";

  return <>
    <header className="workspace-header">
      <div className="workspace-bar">
        <div className="workspace-brand-group">
          <Link className="workspace-brand" href="/app/projects">
            <Image src={logo ?? "/icons/flowgrithm-192.png"} width={logo ? 48 : 28} height={30} alt=""
              className="shrink-0 object-contain" style={{ height: 30 }} unoptimized />
            <span className="workspace-brand-name">{brandName}</span>
          </Link>
        </div>
        {registration && <nav className="top-utilities guided-company-nav" aria-label="Company workspace">
          {links.map(({ label, href }) => <Link key={href} href={href}
            aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}>{label}</Link>)}
          <Link className="account-link" href="/profile" aria-label="Profile" title="Profile"
            aria-current={pathname === "/profile" ? "page" : undefined}>
            <ProfileAvatar name={name || "Flowgrithm account"} src={registration.photo} size={34} />
          </Link>
        </nav>}
      </div>
    </header>
    {ready && registration ? children : <main className="site-container"><p className="subtle" role="status">Loading…</p></main>}
  </>;
}
