import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { requireUser } from "@/lib/saas/access";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { profileAvatarUrl } from "@/lib/saas/profile-avatar";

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

export function AuthScreen({ title, children, footer, className = "" }: { title: string; children: ReactNode; footer?: ReactNode; className?: string }) {
  return <>
    <SiteHeader />
    <main className="access-content">
      <section className={"card auth-card " + className}>
        <h1>{title}</h1>
        {children}
        {footer && <div className="actions">{footer}</div>}
      </section>
    </main>
  </>;
}
