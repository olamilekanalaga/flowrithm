import { Feedback, LinkButton, Panel, Records, Warning } from "@/app/owner/_ui";
import { grantOwnerWalletPromotion, publishOwnerFxRate, publishOwnerModelRate, saveOwnerWalletRate } from "@/app/owner/ai/[section]/billing-actions";
import {
  asRecord, forecastOwnerWallet, integer, money, percent, recordRows, scaled, stringValue,
  type OwnerBillingFilter,
} from "./owner-ai-billing-data";

type Company = { id: string; name: string };
type Row = [string, string];

const feedback = {
  invalid: { text: "Check the billing values and required fields.", error: true },
  "rate-saved": { text: "Wallet rate version saved." },
  "rate-failed": { text: "The wallet rate could not be saved. Check the effective time and try again.", error: true },
  "promotion-saved": { text: "The promotional wallet credit was recorded." },
  "promotion-failed": { text: "The promotional wallet credit could not be recorded.", error: true },
  "model-saved": { text: "Provider model rate version saved." },
  "model-failed": { text: "The model rate could not be saved. Check its identity, values and effective time.", error: true },
  "fx-saved": { text: "Exchange rate version saved." },
  "fx-failed": { text: "The exchange rate could not be saved. Check its value and effective time.", error: true },
};

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
});

function utcLabel(value: unknown) {
  const stamp = stringValue(value);
  if (!stamp) return "Unavailable";
  const date = new Date(stamp);
  return Number.isFinite(date.getTime()) ? dateTime.format(date) + " UTC" : "Unavailable";
}

function display(value: unknown) {
  return stringValue(value) ?? "Unavailable";
}

const tally = (value: unknown) => scaled(value, 0);
const credits = (value: unknown) => scaled(value, 6);

function numericInput(value: unknown, precision: number) {
  return integer(value) === null ? undefined : scaled(value, precision).replaceAll(",", "");
}

function Facts({ caption, rows }: { caption: string; rows: Row[] }) {
  return <Records caption={caption} columns={["Measure", "Value"]}
    rows={rows.map(([label, value]) => ({ id: label, cells: [label, value] }))} />;
}

function CompanyOptions({ companies }: { companies: Company[] }) {
  return <>{companies.map(company => <option value={company.id} key={company.id}>{company.name}</option>)}</>;
}

function UsageFilters({ filter, companies }: { filter: OwnerBillingFilter; companies: Company[] }) {
  return <Panel title="Reporting period">
    <form action="/owner/ai/billing" className="stack">
      <div className="form-grid">
        <label className="field">Company
          <select name="company" defaultValue={filter.companyId ?? ""}>
            <option value="">All companies</option>
            <CompanyOptions companies={companies} />
          </select>
        </label>
        <label className="field">From (UTC)<input type="date" name="from" defaultValue={filter.from} max={filter.today} required /></label>
        <label className="field">Through (UTC)<input type="date" name="to" defaultValue={filter.to} max={filter.today} required /></label>
      </div>
      <div className="actions"><button className="button button-primary">Apply period</button></div>
    </form>
  </Panel>;
}

