import { Details, Feedback, LinkButton, Panel, Records, Warning, moneyLabel } from "@/app/owner/_ui";
import { Badge, Field, Notice } from "@/components/ui";
import { formatWalletMicros, walletDecimalFromMicros, walletStatuses } from "@/features/saas/ai-wallet/model";
import { authPath, employeeRoles, roleLabel } from "@/lib/saas/forms";
import { stripeTestBillingConfigured } from "@/lib/saas/stripe-test";
import { TestCheckout, TestPaygSetup } from "../checkout";
import { companyBillingScope } from "../scope";
import { saveWalletControls, saveWalletTeamVisibility } from "./actions";
import { departments, periods, roleDepartment, walletFilters, type WalletFilters } from "./filters";
import { TeamTable } from "./team-table";
import { UsageChart } from "./usage-chart";
import { walletDateTime, type CompanyWallet, type UsageBreakdown, type WalletAccessRequest, type WalletActivity,
  type WalletControl, type WalletLedgerEntry, type WalletPackage } from "./wallet-data";

const transactionLabels: Record<string, string> = {
  purchase: "Package purchase", promotion: "Promotional credit", reservation: "Request reservation",
  consumption: "AI consumption", release: "Reservation release", refund: "Refund", adjustment: "Authorised adjustment",
};

const results = {
  saved: { text: "Wallet controls saved." },
  "visibility-saved": { text: "Site usage visibility saved." },
  invalid: { text: "Choose a company scope and valid GBP limits and model identifiers.", error: true },
  failed: { text: "Wallet controls could not be saved. Try again.", error: true },
};

const billingScope = { company_admin: "Company Admin", ...employeeRoles };
const chartTitles: Record<UsageBreakdown["kind"], string> = {
  day: "Daily expenditure", site: "Site consumption", department: "Department consumption", employee: "Employee consumption",
};

function currentStatus(wallet: CompanyWallet) {
  const status = walletStatuses[wallet.access_status];
  return status ? <Badge tone={status.tone}>{status.label}</Badge> : "—";
}

function estimatedDays(wallet: CompanyWallet, daily: string | null) {
  if (wallet.billing_mode !== "prepaid" || !daily || !/^\d+$/.test(daily) || BigInt(daily) <= BigInt(0)) return "Insufficient recorded history";
  if (!/^\d+$/.test(wallet.available_credit_micros)) return "—";
  const days = BigInt(wallet.available_credit_micros) / BigInt(daily);
  return days < BigInt(1) ? "Less than one day" : new Intl.NumberFormat("en-GB").format(days) + (days === BigInt(1) ? " day" : " days");
}

function signedMicros(value: string, currency = false) {
  return value.startsWith("-") ? "−" + formatWalletMicros(value.slice(1), currency) : formatWalletMicros(value, currency);
}

function entryCells(entry: WalletLedgerEntry) {
  return [
    walletDateTime(entry.created_at), transactionLabels[entry.entry_type] ?? "Wallet entry", entry.site_name,
    signedMicros(entry.balance_credit_micros), signedMicros(entry.held_credit_micros),
    signedMicros(entry.payg_held_gbp_micros, true), formatWalletMicros(entry.amount_gbp_micros, true),
  ];
}

function targetId(control: WalletControl) {
  if (control.employee_id) return "employee:" + control.employee_id;
  return control.role ? "role:" + control.role : "company";
}

function limitInput(value: string | null | undefined) {
  return walletDecimalFromMicros(value ?? null) ?? "";
}

