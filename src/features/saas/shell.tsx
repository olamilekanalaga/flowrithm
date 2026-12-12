import Link from "next/link";
import type { ReactNode } from "react";

export function SiteHeader({ signedIn = false, workspace }: { signedIn?: boolean; workspace?: string }) {
  return <header className="workspace-header">
    <div className="workspace-bar">
      <Link className="workspace-brand" href={signedIn ? "/app" : "/login"}>Flowgrithm</Link>
      {workspace && <span className="subtle">{workspace}</span>}
      {(signedIn || process.env.SITEFLOW_REVIEW_MODE === "1") && <div className="top-utilities">
        {process.env.SITEFLOW_REVIEW_MODE === "1" && <span className="badge badge-neutral">Development</span>}
        {signedIn && <Link href="/profile">Profile</Link>}
      </div>}
    </div>
  </header>;
}

export function AuthScreen({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return <>
    <SiteHeader />
    <main className="access-content">
      <section className="card">
        <h1>{title}</h1>
        {children}
        {footer && <div className="actions">{footer}</div>}
      </section>
    </main>
  </>;
}
