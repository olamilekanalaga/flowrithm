import Link from "next/link";
import { MetricCards } from "@/components/ui";
import { RecordsBarChart } from "@/components/records-charts";
import { requireUser } from "@/lib/saas/access";
import { dateLabel, Feedback, LinkButton, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { createProject } from "./actions";

type Project = { id: string; company_id: string; name: string; location: string; status: string; created_at: string };
type Company = { id: string; name: string; status: string };

const results = {
  invalid: { text: "Choose a company and provide a project name and location.", error: true },
  failed: { text: "The project could not be created. Check your company access and try again.", error: true },
};

export default async function ProjectsPage({ searchParams }: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client, user } = await requireUser();
  const { result } = await searchParams;
  const [projectResponse, companyRoles, projectRoles, registrationResponse] = await Promise.all([
    client.from("projects").select("id,company_id,name,location,status,created_at").order("created_at", { ascending: false }).limit(100),
    client.from("company_memberships").select("company_id").eq("user_id", user.id).eq("role", "company_admin").eq("status", "approved"),
    client.from("project_memberships").select("project_id").eq("user_id", user.id).eq("role", "site_manager").eq("status", "approved"),
    client.from("company_applications").select("status,created_at").eq("applicant_user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const projects: Project[] = projectResponse.data ?? [];
  const managedCompanyIds = new Set((companyRoles.data ?? []).map(({ company_id }) => company_id as string));
  const managedProjectIds = new Set((projectRoles.data ?? []).map(({ project_id }) => project_id as string));
  const companyIds = [...new Set([...managedCompanyIds, ...projects.map(({ company_id }) => company_id)])];
  const companiesResponse = companyIds.length > 0
    ? await client.from("companies").select("id,name,status").in("id", companyIds).order("name")
    : { data: [], error: null };
  const companies: Company[] = companiesResponse.data ?? [];
  const companiesById = new Map(companies.map((company) => [company.id, company.name]));
  const managedCompanies = companies.filter((company) => company.status === "approved" && managedCompanyIds.has(company.id));
  const latestRegistration = registrationResponse.data;
  const projectStatuses = new Map<string, number>();
  for (const project of projects) projectStatuses.set(project.status, (projectStatuses.get(project.status) ?? 0) + 1);
  const statusChart = [...projectStatuses].sort(([first], [second]) => first.localeCompare(second))
    .map(([status, value]) => ({ label: status.charAt(0).toUpperCase() + status.slice(1).replaceAll("_", " "), value }));

  return (
    <main className="site-container">
      <header className="page-heading">
        <h1>Projects</h1>
        {managedCompanies.length > 0 && (
          <div className="actions">
            <LinkButton href="/app/billing">Billing</LinkButton>
            <LinkButton href="/app/projects/daily-intelligence">Daily Intelligence</LinkButton>
            <LinkButton href="/app/projects/reports">Company reports</LinkButton>
            <LinkButton href="/app/finance">Finance</LinkButton>
          </div>
        )}
      </header>
      <Feedback value={result} messages={results} />
      {!projectResponse.error && <MetricCards label="Workspace overview" items={[
        { label: "Listed projects", value: projects.length },
        { label: "Active projects in this list", value: projectStatuses.get("active") ?? 0 },
        { label: "Managed companies", value: managedCompanies.length },
      ]} />}
      {statusChart.length > 0 && <RecordsBarChart title="Listed projects by status" data={statusChart} />}
      <Panel title="Project workspaces">
        {projectResponse.error ? <Warning /> : <Records
          caption="Accessible projects"
          columns={["Project", "Company", "Location", "Status", "Created", "Administration"]}
          rows={projects.map((project) => ({ id: project.id, cells: [
            <Link key="project" href={`/app/projects/${project.id}`}>{project.name}</Link>,
            companiesById.get(project.company_id) ?? "—",
            project.location,
            <Status key="status" value={project.status} />,
            dateLabel(project.created_at),
            managedCompanyIds.has(project.company_id) || managedProjectIds.has(project.id)
              ? <Link key="manage" href={`/app/projects/${project.id}/manage`}>Manage project</Link>
              : "—",
          ] }))}
          empty="No project workspaces are available to this account."
        />}
      </Panel>
      {(companyRoles.error || projectRoles.error || companiesResponse.error) && <Warning message="Some project permissions or company names could not be loaded." />}
      {managedCompanies.length > 0 ? (
        <Panel title="Create a project">
          <form className="stack" action={createProject}>
            <div className="form-grid">
              <label className="field">Company
                <select name="companyId" required defaultValue={managedCompanies.length === 1 ? managedCompanies[0].id : ""}>
                  <option value="" disabled>Select company</option>
                  {managedCompanies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
                </select>
              </label>
              <label className="field">Project name<input name="name" minLength={2} maxLength={160} required /></label>
              <label className="field">Location<input name="location" minLength={2} maxLength={160} required /></label>
            </div>
            <div className="actions"><button className="button button-primary">Create project</button></div>
          </form>
        </Panel>
      ) : !companyRoles.error && !companiesResponse.error && (
        latestRegistration ? (
          <Panel title="Company registration">
            <Records caption="Latest registration" columns={["Submitted", "Status"]} rows={[
              { id: "company-registration", cells: [dateLabel(latestRegistration.created_at), <Status key="status" value={latestRegistration.status} />] },
            ]} />
          </Panel>
        ) : <div className="actions"><LinkButton href="/register">Register a company</LinkButton></div>
      )}
    </main>
  );
}