function FilterForm({ companyId, filters, staff, sites }: {
  companyId: string; filters: ReturnType<typeof walletFilters>; staff: WalletActivity["staff"]; sites: { id: string; name: string }[];
}) {
  return <form className="toolbar" method="get" action="/app/billing/ai">
    <input type="hidden" name="company" value={companyId} />
    <Field label="Period">
      <select name="period" aria-label="Period" defaultValue={filters.period}>
        {Object.entries(periods).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select>
    </Field>
    <Field label="From date (custom)"><input name="from" type="date" defaultValue={filters.from} /></Field>
    <Field label="To date (custom)"><input name="to" type="date" defaultValue={filters.to} /></Field>
    <Field label="Site">
      <select name="site" defaultValue={filters.site ?? ""}>
        <option value="">All sites</option>
        {sites.map(site => <option value={site.id} key={site.id}>{site.name}</option>)}
      </select>
    </Field>
    <Field label="Department">
      <select name="department" defaultValue={filters.department ?? ""}>
        <option value="">All departments</option>
        {Object.entries(departments).map(([id, department]) => <option value={id} key={id}>{department.title}</option>)}
      </select>
    </Field>
    <Field label="Employee">
      <select name="employee" defaultValue={filters.employee ?? ""}>
        <option value="">All employees</option>
        {staff.map(employee => <option value={employee.id} key={employee.id}>{employee.full_name}</option>)}
      </select>
    </Field>
    <button className="button button-secondary">Apply usage filters</button>
  </form>;
}

function WalletSettings({ companyId, activity, selected, result, visibility }: {
  companyId: string; activity: WalletActivity; selected: string | undefined; result: string | string[] | undefined; visibility: boolean | null;
}) {
  const scopes = [
    { id: "company", name: "Entire company" },
    ...Object.entries(billingScope).map(([role, name]) => ({ id: "role:" + role, name: "Role · " + name })),
    ...activity.staff.map(member => ({ id: "employee:" + member.id, name: "Employee · " + member.full_name })),
  ];
  const target = scopes.find(scope => scope.id === selected) ?? scopes[0];
  const control = activity.controls.find(item => targetId(item) === target.id);

  return <Panel title="Access and spending controls" id="controls">
    <Feedback value={result} messages={results} />
    {visibility === null ? <Warning message="Site usage visibility is unavailable." /> :
      <form className="stack" action={saveWalletTeamVisibility.bind(null, companyId)}>
        <label className="flex items-start gap-2">
          <input name="shareSiteUsage" type="checkbox" defaultChecked={visibility} />
          <span>Show site-level team usage totals to authorised Ask AI users</span>
        </label>
        <p className="subtle">This shares aggregate totals for an employee’s assigned site.</p>
        <div className="actions"><button className="button button-secondary">Save site usage visibility</button></div>
      </form>}
    <Records caption="Current AI wallet controls" columns={["Scope", "Access", "Daily limit", "Monthly limit", "Per-request limit", "Model allowlist"]}
      rows={activity.controls.map(item => ({ id: targetId(item), cells: [
        item.employee_id ? item.employee_name ?? "Former employee" : item.role ? roleLabel(item.role) : "Entire company",
        <Badge key="status" tone={item.enabled ? "positive" : "neutral"}>{item.enabled ? "Enabled" : "Suspended"}</Badge>,
        formatWalletMicros(item.daily_limit_gbp_micros, true), formatWalletMicros(item.monthly_limit_gbp_micros, true),
        formatWalletMicros(item.request_limit_gbp_micros, true), item.allowed_models?.join(", ") ?? "No scope restriction",
      ] }))}
      empty="No additional wallet limits configured"
    />
    <form action="/app/billing/ai#controls" method="get" className="toolbar">
      <input type="hidden" name="company" value={companyId} />
      <Field label="Control scope">
        <select name="control" defaultValue={target.id}>
          {scopes.map(scope => <option key={scope.id} value={scope.id}>{scope.name}</option>)}
        </select>
      </Field>
      <button className="button button-secondary">Choose scope</button>
    </form>
    <form key={target.id} action={saveWalletControls.bind(null, companyId)} className="stack">
      <input type="hidden" name="target" value={target.id} />
      <h3>{target.name}</h3>
      <label className="flex items-center gap-2">
        <input name="enabled" type="checkbox" defaultChecked={control?.enabled ?? target.id !== "role:traffic_marshal"} /> Allow Ask AI
      </label>
      <div className="form-grid">
        <Field label="Daily spending limit (£)"><input name="daily" type="number" min="0.01" max="1000000" step="0.01" defaultValue={limitInput(control?.daily_limit_gbp_micros)} /></Field>
        <Field label="Monthly spending limit (£)"><input name="monthly" type="number" min="0.01" max="1000000" step="0.01" defaultValue={limitInput(control?.monthly_limit_gbp_micros)} /></Field>
        <Field label="Maximum per request (£)"><input name="perRequest" type="number" min="0.01" max="1000000" step="0.01" defaultValue={limitInput(control?.request_limit_gbp_micros)} /></Field>
        <Field label="Allowed model IDs" hint="Separate identifiers with commas. Blank applies no extra model restriction.">
          <input name="models" maxLength={2500} defaultValue={control?.allowed_models?.join(", ") ?? ""} />
        </Field>
      </div>
      <div className="actions"><button className="button button-primary">Save wallet controls</button></div>
    </form>
  </Panel>;
}

export default async function CompanyWalletPage({ searchParams }: {
  searchParams: Promise<WalletFilters & { control?: string | string[]; checkout?: string | string[]; payg?: string | string[] }>;
}) {
  const query = await searchParams;
  const { client, company, companies } = await companyBillingScope(query.company);
  const filters = walletFilters(query);
  const [balance, usage, requestQueue, packageQuote, projects, teamVisibility] = await Promise.all([
    client.rpc("company_ai_wallet", { p_company_id: company.id }),
    client.rpc("company_ai_wallet_activity", {
      p_company_id: company.id, p_from: filters.start, p_to: filters.end, p_project_id: filters.site,
      p_actor_id: filters.employee, p_roles: filters.department ? departments[filters.department].roles : null,
    }),
    client.rpc("company_ai_wallet_access_requests", { p_company_id: company.id }),
    client.rpc("ai_wallet_package_quote", { p_company_id: company.id }),
    client.from("projects").select("id,name").eq("company_id", company.id).order("name"),
    client.rpc("company_ai_wallet_team_visibility", { p_company_id: company.id }),
  ]);
  const wallet = balance.error ? null : balance.data as CompanyWallet | null;
  const activity = usage.error ? null : usage.data as WalletActivity | null;
  const quote = packageQuote.error ? null : packageQuote.data as WalletPackage | null;
  const requests = (Array.isArray(requestQueue.data) ? requestQueue.data : []) as WalletAccessRequest[];
  const testBilling = stripeTestBillingConfigured();

  return <main className="site-container stack">
    <header className="page-heading">
      <div><h1>AI Wallet and Billing</h1><p className="page-subtitle">{company.name}</p></div>
      <LinkButton href={authPath("/app/billing", { company: company.id })}>Back to Core billing</LinkButton>
    </header>
    {companies.length > 1 && <form method="get" action="/app/billing/ai" className="toolbar">
      <Field label="Company">
        <select name="company" defaultValue={company.id}>
          {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field>
      <button className="button button-secondary">View company wallet</button>
    </form>}
    {query.checkout === "pending" && <Notice tone="warning" title="Payment verification pending">The wallet updates once the payment provider confirms the test purchase.</Notice>}
    {query.checkout === "cancelled" && <Notice title="Test checkout cancelled" />}
    {query.payg === "pending" && <Notice tone="warning" title="Payment method verification pending">The test spending period starts once the payment method is verified.</Notice>}
    {query.payg === "cancelled" && <Notice title="Test payment setup cancelled" />}
    <Panel title="Wallet overview">
      {wallet ? <Details caption="Company AI wallet" items={[
        { label: "Wallet status", value: currentStatus(wallet) },
        { label: "Billing mode", value: wallet.billing_mode === "payg" ? "Pay-as-you-go" : "Prepaid" },
        { label: "Available credits", value: formatWalletMicros(wallet.available_credit_micros) },
        { label: "Equivalent balance", value: formatWalletMicros(wallet.available_gbp_micros, true) },
        { label: "Total credits purchased", value: formatWalletMicros(wallet.purchased_credit_micros) },
        { label: "Total credits consumed", value: formatWalletMicros(wallet.consumed_credit_micros) },
        { label: "Remaining percentage", value: wallet.remaining_percent === null ? "—" : wallet.remaining_percent + "%" },
        { label: "Last top-up", value: walletDateTime(wallet.last_top_up_at) },
        { label: "Estimated prepaid allowance", value: wallet.billing_mode === "payg"
          ? "—" : estimatedDays(wallet, activity?.trailing_daily_credit_micros ?? null) },
      ]} /> : <Warning message="The company AI wallet is unavailable." />}
    </Panel>
    <Panel title="Funding options" id="funding">
      <div className="detail-grid">
        <div className="stack">
          <h3>Prepaid AI package</h3>
          {quote ? <Details caption="AI package quote" items={[
            { label: "One-time price", value: moneyLabel(quote.amount_minor, quote.currency) },
            { label: "Credits per package", value: formatWalletMicros(quote.credit_micros) },
          ]} /> : <Warning message="The current AI package quote is unavailable." />}
          <div className="actions">
            <TestCheckout key={company.id} kind="ai_package" companyId={company.id} enabled={testBilling && !!quote}>
              Purchase AI package in test mode
            </TestCheckout>
          </div>
          {wallet?.billing_mode === "payg" && <p className="subtle">A verified package purchase switches AI billing to prepaid.</p>}
          {!testBilling && <p className="subtle">Test checkout is currently unavailable.</p>}
        </div>
        <div className="stack">
          <h3>Pay-as-you-go</h3>
          <Details caption="Pay-as-you-go period" items={[
            { label: "Status", value: wallet?.billing_mode === "payg"
              ? <Badge tone={wallet.access_status === "spending_limit_reached" ? "warning" : "positive"}>
                {wallet.access_status === "spending_limit_reached" ? "Spending limit reached" : "Pay-as-you-go active"}
              </Badge> : <Badge>Not enabled</Badge> },
            { label: "Approved spending cap", value: formatWalletMicros(wallet?.payg_limit_gbp_micros ?? null, true) },
            { label: "Recorded expenditure", value: formatWalletMicros(wallet?.payg_spent_gbp_micros ?? null, true) },
            { label: "Available spending cap", value: formatWalletMicros(wallet?.payg_available_gbp_micros ?? null, true) },
            { label: "Period ends", value: walletDateTime(wallet?.payg_period_ends_at ?? null) },
          ]} />
          {wallet && wallet.billing_mode !== "payg" && <TestPaygSetup key={company.id} companyId={company.id} enabled={testBilling} />}
        </div>
      </div>
    </Panel>
    <Panel title="AI access requests">
      {requestQueue.error ? <Warning message="AI access requests are unavailable." /> : <Records caption="Company AI access requests"
        columns={["Employee", "Role", "Department", "Site", "Requested", "Status", "Restored", "Action"]}
        rows={requests.map(item => ({ id: item.id, cells: [
          item.employee_name, roleLabel(item.role), roleDepartment(item.role), item.site_name, walletDateTime(item.requested_at),
          <Badge key="state" tone={item.status === "pending" ? "warning" : "positive"}>
            {item.status === "pending" ? "Awaiting approval" : "Access restored"}
          </Badge>, walletDateTime(item.restored_at),
          item.status === "pending" ? <LinkButton key="review" href="#funding">Review funding</LinkButton> : "—",
        ] }))}
        empty="No AI access requests"
      />}
    </Panel>
    <Panel title="Team consumption">
      <FilterForm companyId={company.id} filters={filters} staff={activity?.staff ?? []} sites={projects.data ?? []} />
      {filters.invalidCustom && <Notice tone="warning" title="Choose a valid custom date range of up to one year. The current month is shown." />}
      {activity ? <>
        <Details caption="Filtered usage totals" items={[
          { label: "AI requests started", value: activity.requests },
          { label: "Settled expenditure", value: formatWalletMicros(activity.charge_gbp_micros, true) },
          { label: "Settled credits consumed", value: formatWalletMicros(activity.credit_micros) },
        ]} />
        {activity.team_count > activity.team.length && <p className="subtle">Showing the highest-spend rows. Narrow the filters to see more.</p>}
        <TeamTable rows={activity.team} />
      </> : <Warning message="Team consumption could not be loaded." />}
    </Panel>
    {activity && activity.breakdowns.length > 0 && <>
      <Panel title="Consumption breakdown">
        <Records caption="AI consumption breakdown" columns={["Group", "Period or scope", "Requests", "Expenditure"]}
          rows={activity.breakdowns.map((item, index) => ({ id: item.kind + "-" + index, cells: [
            chartTitles[item.kind], item.label, item.requests, formatWalletMicros(item.charge_gbp_micros, true),
          ] }))}
        />
      </Panel>
      <div className="detail-grid">
        {(Object.entries(chartTitles) as [UsageBreakdown["kind"], string][]).map(([kind, title]) =>
          <UsageChart key={kind} title={title} rows={activity.breakdowns.filter(row => row.kind === kind)
            .slice(kind === "day" ? -31 : 0, kind === "day" ? undefined : 12)
            .map(row => ({ label: row.label, charge: row.charge_gbp_micros }))} />)}
      </div>
    </>}
    <Panel title="Billing history">
      {activity ? <Records caption="Company AI wallet ledger for selected dates"
        columns={["Recorded", "Transaction", "Site", "Credit change", "Credit hold change", "Pay-as-you-go hold", "Amount or hold"]}
        rows={activity.history.map(entry => ({ id: entry.id, cells: entryCells(entry) }))}
        empty="No wallet transactions in this period"
      /> : <Warning message="Wallet transactions could not be loaded." />}
    </Panel>
    {activity && <WalletSettings companyId={company.id} activity={activity}
      selected={typeof query.control === "string" ? query.control : undefined} result={query.result}
      visibility={teamVisibility.error || typeof teamVisibility.data !== "boolean" ? null : teamVisibility.data} />}
  </main>;
}
