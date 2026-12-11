"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDemo } from "@/lib/demo";
import type { Role } from "@/lib/models";
import { roleLink, roleNames, rolePaths } from "@/lib/navigation";
import { getPerson } from "@/lib/people";
import { useDemoSession } from "@/lib/session";
import { ActionLink, Button, Card, PageTitle } from "./ui";
import { Header } from "./workspace";

export default function Launcher() {
  const { data, projectId, reset } = useDemo();
  const { session, setSession, signOut } = useDemoSession();
  const router = useRouter();
  const signedIn = session?.mode === "signed-in";
  const roles = signedIn ? [session.role] : rolePaths;

  function choose(role: Role) {
    if (signedIn) return;
    const profile = getPerson(data, role, projectId, null);
    if (profile) setSession({ profileId: profile.id, role, mode: "preview" });
  }

  return <>
    <Header />
    <main className="site-container">
      <PageTitle title="Workspaces" />
      <section className="role-grid" aria-label="Workspaces">
        {roles.map(role => <Link href={roleLink(role)} className="role-card" key={role} onClick={() => choose(role)}>
          <h2>{roleNames[role]}</h2>
          <span className="role-arrow" aria-hidden="true">›</span>
        </Link>)}
      </section>
      {signedIn ? <div className="actions">
        <ActionLink href={roleLink(session.role, "profile")} variant="secondary">My profile</ActionLink>
      </div> : <>
        <div className="detail-grid">
          <Card title="PO-1042">
            <div className="actions">
              <Link href="/demo/finance/reconcile" className="button button-primary" onClick={() => choose("finance")}>Reconciliation</Link>
              <Button variant="secondary" onClick={() => {
              const replay = reset("replay");
              const person = getPerson(replay, "procurement", replay.activeProjectId, null);
              if (person) setSession({ profileId: person.id, role: "procurement", mode: "preview" });
              router.push("/demo/procurement/dashboard");
            }}>Replay workflow</Button>
            </div>
          </Card>
          <Card title="Accounts">
            <div className="actions">
              <ActionLink href="/access/register">Register company</ActionLink>
              <ActionLink href="/access/login" variant="secondary">Sign in</ActionLink>
            </div>
          </Card>
        </div>
        <div className="toolbar">
          <Button variant="ghost" onClick={() => { if (window.confirm("Reset this browser’s demo records?")) { reset(); signOut(); } }}>Reset demo</Button>
        </div>
      </>}
    </main>
  </>;
}
