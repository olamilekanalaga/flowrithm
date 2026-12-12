import { requireUser } from "@/lib/saas/access";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { dateLabel, Feedback, LinkButton, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { GuidedProjects } from "./_guided-projects";
import { ProjectCreationForm, ProjectsWorkspace } from "./_projects-workspace";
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
  if (isRegistrationReview()) return <GuidedProjects />;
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

  return (
    <ProjectsWorkspace actions={managedCompanies.length > 0 && <>
      <LinkButton href="/app/billing">Billing</LinkButton>
      <LinkButton href="/app/projects/daily-intelligence">Daily Intelligence</LinkButton>
      <LinkButton href="/app/projects/reports">Company reports</LinkButton>
      <LinkButton href="/app/finance">Finance</LinkButton>
    </>} feedback={<Feedback value={result} messages={results} />}
    projects={projects.map(project => ({
      id: project.id, name: project.name, companyName: companiesById.get(project.company_id), location: project.location,
      status: project.status, createdAt: project.created_at, href: `/app/projects/${project.id}`,
      canManage: managedCompanyIds.has(project.company_id) || managedProjectIds.has(project.id),
    }))} loadError={Boolean(projectResponse.error)} managedCompanyCount={managedCompanies.length}>
      {(companyRoles.error || projectRoles.error || companiesResponse.error) && <Warning message="Some project permissions or company names could not be loaded." />}
      {managedCompanies.length > 0 ? (
        <ProjectCreationForm companies={managedCompanies} action={createProject} />
      ) : !companyRoles.error && !companiesResponse.error && (
        latestRegistration ? (
          <Panel title="Company registration">
            <Records caption="Latest registration" columns={["Submitted", "Status"]} rows={[
              { id: "company-registration", cells: [dateLabel(latestRegistration.created_at), <Status key="status" value={latestRegistration.status} />] },
            ]} />
          </Panel>
        ) : <div className="actions"><LinkButton href="/register">Register a company</LinkButton></div>
      )}
    </ProjectsWorkspace>
  );
}