function WalletPolicy({ data, filter, asOf }: { data: unknown; filter: OwnerBillingFilter; asOf: string }) {
  const rows = recordRows(data);
  const active = rows.find(row => {
    const starts = stringValue(row.effective_at);
    return starts !== null && Date.parse(starts) <= Date.parse(asOf);
  });
  return <Panel title="Wallet pricing">
    {Array.isArray(data) ? <>
      <Records caption="Versioned wallet pricing" columns={["Effective (UTC)", "Credits per £1", "Package price", "Markup", "Low balance", "Critical balance"]}
        rows={rows.map((row, i) => ({
          id: stringValue(row.id) ?? String(i),
          cells: [
            utcLabel(row.effective_at), tally(row.credits_per_gbp), money(row.package_minor, "GBP", 2),
            percent(row.markup_bps), percent(row.low_balance_bps), percent(row.critical_balance_bps),
          ],
        }))} />
      <form className="stack" action={saveOwnerWalletRate}>
        <div className="form-grid">
          <label className="field">New effective time (UTC)<input type="datetime-local" name="effective_at" min={filter.today + "T00:00"} required /></label>
          <label className="field">Credits per £1<input name="credits_per_gbp" inputMode="numeric" type="number" min="1" max="10000" step="1" defaultValue={numericInput(active?.credits_per_gbp, 0)} required /></label>
          <label className="field">Package price (£)<input name="package_gbp" inputMode="decimal" type="number" min="0.01" max="10000" step="0.01" defaultValue={numericInput(active?.package_minor, 2)} required /></label>
          <label className="field">Markup (%)<input name="markup_percent" inputMode="decimal" type="number" min="0" max="1000" step="0.01" defaultValue={numericInput(active?.markup_bps, 2)} required /></label>
          <label className="field">Low balance (%)<input name="low_percent" inputMode="decimal" type="number" min="0.01" max="100" step="0.01" defaultValue={numericInput(active?.low_balance_bps, 2)} required /></label>
          <label className="field">Critical balance (%)<input name="critical_percent" inputMode="decimal" type="number" min="0.01" max="99.99" step="0.01" defaultValue={numericInput(active?.critical_balance_bps, 2)} required /></label>
        </div>
        <div className="actions"><button className="button button-primary">Save version</button></div>
      </form>
    </> : <Warning message="Wallet pricing records are unavailable." />}
    <div className="actions"><LinkButton href="/owner/pricing">Public Core and package pricing</LinkButton></div>
  </Panel>;
}

function WalletPromotion({ companies, companyId, requestKey }: { companies: Company[]; companyId: string | null; requestKey: string }) {
  return <Panel title="Promotional wallet credits">
    {companies.length ? <form className="stack" action={grantOwnerWalletPromotion}>
      <input type="hidden" name="request_key" value={requestKey} />
      <div className="form-grid">
        <label className="field">Company<select name="company_id" defaultValue={companyId ?? ""} required>
          <option value="">Select company</option><CompanyOptions companies={companies} />
        </select></label>
        <label className="field">Credits<input name="credits" inputMode="decimal" type="number" step="0.000001" min="0.000001" required /></label>
        <label className="field">Reason<input name="reason" maxLength={500} required /></label>
      </div>
      <div className="actions"><button className="button button-primary">Record promotion</button></div>
    </form> : <Warning message="The company list is unavailable." />}
  </Panel>;
}


function ToolTariffLabels({ value }: { value: unknown }) {
  const tariffs = asRecord(value);
  const entries = Object.entries(tariffs ?? {});
  return entries.length ? <ul>
    {entries.map(([name, raw]) => {
      const tariff = asRecord(raw);
      return <li key={name}>{name} · {money(tariff?.usd_micros, "USD")} per {tally(tariff?.per_units)}</li>;
    })}
  </ul> : "—";
}

