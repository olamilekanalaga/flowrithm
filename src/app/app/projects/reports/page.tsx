import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkButton, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { RecordsBarChart } from "@/components/records-charts";
import { MetricCards } from "@/components/ui";
import { requireUser } from "@/lib/saas/access";
import { reportChartValue } from "@/lib/saas/report-tables";
import { reportMoney } from "@/features/saas-project-report-data";

type Client = Awaited<ReturnType<typeof requireUser>>["client"];
type Project = { id: string; company_id: string; name: string; status: string };
type Invoice = { id: string; subtotal_pence: number | string; variance_pence: number | string; matched: boolean };
type Resolution = { id: string; invoice_id: string };

const projectsPerPage = 10;
const rowsPerBatch = 500;
const wholeNumber = new Intl.NumberFormat("en-GB");
const zero = BigInt(0);
const absolute = (value: bigint) => value < zero ? -value : value;

function sumRecordedCounts(values: (number | null | undefined)[]) {
  return values.every(value => value != null) ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
}

function displayCount(value: number | null) {
  return value === null ? "Unavailable" : wholeNumber.format(value);
}

async function reportRows<T extends { id: string }>(client: Client, projectId: string, table: string, columns: string): Promise<T[] | null> {
  const rows: T[] = [];
  let before: string | undefined;
  for (;;) {
    const query = client.from(table).select(columns).eq("project_id", projectId)
      .order("id", { ascending: false }).limit(rowsPerBatch);
    const { data, error } = await (before ? query.lt("id", before) : query);
    if (error || !data) return null;
    const batch = data as unknown as T[];
    rows.push(...batch);
    if (batch.length < rowsPerBatch) return rows;
    before = batch.at(-1)?.id;
  }
}

async function invoiceTotals(client: Client, projectId: string) {
  const [invoices, resolutions] = await Promise.all([
    reportRows<Invoice>(client, projectId, "op_invoices", "id,subtotal_pence,variance_pence,matched"),
    reportRows<Resolution>(client, projectId, "op_invoice_resolutions", "id,invoice_id"),
  ]);
  if (!invoices || !resolutions) return null;
  const resolved = new Set(resolutions.map(({ invoice_id }) => invoice_id));
  const open = invoices.filter((invoice) => !invoice.matched && !resolved.has(invoice.id));
  return {
    count: invoices.length,
    invoiced: invoices.reduce((sum, invoice) => sum + BigInt(invoice.subtotal_pence), zero),
    open: open.length,
    variance: open.reduce((sum, invoice) => sum + absolute(BigInt(invoice.variance_pence)), zero),
  };
}

async function projectReport(client: Client, project: Project) {
  const projectId = project.id;
  const { data: permissions, error } = await client.rpc("project_operations_permissions", { target_project_id: projectId });
  if (error || !permissions?.project_readable) return { project, lifecycle: null, invoices: null };

  function countQuery(table: string) {
    return client.from(table).select("id", { count: "exact", head: true }).eq("project_id", projectId);
  }

  const [orders, loads, approvedLoads, onSite, departed, receipts, invoices] = await Promise.all([
    permissions.orders ? countQuery("op_orders") : null,
    permissions.gate ? countQuery("op_loads") : null,
    permissions.gate ? countQuery("op_loads").not("approved_at", "is", null) : null,
    permissions.gate ? countQuery("op_visits").is("departed_at", null) : null,
    permissions.gate ? countQuery("op_visits").not("departed_at", "is", null) : null,
    permissions.receipts ? countQuery("op_receipts") : null,
    permissions.invoices ? invoiceTotals(client, projectId) : null,
  ]);

  function count(result: { count: number | null; error: unknown } | null) {
    return result && !result.error ? result.count : null;
  }

  return {
    project,
    lifecycle: [orders, loads, approvedLoads, onSite, departed, receipts].map(count),
    invoices,
  };
}

function reportUrl(company: string, page: number) {
  const query = new URLSearchParams();
  if (company) query.set("company", company);
  if (page !== 1) query.set("page", String(page));
  return `/app/projects/reports${query.size ? "?" + query : ""}`;
}

