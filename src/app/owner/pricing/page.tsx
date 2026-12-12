import { requireOwner } from "@/lib/saas/access";
import { dateLabel, Feedback, LinkButton, Panel, Status, Warning } from "../_ui";
import { saveWebsitePricing } from "./actions";

const results = {
  invalid: { text: "Enter a valid GBP amount with up to two decimal places.", error: true },
  failed: { text: "Website pricing could not be saved.", error: true },
  saved: { text: "Website pricing saved." },
};

function LegacyPricingEditor({ pricing }: { pricing: { amount_minor: number | null; published: boolean; updated_at: string } }) {
  return <Panel title="Legacy Core price feed">
    <div className="toolbar">
      <Status value={pricing.published ? "published" : "unpublished"} />
      <span className="subtle">Updated {dateLabel(pricing.updated_at)}</span>
    </div>
    <form action={saveWebsitePricing.bind(null, "core")} className="stack">
      <label className="field">Monthly price per active project (£)
        <input name="amount" type="number" min="0" max="21474836.47" step="0.01" inputMode="decimal"
          defaultValue={pricing.amount_minor === null ? "" : (pricing.amount_minor / 100).toFixed(2)} />
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" name="published" value="yes" defaultChecked={pricing.published} />
        Publish to the legacy pricing feed
      </label>
      <div className="actions"><button className="button button-primary">Save pricing</button></div>
    </form>
  </Panel>;
}

export default async function WebsitePricingPage({ searchParams }: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const { result } = await searchParams;
  const core = await client.from("website_pricing").select("amount_minor,published,updated_at").eq("id", true).maybeSingle();

  return <main className="site-container">
    <header className="page-heading">
        <div><h1>Website pricing</h1><p className="page-subtitle">Core launch and prepaid AI</p></div>
      <LinkButton href="/owner">Back to dashboard</LinkButton>
    </header>
    <Feedback value={result} messages={results} />
      <Panel title="Launch pricing">
        <p>Core starts at £25 per site per month.</p>
        <LinkButton href="/owner/ai/billing">Manage prepaid AI package pricing</LinkButton>
      </Panel>
      {core.data ? <LegacyPricingEditor pricing={core.data} />
        : <Warning message="The legacy price feed could not be loaded." />}
  </main>;
}