function ProviderRateRegistry({ data }: { data: unknown }) {
  const registry = asRecord(data);
  if (!registry) return <Panel title="Provider model rates and exchange rates">
    <Warning message="The owner rate registry is unavailable." />
  </Panel>;
  const models = recordRows(registry.model_rates);
  const exchange = recordRows(registry.fx_rates);
  return <>
    <Panel title="Provider model rates">
      <Records caption="Provider model rates in USD per million tokens" columns={[
        "Provider", "Model", "API", "Tier", "Effective (UTC)", "Input per million", "Cached input per million",
        "Output per million", "Reasoning per million", "Tool tariffs", "Rate source",
      ]} rows={models.map((row, i) => ({
        id: stringValue(row.id) ?? String(i),
        cells: [display(row.provider), display(row.model), display(row.api_family), display(row.service_tier),
          utcLabel(row.effective_at), money(row.input_usd_micros_per_million, "USD"), money(row.cached_input_usd_micros_per_million, "USD"),
          money(row.output_usd_micros_per_million, "USD"), money(row.reasoning_usd_micros_per_million, "USD"),
          <ToolTariffLabels key="tools" value={row.tool_rates} />, display(row.source)],
      }))} empty="No verified provider rates have been published." />
      <form action={publishOwnerModelRate} className="stack">
        <div className="form-grid">
          <label className="field">Provider<input name="provider" defaultValue="openai" maxLength={48} required /></label>
          <label className="field">Provider model ID<input name="model" maxLength={120} required /></label>
          <label className="field">API family<select name="api_family" defaultValue="responses">
            <option value="responses">Responses</option><option value="chat_completions">Chat Completions</option>
          </select></label>
          <label className="field">Service tier<input name="service_tier" defaultValue="default" maxLength={32} required /></label>
          <label className="field">Input per million ($)<input name="input_rate" type="number" inputMode="decimal" min="0" step="0.000001" required /></label>
          <label className="field">Cached input per million ($)<input name="cached_input_rate" type="number" inputMode="decimal" min="0" step="0.000001" /></label>
          <label className="field">Output per million ($)<input name="output_rate" type="number" inputMode="decimal" min="0" step="0.000001" required /></label>
          <label className="field">Separate reasoning rate per million ($)<input name="reasoning_rate" type="number" inputMode="decimal" min="0" step="0.000001" /></label>
          <label className="field">Verified rate source<input name="source" maxLength={1000} required /></label>
          <label className="field">Scheduled effective time (optional, UTC)<input name="effective_at" type="datetime-local" /></label>
        </div>
        <label className="field">Tool tariffs (optional, one tool, USD price and unit count per line)
          <textarea name="tool_rates" rows={2} maxLength={2000} placeholder="search, 0.002500, 1" />
        </label>
        <div className="actions"><button className="button button-primary">Publish model rate</button></div>
      </form>
    </Panel>
    <Panel title="USD to GBP exchange rates">
      <Records caption="Exchange rate versions" columns={["Effective (UTC)", "GBP per USD", "Recorded source"]}
        rows={exchange.map((row, i) => ({
          id: stringValue(row.id) ?? String(i),
          cells: [utcLabel(row.effective_at), scaled(row.gbp_per_usd_nanos, 9), display(row.source)],
        }))} empty="No verified exchange rates have been published." />
      <form action={publishOwnerFxRate} className="stack">
        <div className="form-grid">
          <label className="field">GBP per USD<input name="gbp_per_usd" type="number" inputMode="decimal" step="0.000000001" min="0.000000001" max="100" required /></label>
          <label className="field">Verified exchange rate source<input name="source" maxLength={1000} required /></label>
          <label className="field">Scheduled effective time (optional, UTC)<input name="effective_at" type="datetime-local" /></label>
        </div>
        <div className="actions"><button className="button button-primary">Publish exchange rate</button></div>
      </form>
    </Panel>
  </>;
}

