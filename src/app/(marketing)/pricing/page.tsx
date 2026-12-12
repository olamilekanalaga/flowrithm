import type { Metadata } from "next";
import Link from "next/link";
import { supabaseConfig } from "@/lib/saas/config";
import { askFeatures, coreFeatures } from "@/features/commercial/plans";
import { serverClient } from "@/lib/saas/supabase";
import marketing from "../marketing.module.css";
import styles from "../website-forms.module.css";
import { PricingCalculator } from "./calculator";
import { formatRate, type ProjectRate } from "./rates";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

async function publishedPricing(operation: "get_public_website_pricing" | "get_public_ai_pricing"): Promise<ProjectRate | null> {
  if (!supabaseConfig()) return null;
  try {
    const client = await serverClient();
    const { data, error } = await client.rpc(operation);
    const price = Array.isArray(data) ? data[0] as Partial<ProjectRate> | undefined : undefined;
    if (error || !price || typeof price.amount_minor !== "number" || !Number.isSafeInteger(price.amount_minor)
      || price.amount_minor < 0 || typeof price.currency !== "string" || !/^[A-Z]{3}$/.test(price.currency)) return null;
    return { amount_minor: price.amount_minor, currency: price.currency };
  } catch {
    return null;
  }
}

export default async function Pricing() {
  const [publishedRate, aiRate] = await Promise.all([
    publishedPricing("get_public_website_pricing"), publishedPricing("get_public_ai_pricing"),
  ]);
  return <div className={marketing.pageShell}>
    <header className={marketing.pageIntro}>
      <h1>Pricing</h1>
      <p className={marketing.lede}>Billed to your company for each active project. Add Ask Flowgrithm to the projects that need it.</p>
    </header>
    <section className={marketing.section + " " + marketing.cardGrid}>
      <div className={marketing.card}>
        <h2>Flowgrithm Core</h2>
        {publishedRate
          ? <p className={styles.price}><strong>{formatRate(publishedRate)}</strong> per project / month</p>
          : <p className={marketing.notice}>A monthly rate hasn’t been published here yet.</p>}
        <ul className={styles.planList}>
          {coreFeatures.map(feature => <li key={feature}>{feature}</li>)}
        </ul>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonPrimary} href="/register">Register your company</Link>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/book-demo">Book a demo</Link>
        </div>
      </div>
      <div className={marketing.card}>
        <h2>Ask Flowgrithm</h2>
        {aiRate ? <p className={styles.price}><strong>{formatRate(aiRate)}</strong> per enabled project / month</p>
          : <p className={marketing.notice}>Optional upgrade. Pricing on request.</p>}
        <ul className={styles.planList}>{askFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/book-demo">Review Ask Flowgrithm</Link>
        </div>
      </div>
      <PricingCalculator publishedRate={publishedRate} />
    </section>
  </div>;
}
