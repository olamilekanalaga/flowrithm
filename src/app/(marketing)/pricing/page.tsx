import type { Metadata } from "next";
import Link from "next/link";
import { supabaseConfig } from "@/lib/saas/config";
import { askFeatures, coreFeatures, coreLaunchPrice, initialAiPackage } from "@/features/commercial/plans";
import { formatWalletMicros } from "@/features/saas/ai-wallet/model";
import { serverClient } from "@/lib/saas/supabase";
import marketing from "../marketing.module.css";
import styles from "../website-forms.module.css";
import { PricingCalculator } from "./calculator";
import { formatRate, type ProjectRate } from "./rates";

export const metadata: Metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

async function publicAiPackage(): Promise<{ rate: ProjectRate; credits: string }> {
  const fallback = { rate: initialAiPackage, credits: initialAiPackage.credits.toLocaleString("en-GB") };
  if (!supabaseConfig()) return fallback;
  try {
    const client = await serverClient();
    const { data: price, error } = await client.rpc("get_public_ai_package");
    if (error || !price || typeof price.amount_minor !== "number" || !Number.isSafeInteger(price.amount_minor)
      || price.amount_minor < 1 || price.currency !== "GBP"
      || typeof price.credit_micros !== "string" || !/^\d+$/.test(price.credit_micros)) return fallback;
    return { rate: { amount_minor: price.amount_minor, currency: price.currency }, credits: formatWalletMicros(price.credit_micros) };
  } catch {
    return fallback;
  }
}

export default async function Pricing() {
  const aiPackage = await publicAiPackage();
  return <div className={marketing.pageShell}>
    <header className={marketing.pageIntro}>
      <h1>Pricing</h1>
      <p className={marketing.lede}>Core is billed monthly per site. Ask AI uses a shared company wallet.</p>
    </header>
    <section className={marketing.section + " " + marketing.cardGrid}>
      <div className={marketing.card}>
        <h2>Flowgrithm Core</h2>
        <p className={styles.price}><strong>{formatRate(coreLaunchPrice)}</strong> per site / month</p>
        <p className={marketing.lede}>Introductory launch price</p>
        <ul className={styles.planList}>
          {coreFeatures.map(feature => <li key={feature}>{feature}</li>)}
        </ul>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonPrimary} href="/register">Register your company</Link>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/book-demo">Book a demo</Link>
        </div>
      </div>
      <div className={marketing.card}>
        <h2>Ask AI</h2>
        <p className={styles.price}><strong>{formatRate(aiPackage.rate)}</strong> for {aiPackage.credits} shared credits</p>
        <ul className={styles.planList}>{askFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
        <p>Additional packages have the same price. Pay-as-you-go requires administrator approval and a spending limit.</p>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/book-demo">Review Ask Flowgrithm</Link>
        </div>
      </div>
      <div className={marketing.card}>
        <h2>External integrations</h2>
        <p className={styles.price}><strong>Custom pricing</strong></p>
        <p>Discuss the provider, data, and sites you want to connect.</p>
        <div className={marketing.actions}>
          <Link className={marketing.button + " " + marketing.buttonSecondary} href="/contact">Contact sales</Link>
        </div>
      </div>
      <PricingCalculator coreRate={coreLaunchPrice} aiPackage={aiPackage.rate} />
    </section>
  </div>;
}