export default async function CompanyReports({ searchParams }: {
  searchParams: Promise<{ company?: string | string[]; page?: string | string[] }>;
}) {
  const { client, user } = await requireUser();
  const query = await searchParams;
  const membership = await client.from("company_memberships").select("company_id")
    .eq("user_id", user.id).eq("role", "company_admin").eq("status", "approved");
  if (membership.error || !membership.data?.length) notFound();

  const companyResponse = await client.from("companies").select("id,name")
    .in("id", membership.data.map(({ company_id }) => company_id)).eq("status", "approved").order("name");
  if (companyResponse.error || !companyResponse.data?.length) notFound();
  const companies = companyResponse.data;
  const companyNames = new Map(companies.map(({ id, name }) => [id, name]));
  const company = query.company ?? "";
  if (typeof company !== "string" || (company && !companyNames.has(company))) notFound();
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const first = (page - 1) * projectsPerPage;
  const projectResponse = await client.from("projects").select("id,company_id,name,status", { count: "exact" })
    .in("company_id", company ? [company] : [...companyNames.keys()])
    .order("name").order("id").range(first, first + projectsPerPage - 1);
  const projects: Project[] = projectResponse.data ?? [];
  const reports = await Promise.all(projects.map((project) => projectReport(client, project)));
  const chartLabel = (project: Project) => company || companies.length === 1
    ? project.name : `${project.name} · ${companyNames.get(project.company_id)}`;
  const loadData = reports.flatMap(({ project, lifecycle }) => {
    const value = reportChartValue(lifecycle?.[1]);
    return value === null ? [] : [{ label: chartLabel(project), value }];
  });
  const varianceData = reports.flatMap(({ project, invoices }) => {
    const value = reportChartValue(invoices?.variance, 100);
    return value === null ? [] : [{ label: chartLabel(project), value }];
  });
  const scheduled = sumRecordedCounts(reports.map(({ lifecycle }) => lifecycle?.[1]));
  const approvedReceipts = sumRecordedCounts(reports.map(({ lifecycle }) => lifecycle?.[5]));
  const openExceptions = sumRecordedCounts(reports.map(({ invoices }) => invoices?.open));
  const total = projectResponse.count;
  const hasNext = total !== null && first + projectsPerPage < total;
  const incomplete = reports.some((report) => !report.invoices || !report.lifecycle || report.lifecycle.some((entry) => entry === null));

  return (
    <main className="site-container">
      <header className="page-heading">
        <div><h1>Company reports</h1><p className="page-subtitle">Recorded activity across managed projects</p></div>
        <LinkButton href="/app/projects">Back to projects</LinkButton>
      </header>
      {companies.length > 1 && (
        <form action="/app/projects/reports" method="get" className="toolbar">
          <label className="field">Company
            <select name="company" defaultValue={company}>
              <option value="">All managed companies</option>
              {companies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <button className="button button-secondary">Apply filter</button>
        </form>
      )}
      {projectResponse.error ? <Warning message="The project report could not be loaded." /> : <>
        {incomplete && <Warning message="Some project totals could not be loaded. Unavailable values appear as a dash in the record tables." />}
        <MetricCards label="Company report overview" items={[
          { label: "Registered projects", value: displayCount(total) },
          { label: "Scheduled loads", value: displayCount(scheduled), detail: "Projects on this page" },
          { label: "Approved receipts", value: displayCount(approvedReceipts), detail: "Projects on this page" },
          { label: "Open invoice exceptions", value: displayCount(openExceptions), detail: "Projects on this page",
            tone: openExceptions && openExceptions > 0 ? "warning" : "neutral" },
        ]} />
        {reports.length > 0 && <div className="detail-grid">
          <RecordsBarChart title="Scheduled loads by project" subtitle="Projects on this page."
            data={loadData} empty="Scheduled loads unavailable" />
          <RecordsBarChart title="Open invoice variance by project" format="gbp"
            subtitle="Absolute unresolved differences, excluding VAT. Projects on this page."
            data={varianceData} empty="Invoice variance unavailable" />
        </div>}
        <Panel title="Project lifecycle">
          <Records caption="Project lifecycle totals" columns={["Project", "Company", "Status", "Orders", "Scheduled loads", "Routing approved", "On site", "Departures", "Receipts"]}
            rows={reports.map(({ project, lifecycle }) => ({ id: project.id, cells: [
              <Link key="project" href={`/app/projects/${project.id}`}>{project.name}</Link>,
              companyNames.get(project.company_id),
              <Status key="status" value={project.status} />,
              ...Array.from({ length: 6 }, (_, index) => lifecycle?.[index] ?? "—"),
            ] }))}
            empty="No projects on this report page"
          />
        </Panel>
        <Panel title="Invoice reconciliation">
          <Records caption="Invoice exception totals by project" columns={["Project", "Company", "Invoices", "Invoiced excl. VAT", "Open exceptions", "Open variance magnitude"]}
            rows={reports.map(({ project, invoices }) => ({ id: project.id, cells: [
              project.name,
              companyNames.get(project.company_id),
              invoices?.count ?? "—",
              invoices ? reportMoney(invoices.invoiced) : "—",
              invoices?.open ?? "—",
              invoices ? reportMoney(invoices.variance) : "—",
            ] }))}
            empty="No projects on this report page"
          />
        </Panel>
        {(page > 1 || hasNext) && (
          <nav className="actions" aria-label="Company report pages">
            {page > 1 && <LinkButton href={reportUrl(company, page - 1)}>Previous page</LinkButton>}
            {hasNext && <LinkButton href={reportUrl(company, page + 1)}>Next page</LinkButton>}
          </nav>
        )}
      </>}
    </main>
  );
}
