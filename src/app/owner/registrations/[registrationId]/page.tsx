import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/saas/access";
import { reviewRegistration } from "../../actions";
import { dateLabel, Details, Feedback, LinkButton, Panel, Status, Warning } from "../../_ui";
import { uuid } from "../../_inputs";

const results = {
  invalid: { text: "Add a decision note when rejecting a registration.", error: true },
  failed: { text: "The decision was not saved. Check whether another reviewer has already acted.", error: true },
  saved: { text: "Registration decision saved." },
};

export default async function RegistrationReview({ params, searchParams }: {
  params: Promise<{ registrationId: string }>;
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client, user } = await requireOwner();
  const registrationId = uuid((await params).registrationId);
  if (!registrationId) notFound();
  const { result } = await searchParams;
  const application = await client.from("company_applications")
    .select("company_id,applicant_user_id,status,decision_note,reviewed_at,created_at").eq("id", registrationId).maybeSingle();
  if (application.error) return <main className="site-container"><Warning /><LinkButton href="/owner#registrations">Back to registrations</LinkButton></main>;
  if (!application.data) notFound();

  const record = application.data;
  const [company, details] = await Promise.all([
    client.from("companies").select("name,registration_number,contact_name,contact_email,status").eq("id", record.company_id).maybeSingle(),
    client.from("company_registration_details").select("contact_phone,registered_address,registered_postcode")
      .eq("company_id", record.company_id).maybeSingle(),
  ]);
  if (company.error || details.error) return <main className="site-container"><Warning /><LinkButton href="/owner#registrations">Back to registrations</LinkButton></main>;
  if (!company.data) notFound();

  return (
    <main className="site-container">
      <header className="page-heading">
        <div><p className="eyebrow">Company registration</p><h1>{company.data.name}</h1></div>
        <LinkButton href="/owner#registrations">Back to registrations</LinkButton>
      </header>
      <Feedback value={result} messages={results} />
      <Panel title="Registration details">
        <Details caption="Company registration details" items={[
          { label: "Companies House registration number", value: company.data.registration_number },
          { label: "Authorised representative", value: company.data.contact_name },
          { label: "Work email", value: company.data.contact_email },
          { label: "Company phone number", value: details.data?.contact_phone },
          { label: "Registered company address", value: details.data?.registered_address },
          { label: "Company postcode", value: details.data?.registered_postcode },
          { label: "Submitted", value: dateLabel(record.created_at) },
          { label: "Application status", value: <Status value={record.status} /> },
          { label: "Reviewed", value: dateLabel(record.reviewed_at) },
          { label: "Decision note", value: record.decision_note },
        ]} />
      </Panel>
      {record.status === "pending" && record.applicant_user_id && record.applicant_user_id !== user.id && (
        <Panel title="Record a decision">
          <form className="stack" action={reviewRegistration.bind(null, registrationId)}>
            <label className="field">Decision note (required for rejection)<textarea name="note" maxLength={500} /></label>
            <div className="actions">
              <button name="decision" value="approve" className="button button-primary">Approve registration</button>
              <button name="decision" value="reject" className="button button-secondary">Reject registration</button>
            </div>
          </form>
        </Panel>
      )}
    </main>
  );
}
