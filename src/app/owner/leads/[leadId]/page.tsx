import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/saas/access";
import { uuid } from "../../_inputs";
import { dateLabel, Details, Feedback, LinkButton, Panel, Status, Warning } from "../../_ui";
import { updateLeadStage } from "../actions";
import { leadKindLabel, leadStages } from "../_stages";

const results = {
  invalid: { text: "Choose a valid lead stage.", error: true },
  failed: { text: "The lead stage could not be saved.", error: true },
  saved: { text: "Lead stage updated." },
};

export default async function WebsiteLeadPage({ params, searchParams }: {
  params: Promise<{ leadId: string }>;
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const id = uuid((await params).leadId);
  if (!id) notFound();
  const { result } = await searchParams;
  const [{ data: lead, error }, { data: integration }] = await Promise.all([
    client.from("website_leads")
      .select("id,kind,full_name,company_name,work_email,phone,job_title,preferred_date,message,stage,created_at,updated_at")
      .eq("id", id).maybeSingle(),
    client.rpc("owned_integration_enquiry", { p_lead_id: id }),
  ]);
  if (error) return <main className="site-container"><Warning message="The enquiry could not be loaded." /><LinkButton href="/owner/leads">Back to leads</LinkButton></main>;
  if (!lead) notFound();

  return (
    <main className="site-container">
      <header className="page-heading">
        <div><p className="eyebrow">{leadKindLabel(lead.kind)}</p><h1>{lead.full_name}</h1></div>
        <LinkButton href="/owner/leads">Back to leads</LinkButton>
      </header>
      <Feedback value={result} messages={results} />
      <Panel title="Enquiry details">
        <Details caption="Website enquiry details" items={[
          { label: "Company", value: lead.company_name },
          { label: "Job title", value: lead.job_title },
          { label: "Work email", value: lead.work_email },
          { label: "Phone", value: lead.phone },
          { label: "Preferred date", value: dateLabel(lead.preferred_date) },
          { label: "Received", value: dateLabel(lead.created_at) },
          { label: "Updated", value: dateLabel(lead.updated_at) },
          { label: "Stage", value: <Status value={lead.stage} /> },
          { label: "Message", value: lead.message ? <p className="whitespace-pre-wrap">{lead.message}</p> : null },
        ]} />
      </Panel>
      {integration && <Panel title="External integration">
        <Details caption="Requested integration" items={[
          { label: "Provider", value: integration.provider_name },
          { label: "Business requirement", value: integration.business_requirement },
          { label: "Required data", value: integration.required_data },
          { label: "Intended sites", value: integration.sites?.length ? integration.sites.join(", ") : "Company-wide" },
          { label: "Expected usage", value: integration.expected_usage },
        ]} />
      </Panel>}
      <Panel title="Update lead stage">
        <form action={updateLeadStage.bind(null, id)} className="stack">
          <label className="field">Stage
            <select name="stage" defaultValue={lead.stage} required>
              {leadStages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className="actions"><button className="button button-primary">Save stage</button></div>
        </form>
      </Panel>
    </main>
  );
}
