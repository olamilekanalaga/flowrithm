import { redirect } from "next/navigation";
import { Card, Notice, PageTitle } from "@/components/ui";
import { requireCompanyAdmin, requireUser } from "@/lib/saas/access";
import { employmentRequirements } from "@/lib/saas/employment";

async function saveRequirements(companyId: string, form: FormData) {
  "use server";
  const { client } = await requireCompanyAdmin(companyId);
  const required = form.getAll("required").filter((kind): kind is string => typeof kind === "string");
  const { error } = await client.rpc("set_employment_requirements", { p_company_id: companyId, p_required: required });
  redirect("/app/projects/compliance?" + (error ? "error=1" : "saved=1"));
}

export default async function Compliance({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { client, user } = await requireUser();
  const { data: memberships, error } = await client.from("company_memberships").select("company_id")
    .eq("user_id", user.id).eq("status", "approved").eq("role", "company_admin");
  const ids = (memberships ?? []).map(row => row.company_id);
  const [companies, requirements, query] = await Promise.all([
    ids.length ? client.from("companies").select("id, name").in("id", ids).order("name") : { data: [], error: null },
    ids.length ? client.from("employment_requirements").select("company_id, kind, required").in("company_id", ids) : { data: [], error: null },
    searchParams,
  ]);
  return <main className="site-container">
    <PageTitle title="Employment settings" />
    {error || companies.error || requirements.error || query.error ? <Notice title="Employment settings could not be loaded or saved." tone="negative" /> : null}
    {query.saved && <Notice title="Requirements saved." tone="positive" />}
    <Notice title="Document collection disabled">These settings record company requirements for review.</Notice>
    {!companies.data?.length && <Card title="No manageable companies">Approved company administrators can configure requirements.</Card>}
    {companies.data?.map(company => <Card key={company.id} title={company.name}>
      <form action={saveRequirements.bind(null, company.id)} className="stack">
        <div className="table-scroll" role="region" aria-label="Employment requirements table" tabIndex={0}>
          <table aria-label="Employment requirements">
            <thead><tr><th scope="col">Item</th><th scope="col">Required</th></tr></thead>
            <tbody>{Object.entries(employmentRequirements).map(([kind, label]) => <tr key={kind}>
              <th scope="row">{label}</th>
              <td><input type="checkbox" name="required" value={kind} aria-label={"Require " + label}
                defaultChecked={requirements.data?.some(item => item.company_id === company.id && item.kind === kind && item.required)} /></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="actions"><button className="button button-primary">Save requirements</button></div>
      </form>
    </Card>)}
  </main>;
}
