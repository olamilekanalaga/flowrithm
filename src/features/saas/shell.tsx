import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { requireUser } from "@/lib/saas/access";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { profileAvatarUrl } from "@/lib/saas/profile-avatar";
import styles from "./auth-screen.module.css";

export function SiteHeader({ signedIn = false, workspace, profile }: {
  signedIn?: boolean;
  workspace?: string;
  profile?: { name: string; photo?: string | null };
}) {
  const brandHref = signedIn ? "/app" : isRegistrationReview() ? "/register" : "/";
  return <header className="workspace-header">
    <div className="workspace-bar">
      <Link className="workspace-brand" href={brandHref}>
        <Image src="/icons/flowgrithm-192.png" width={36} height={36} alt="" unoptimized />
        <span className="workspace-brand-name">Flowgrithm</span>
      </Link>
      {workspace && <span className="subtle">{workspace}</span>}
      {signedIn && <div className="top-utilities">
        <Link className="account-link" href="/profile" aria-label="Profile" title="Profile">
          <ProfileAvatar name={profile?.name ?? "Flowgrithm account"} src={profile?.photo} size={34} />
        </Link>
      </div>}
    </div>
  </header>;
}

export async function SignedInSiteHeader({ workspace }: { workspace?: string }) {
  const { client, user } = await requireUser();
  const { data } = await client.from("profiles").select("full_name,avatar_url").eq("id", user.id).maybeSingle();
  const name = data?.full_name?.trim() || user.email?.split("@")[0] || "Flowgrithm account";
  return <SiteHeader signedIn workspace={workspace} profile={{ name, photo: profileAvatarUrl(user.id, data?.avatar_url) }} />;
}

export function AuthScreen({ title, subtitle, children, footer, wide }: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const home = isRegistrationReview() ? "/register" : "/";

  return <main className={styles.screen}>
    <div className={styles.curves} aria-hidden="true"><span /></div>
    <header className={styles.brand}>
      <Link className={styles.brandLink} href={home}>
        <Image className={styles.mark} src="/icons/flowgrithm-192.png" width={80} height={80} alt="" unoptimized />
        Flowgrithm
      </Link>
      <p>Construction Operations Platform</p>
    </header>
    <section className={`card auth-card ${styles.card} ${wide ? styles.wide : ""}`}>
      <div className={styles.heading}>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
      {footer && <div className={styles.footer}>{footer}</div>}
    </section>
  </main>;
}