function WalletFinancials({ summary }: { summary: NonNullable<ReturnType<typeof asRecord>> }) {
  const reconciliation = tally(summary.reconciled_requests) + " of " + tally(summary.settled_requests);
  const fundingUnknown = (integer(summary.unattributed_prepaid_requests) ?? BigInt(0)) > 0;
  return <>
    <Panel title="Wallet funding and refunds">
      <Facts caption="Wallet funding totals" rows={[
        ["Companies with a wallet", tally(summary.wallets)],
        ["Verified prepaid purchases", money(summary.top_up_cash_gbp_micros)],
        ["Purchased credits", credits(summary.purchased_credit_micros)],
        ["Promotional wallet credits granted", credits(summary.promotional_credit_micros)],
        ["Recorded refund value", money(summary.refund_gbp_micros)],
      ]} />
    </Panel>
    <Panel title="Settled usage and contribution">
      <Facts caption="AI usage charges and provider costs" rows={[
        ["Settled requests", tally(summary.settled_requests)],
        ["Total priced usage", money(summary.customer_charge_gbp_micros)],
        ["Prepaid priced usage", money(summary.prepaid_charge_gbp_micros)],
        ["Accrued pay-as-you-go charges", money(summary.payg_accrued_gbp_micros)],
        ["Standard provider cost", money(summary.standard_provider_cost_gbp_micros)],
        ["Reconciled GBP provider cost", money(summary.reconciled_provider_cost_gbp_micros)],
        ["Requests covered by GBP reconciliation", reconciliation],
        ["Requests requiring provider reconciliation", tally(summary.reconciliation_requests)],
        ["Unsettled charge difference", money(summary.pending_reconciliation_gbp_micros)],
        ["Priced usage contribution at standard cost", money(summary.list_contribution_gbp_micros)],
        ["Usage with attributable funding", money(summary.attributable_usage_gbp_micros)],
        ["Gross contribution on attributable usage", money(summary.gross_contribution_gbp_micros)],
        ["Gross margin on attributable usage", percent(summary.gross_margin_bps)],
        ["Funding attribution", fundingUnknown
          ? "Unavailable for " + tally(summary.unattributed_prepaid_requests) + " prepaid requests with mixed, adjusted or differently priced wallet credits."
          : "Calculated from attributable prepaid and recorded metered usage."],
      ]} />
    </Panel>
  </>;
}

function WalletAnalytics({ summary, filter }: { summary: NonNullable<ReturnType<typeof asRecord>>; filter: OwnerBillingFilter }) {
  const daily = recordRows(summary.daily);
  const categories = recordRows(summary.categories);
  const models = recordRows(summary.models);
  const largest = integer(summary.maximum_charge_gbp_micros);
  const average = integer(summary.mean_charge_gbp_micros);
  const concentrated = largest !== null && average !== null && average > 0
    && largest > average * BigInt(3) && (integer(summary.settled_requests) ?? BigInt(0)) >= 10;
  const leading = categories[0];
  const leadCount = integer(leading?.requests);
  const wallet = asRecord(summary.selected_wallet);
  const forecast = forecastOwnerWallet({
    billingMode: wallet?.mode, balanceCreditMicros: wallet?.balance_credit_micros,
    today: filter.today, daily: recordRows(summary.forecast_history),
  });
  return <>
    <Panel title="Daily settlement activity">
      <Records caption="Daily settled usage" columns={["Day (UTC)", "Settled requests", "Priced usage", "Standard provider cost"]}
        rows={daily.map((row, i) => ({
          id: stringValue(row.day) ?? String(i),
          cells: [display(row.day), tally(row.requests), money(row.charge_gbp_micros), money(row.standard_provider_cost_gbp_micros)],
        }))} />
    </Panel>
    <Panel title="Usage diagnostics and estimates">
      <Records caption="Structured query categories" columns={["Category", "Settled requests", "Priced usage"]}
        rows={categories.map((row, i) => ({
          id: stringValue(row.category) ?? String(i),
          cells: [(stringValue(row.category) ?? "Uncategorised").replaceAll("_", " "), tally(row.requests), money(row.charge_gbp_micros)],
        }))} />
      <Records caption="Metered model usage" columns={["Provider", "Model", "Calls", "Input tokens", "Cached input", "Output tokens", "Reasoning output", "Standard cost"]}
        rows={models.map((row, i) => ({
          id: String(i),
          cells: [display(row.provider), display(row.model), tally(row.calls), tally(row.input_tokens),
            tally(row.cached_tokens), tally(row.output_tokens), tally(row.reasoning_tokens), money(row.standard_provider_cost_gbp_micros)],
        }))} />
      <Facts caption="Estimate and usage findings" rows={[
        ["Average settled request", money(summary.mean_charge_gbp_micros)],
        ["Largest settled request", money(summary.maximum_charge_gbp_micros)],
        ...(concentrated ? [["Cost review", "The largest recorded request exceeds three times the period average. Review its model and usage mix."]] as Row[] : []),
        ["Repeated category", leading && leading.category !== "uncategorised" && leadCount !== null && leadCount >= 5
          ? "Review " + display(leading.category).replaceAll("_", " ") + " reporting for " + tally(leading.requests) + " requests in this period."
          : "No category reached five recorded requests in this period."],
        ["Method", "Recent mean across 14 complete UTC days of recorded settlements."],
        ...(forecast.status === "estimated" ? [
          ["Data range", forecast.from + " to " + forecast.through],
          ["Estimated 30-day priced usage", money(forecast.projectedThirtyDayChargeMicros)],
          ["Estimated 30-day credit requirement", credits(forecast.projectedThirtyDayCreditMicros)],
          ["Estimated credit shortfall", credits(forecast.projectedCreditShortfallMicros)],
          ["Estimated depletion date", forecast.estimatedDepletion ?? "Beyond the estimate window"],
          ["Next review", (integer(forecast.projectedCreditShortfallMicros) ?? BigInt(0)) > 0
            ? "Review the wallet allowance before committing further expenditure."
            : "Continue monitoring recorded credit consumption."],
        ] as Row[] : [["Estimate unavailable", forecast.reason]] as Row[]),
      ]} />
    </Panel>
  </>;
}

