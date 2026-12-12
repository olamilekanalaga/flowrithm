import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function SiteHeader({ signedIn = false, workspace }: { signedIn?: boolean; workspace?: string }) {
  return <header className="workspace-header">
    <div className="workspace-bar">
      <Link className="workspace-brand" href={signedIn ? "/app" : "/"}>
        {!signedIn && <Image src="/icons/flowgrithm-192.png" width={28} height={28} alt="" unoptimized />}
        Flowgrithm
      </Link>
      {workspace && <span className="subtle">{workspace}</span>}
      {signedIn && <div className="top-utilities">
        <Link href="/profile">Profile</Link>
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
