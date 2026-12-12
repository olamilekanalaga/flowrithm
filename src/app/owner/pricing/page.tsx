import { requireOwner } from "@/lib/saas/access";
import { dateLabel, Feedback, LinkButton, Panel, Status, Warning } from "../_ui";
import { saveWebsitePricing } from "./actions";

const results = {
  invalid: { text: "Enter a valid GBP amount with up to two decimal places.", error: true },
  failed: { text: "Website pricing could not be saved.", error: true },
  saved: { text: "Website pricing saved." },
};

type PricingCard = {
  title: string;
  plan: "core" | "ask";
  pricing: { amount_minor: number | null; published: boolean; updated_at: string };
};

function PricingEditor({ title, plan, pricing }: PricingCard) {
  return <Panel title={title}>
    <div className="toolbar">
      <Status value={pricing.published ? "published" : "unpublished"} />
      <span className="subtle">Updated {dateLabel(pricing.updated_at)}</span>
    </div>
    <form action={saveWebsitePricing.bind(null, plan)} className="stack">
      <label className="field">{plan === "ask" ? "Monthly price per AI-enabled project (£)" : "Monthly price per active project (£)"}
        <input name="amount" type="number" min="0" max="21474836.47" step="0.01" inputMode="decimal"
          defaultValue={pricing.amount_minor === null ? "" : (pricing.amount_minor / 100).toFixed(2)} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="published" value="yes" defaultChecked={pricing.published} />
        Publish price on the website
      </label>
      <div className="actions"><button className="button button-primary">{plan === "ask" ? "Save AI pricing" : "Save pricing"}</button></div>
    </form>
  </Panel>;
}

export default async function WebsitePricingPage({ searchParams }: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const { result } = await searchParams;
  const [core, ask] = await Promise.all([
    client.from("website_pricing").select("amount_minor,published,updated_at").eq("id", true).maybeSingle(),
    client.from("website_pricing").select("ai_amount_minor,ai_published,updated_at").eq("id", true).maybeSingle(),
  ]);

  return <main className="site-container">
    <header className="page-heading">
      <div><h1>Website pricing</h1><p className="page-subtitle">Public monthly project rates</p></div>
      <LinkButton href="/owner">Back to dashboard</LinkButton>
    </header>
    <Feedback value={result} messages={results} />
    {core.data ? <PricingEditor title="Flowgrithm Core" plan="core" pricing={core.data} />
      : <Warning message="Core pricing could not be loaded." />}
    {ask.data ? <PricingEditor title="Ask Flowgrithm" plan="ask" pricing={{
      amount_minor: ask.data.ai_amount_minor, published: ask.data.ai_published, updated_at: ask.data.updated_at,
    }} /> : <Warning message="Ask Flowgrithm pricing is unavailable." />}
  </main>;
}