function WalletReconciliation({ summary }: { summary: NonNullable<ReturnType<typeof asRecord>> }) {
  const companies = recordRows(summary.companies);
  const events = recordRows(summary.recent_events);
  return <>
    <Panel title="Company-level reconciliation">
      <Records caption="Company billing reconciliation" columns={["Company", "Verified top-ups", "Promo credits", "Settled requests", "Priced usage", "Accrued PAYG", "Standard cost", "Reconciled GBP cost"]}
        rows={companies.map((row, i) => ({
          id: stringValue(row.company_id) ?? String(i),
          cells: [
            display(row.name), money(row.top_up_cash_gbp_micros), credits(row.promotional_credit_micros),
            tally(row.settled_requests), money(row.customer_charge_gbp_micros), money(row.payg_accrued_gbp_micros),
            money(row.standard_provider_cost_gbp_micros), money(row.reconciled_provider_cost_gbp_micros),
          ],
        }))} />
    </Panel>
    <Panel title="Latest wallet ledger events">
      <Records caption="Latest 50 matching wallet events" columns={["Reference", "Date (UTC)", "Company", "Event", "Recorded value", "Available credit change"]}
        rows={events.map((row, i) => ({
          id: stringValue(row.id) ?? String(i),
          cells: [display(row.id), utcLabel(row.created_at), display(row.company), display(row.kind), money(row.amount_gbp_micros), credits(row.balance_credit_micros)],
        }))} />
    </Panel>
  </>;
}

export function OwnerAiWalletBilling({ filter, companies, rates, registry, data, result, asOf, promotionKey }: {
  filter: OwnerBillingFilter;
  companies: Company[];
  rates: unknown;
  registry: unknown;
  data: unknown;
  result?: string | string[];
  asOf: string;
  promotionKey: string;
}) {
  const summary = asRecord(data);
  return <>
    <Feedback value={result} messages={feedback} />
    <UsageFilters filter={filter} companies={companies} />
    {summary ? <>
      <Panel title="Report basis">
        <Facts caption="Wallet reporting coverage" rows={[
          ["Reporting dates (UTC)", display(summary.from) + " through " + display(summary.to)],
          ["Data current as of", utcLabel(summary.as_of)],
          ["Billing coverage", "Company AI wallets, recorded funding and settled request usage."],
        ]} />
        <div className="actions"><LinkButton href="/owner">Core subscriptions and recurring revenue</LinkButton></div>
      </Panel>
      <WalletFinancials summary={summary} />
      <WalletAnalytics summary={summary} filter={filter} />
      <WalletReconciliation summary={summary} />
    </> : <Warning message="Recorded wallet usage and reconciliation are unavailable." />}
    <WalletPolicy data={rates} filter={filter} asOf={asOf} />
    <WalletPromotion companies={companies} companyId={filter.companyId} requestKey={promotionKey} />
    <ProviderRateRegistry data={registry} />
  </>;
}
