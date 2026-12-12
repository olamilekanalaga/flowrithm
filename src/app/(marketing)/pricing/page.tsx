import type { Metadata } from "next";
import Link from "next/link";
import { supabaseConfig } from "@/lib/saas/config";
import { serverClient } from "@/lib/saas/supabase";
import marketing from "../marketing.module.css";
import styles from "../website-forms.module.css";
import { PricingCalculator } from "./calculator";
import { formatRate, type ProjectRate } from "./rates";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

async function publishedPricing(): Promise<ProjectRate | null> {
  if (!supabaseConfig()) return null;
  try {
    const client = await serverClient();
    const { data, error } = await client.rpc("get_public_website_pricing");
    const price = Array.isArray(data) ? data[0] as Partial<ProjectRate> | undefined : undefined;
    if (error || !price || typeof price.amount_minor !== "number" || !Number.isSafeInteger(price.amount_minor)
      || price.amount_minor < 0 || typeof price.currency !== "string" || !/^[A-Z]{3}$/.test(price.currency)) return null;
    return { amount_minor: price.amount_minor, currency: price.currency };
  } catch {
    return null;
  }
}

export default async function Pricing() {
  const publishedRate = await publishedPricing();
  return <div className={marketing.pageShell}>
    <header className={marketing.pageIntro}>
      <h1>Pricing</h1>
      <p className={marketing.lede}>One plan, billed to your company for each active project workspace.</p>
    </header>
    <section className={marketing.section + " " + marketing.cardGrid}>
      <div className={marketing.card}>
        <h2>Project plan</h2>
        {publishedRate
          ? <p className={styles.price}><strong>{formatRate(publishedRate)}</strong> per project / month</p>
          : <p className={marketing.notice}>A monthly rate hasn’t been published here yet.</p>}
        <ul className={styles.planList}>
          <li>Separate workspaces and access approvals for each project</li>
          <li>Purchase orders, vehicle visits and goods receipts</li>
          <li>Invoice matching and discrepancy resolution</li>
          <li>Project reports for authorised roles</li>
          <li>Desktop and mobile access</li>
        </ul>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonPrimary} href="/register">Register your company</Link>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/book-demo">Book a demo</Link>
        </div>
      </div>
      <PricingCalculator publishedRate={publishedRate} />
    </section>
  </div>;
}
