import Link from "next/link";
import { requireOwner } from "@/lib/saas/access";
import { dateLabel, LinkButton, Panel, Records, Status, Warning } from "../_ui";
import { isLeadStage, leadKindLabel, leadKinds, leadStages } from "./_stages";

const recordsPerPage = 25;
const registrationStages = ["company_registered", "company_approved", "subscription_activated", "paying_customer"];
const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });

function leadsPageUrl(kind: string, stage: string, page: number) {
  const query = new URLSearchParams();
  if (kind) query.set("kind", kind);
  if (stage) query.set("stage", stage);
  if (page > 1) query.set("page", String(page));
  return "/owner/leads" + (query.size ? "?" + query : "");
}

function conversion(numerator: number | null, denominator: number | null) {
  return numerator !== null && denominator ? percent.format(numerator / denominator) : "—";
}

export default async function WebsiteLeadsPage({ searchParams }: {
  searchParams: Promise<{ kind?: string | string[]; stage?: string | string[]; page?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const query = await searchParams;
  const kind = typeof query.kind === "string" && leadKinds.some(([value]) => value === query.kind) ? query.kind : "";
  const stage = typeof query.stage === "string" && isLeadStage(query.stage) ? query.stage : "";
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const start = (page - 1) * recordsPerPage;
  let listings = client.from("website_leads")
    .select("id,kind,full_name,company_name,work_email,preferred_date,stage,created_at", { count: "exact" })
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + recordsPerPage - 1);
  if (kind) listings = listings.eq("kind", kind);
  if (stage) listings = listings.eq("stage", stage);

  const [leads, total, demos, contacts, registered, paying] = await Promise.all([
    listings,
    client.from("website_leads").select("id", { count: "exact", head: true }),
    client.from("website_leads").select("id", { count: "exact", head: true }).eq("kind", "demo"),
    client.from("website_leads").select("id", { count: "exact", head: true }).eq("kind", "contact"),
    client.from("website_leads").select("id", { count: "exact", head: true }).in("stage", registrationStages),
    client.from("website_leads").select("id", { count: "exact", head: true }).eq("stage", "paying_customer"),
  ]);
  const totalLeads = total.count;
  const matches = leads.count ?? 0;
  const next = start + recordsPerPage < matches;

  return (
    <main className="site-container">
      <header className="page-heading">
        <div><h1>Website leads</h1><p className="page-subtitle">Demo requests and contact enquiries</p></div>
        <LinkButton href="/owner">Back to dashboard</LinkButton>
      </header>
      {[total.error, demos.error, contacts.error, registered.error, paying.error].some(Boolean)
        && <Warning message="Some lead totals could not be loaded." />}
      <div className="metrics" aria-label="All website submissions">
        <div className="metric"><p>Total leads</p><strong>{totalLeads ?? "—"}</strong></div>
        <div className="metric"><p>Demo requests</p><strong>{demos.count ?? "—"}</strong></div>
        <div className="metric"><p>Contact enquiries</p><strong>{contacts.count ?? "—"}</strong></div>
        <div className="metric"><p>Lead-to-paying conversion</p><strong>{conversion(paying.count, totalLeads)}</strong></div>
      </div>
      <Panel title="Lead conversion">
        <Records caption="Lead conversion across all website submissions" columns={["Current milestone", "Leads", "Share of all leads"]}
          rows={[
            { id: "registered", cells: ["Company registered or later", registered.count ?? "—", conversion(registered.count, totalLeads)] },
            { id: "paying", cells: ["Marked as paying customer", paying.count ?? "—", conversion(paying.count, totalLeads)] },
          ]}
        />
      </Panel>
      <Panel title="Enquiries">
        <form method="get" action="/owner/leads" className="toolbar">
          <label className="field">Enquiry type
            <select name="kind" defaultValue={kind}>
              <option value="">All types</option>
              {leadKinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">Stage
            <select name="stage" defaultValue={stage}>
              <option value="">All stages</option>
              {leadStages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button className="button button-secondary">Apply filters</button>
          {(kind || stage) && <LinkButton href="/owner/leads">Clear filters</LinkButton>}
        </form>
        {leads.error ? <Warning message="Website enquiries could not be loaded." /> : <Records
          caption="Website enquiries"
          columns={["Name", "Company", "Work email", "Type", "Preferred date", "Stage", "Received"]}
          rows={(leads.data ?? []).map((lead) => ({ id: lead.id, cells: [
            <Link key="lead" href={`/owner/leads/${lead.id}`}>{lead.full_name}</Link>,
            lead.company_name ?? "—", lead.work_email, leadKindLabel(lead.kind), dateLabel(lead.preferred_date),
            <Status key="status" value={lead.stage} />, dateLabel(lead.created_at),
          ] }))}
          empty="No enquiries match these filters"
        />}
        {(page > 1 || next) && <nav className="actions" aria-label="Enquiry pages">
          {page > 1 && <LinkButton href={leadsPageUrl(kind, stage, page - 1)}>Previous page</LinkButton>}
          {next && <LinkButton href={leadsPageUrl(kind, stage, page + 1)}>Next page</LinkButton>}
        </nav>}
      </Panel>
    </main>
  );
}
