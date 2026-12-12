import { dateLabel, Feedback, LinkButton, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { Field } from "@/components/ui";
import { authPath } from "@/lib/saas/forms";
import { companyBillingScope } from "../scope";
import { submitIntegrationEnquiry } from "./actions";

const feedback = {
  invalid: { text: "Check the contact details and select only active sites from this company.", error: true },
  failed: { text: "The integration request could not be submitted. Try again.", error: true },
  throttled: { text: "Too many recent enquiries. Try again later.", error: true },
  sent: { text: "Integration request submitted for sales review." },
};

type Enquiry = { id: string; provider_name: string; stage: string; contact_name: string; created_at: string; sites: string[] };

export default async function CompanyIntegrationsPage({ searchParams }: {
  searchParams: Promise<{ company?: string | string[]; result?: string | string[] }>;
}) {
  const query = await searchParams;
  const { client, company, user } = await companyBillingScope(query.company);
  const [sites, profile, requests] = await Promise.all([
    client.from("projects").select("id,name").eq("company_id", company.id).eq("status", "active").order("name"),
    client.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    client.rpc("company_integration_enquiries", { p_company_id: company.id }),
  ]);
  const enquiries = (Array.isArray(requests.data) ? requests.data : []) as Enquiry[];
  return <main className="site-container stack">
    <header className="page-heading">
      <div><h1>External integrations</h1><p className="page-subtitle">{company.name}</p></div>
      <LinkButton href={authPath("/app/billing", { company: company.id })}>Back to billing</LinkButton>
    </header>
    <Feedback value={query.result} messages={feedback} />
    <Panel title="Request integration">
      <p className="subtle">Custom pricing is quoted separately. Describe the data requirements without adding API keys or credentials.</p>
      {sites.error ? <Warning message="Active sites could not be loaded." /> : <form action={submitIntegrationEnquiry.bind(null, company.id)} className="stack">
        <input type="hidden" name="requestId" value={crypto.randomUUID()} />
        <div className="form-grid">
          <Field label="Integration provider"><input name="provider" minLength={2} maxLength={120} required /></Field>
          <Field label="Expected usage"><input name="expectedUsage" minLength={2} maxLength={500} required /></Field>
          <Field label="Business requirement"><textarea name="requirement" minLength={2} maxLength={1500} rows={4} required /></Field>
          <Field label="Required data"><textarea name="requiredData" minLength={2} maxLength={1500} rows={4} required /></Field>
          <Field label="Contact person"><input name="contactName" autoComplete="name" minLength={2} maxLength={120}
            defaultValue={profile.data?.full_name || ""} required /></Field>
          <Field label="Work email"><input name="contactEmail" type="email" autoComplete="email" maxLength={254} defaultValue={user.email ?? ""} required /></Field>
        </div>
        <fieldset className="stack">
          <legend>Intended sites</legend>
          <p className="subtle">Leave all sites unselected for a company-wide enquiry.</p>
          {sites.data?.map(site => <label key={site.id} className="flex items-center gap-2">
            <input name="siteId" type="checkbox" value={site.id} />{site.name}
          </label>)}
        </fieldset>
        <div className="actions"><button className="button button-primary">Request quote</button></div>
      </form>}
    </Panel>
    <Panel title="Integration enquiries">
      {requests.error ? <Warning message="Previous enquiries are unavailable." /> : <Records caption="Company integration enquiries"
        columns={["Provider", "Sites", "Contact", "Requested", "Status"]}
        rows={enquiries.map(item => ({ id: item.id, cells: [
          item.provider_name, item.sites.length ? item.sites.join(", ") : "Company-wide", item.contact_name,
          dateLabel(item.created_at), <Status key="status" value={item.stage} />,
        ] }))}
        empty="No integration enquiries submitted"
      />}
    </Panel>
  </main>;
}
