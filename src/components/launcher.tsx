"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDemo } from "@/lib/demo";
import { roleLink, roleNames, rolePaths, roleSummaries } from "@/lib/navigation";
import { ActionLink, Button, Card, PageTitle } from "./ui";
import { Header } from "./workspace";

export default function Launcher() {
  const { reset } = useDemo();
  const router = useRouter();

  return <>
    <Header />
    <main className="site-container">
      <PageTitle title="Choose a demo workspace" subtitle="Explore the same fictional company from each role." />
      <section className="role-grid" aria-label="Demo workspaces">
        {rolePaths.map(role => <Link href={roleLink(role)} className="role-card" key={role}>
          <div><h2>{roleNames[role]}</h2><p>{roleSummaries[role]}</p></div>
          <span className="role-arrow" aria-hidden="true">›</span>
        </Link>)}
      </section>
      <div className="detail-grid">
        <Card title="Purchase order to invoice" subtitle="Follow PO-1042 from procurement to the £50 discrepancy.">
          <div className="actions">
            <ActionLink href="/demo/finance/reconcile">Inspect reconciliation</ActionLink>
            <Button variant="secondary" onClick={() => { reset("replay"); router.push("/demo/procurement/dashboard"); }}>Replay the workflow</Button>
          </div>
        </Card>
        <Card title="Company onboarding" subtitle="Create a project, activate its demo subscription and approve a role.">
          <div className="actions">
            <ActionLink href="/access/register">Register a company</ActionLink>
            <ActionLink href="/access/login" variant="secondary">Demo sign in</ActionLink>
          </div>
        </Card>
      </div>
      <div className="toolbar">
        <p className="subtle">Role switching and records are simulated. Changes stay in this browser.</p>
        <Button variant="ghost" onClick={() => { if (window.confirm("Reset all changes in this browser to the review scenario?")) reset(); }}>Reset demo data</Button>
      </div>
    </main>
  </>;
}
