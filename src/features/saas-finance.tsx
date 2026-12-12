import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dateLabel, LinkButton, Records, Warning } from "@/app/owner/_ui";
import { RecordsBarChart } from "@/components/records-charts";
import { Badge, Card, DetailList, MetricCards, Notice, PageTitle } from "@/components/ui";
import { requireProject, requireUser } from "@/lib/saas/access";
import { orderActivityLabels, type OrderActivityType } from "@/lib/saas/order-activity";
import { reportChartValue } from "@/lib/saas/report-tables";
import { isOperationId, operationsPath } from "./saas-operations-data";
import { reportMoney, reportQuantity } from "./saas-project-report-data";
import {
  financeAmounts, financeFigures, financeInvoiceDisplay, financeInvoices, financeLabels, financeProjects,
  invoicePayments, selectedInvoice, totalFinance, type FinanceCosts, type FinanceOrderBalance, type InvoiceBalance, type Totals,
} from "./saas-finance-data";
import { saveInvoicePayment } from "./saas-finance-actions";
import { PaymentForm } from "./saas-finance-form";
import { SupplierInvoiceDocuments } from "./saas-finance-documents";

export const financeRoles = ["company_admin", "finance", "commercial"];
type FinanceQuery = { [key: string]: string | string[] | undefined };
const zero = BigInt(0);
const pageSize = 25;
const hirePeriods = { day: "Daily", week: "Weekly", month: "Monthly", fixed: "Fixed", usage: "Usage" } as const;
const groups = { supplier: "Supplier", material: "Material or service", activity: "Activity" } as const;
type Group = keyof typeof groups;

const pounds = (value: string | bigint) => reportMoney(BigInt(value));

function projectFinancePath(id: string) {
  return "/app/projects/" + id + "/finance";
}

function invoiceLink(path: string, invoiceId: string) {
  return path + "?invoice=" + invoiceId + "#invoice-balance";
}

function FinanceOverview({ totals, hireAvailable, unpricedHires, orderBalance }: {
  totals: Totals; hireAvailable: boolean; unpricedHires: number; orderBalance: bigint | null;
}) {
  const chartPoints = (amounts: [label: string, pence: bigint][]) =>
    amounts.some(([, pence]) => pence !== zero) ? amounts.flatMap(([label, pence]) => {
      const value = reportChartValue(pence, 100);
      return value === null ? [] : [{ label, value }];
    }) : [];

  const committed = chartPoints([["Ordered", totals.ordered_pence], ["Accepted", totals.received_pence]]);
  const invoiced = chartPoints([
    ["Invoiced before credits", totals.invoiced_pence],
    ["Recorded payments", totals.paid_pence],
    ["Outstanding balance", totals.outstanding_pence],
  ]);

  return <>
    <MetricCards label="Finance overview" items={[
      { label: "Ordered", value: pounds(totals.ordered_pence) },
      { label: "Accepted value", value: pounds(totals.received_pence), detail: "Approved quantities at order rates" },
      { label: "Outstanding order value", value: orderBalance === null ? "Unavailable" : pounds(orderBalance) },
      {
        label: "Estimated unbilled active hire", value: hireAvailable ? pounds(totals.hire) : "Unavailable",
        detail: hireAvailable && unpricedHires
          ? unpricedHires + (unpricedHires === 1 ? " asset needs usage" : " assets need usage")
          : undefined,
      },
      { label: "Invoiced", value: pounds(totals.invoiced_pence), detail: "Before credits" },
      { label: "Paid", value: pounds(totals.paid_pence) },
      { label: "Outstanding invoice balance", value: pounds(totals.outstanding_pence), detail: "After credits and recorded payments" },
      {
        label: "Open discrepancies", value: pounds(totals.discrepancy_pence),
        detail: totals.openDiscrepancies + (totals.openDiscrepancies === 1 ? " invoice to review" : " invoices to review"),
        tone: totals.openDiscrepancies > 0 ? "warning" : "neutral",
      },
    ]} />
    <div className="detail-grid">
      <RecordsBarChart title="Ordered and accepted value" data={committed} format="gbp"
        subtitle="Approved quantities valued at purchase order rates. Excludes VAT." empty="No order values to chart" />
      <RecordsBarChart title="Invoice and payment balances" data={invoiced} format="gbp"
        subtitle="Outstanding balances reflect supplier credits and recorded payments. Excludes VAT." empty="No invoice values to chart" />
    </div>
  </>;
}

function pendingOrderValue(rows: FinanceOrderBalance[] | null) {
  return rows?.reduce((sum, row) => sum + BigInt(row.outstanding_pence), zero) ?? null;
}

function OrderQuantities({ rows }: { rows: FinanceOrderBalance[] }) {
  return <Card title="Ordered and received quantities">
    <Records caption="Order and receipt quantities by unit" columns={["Unit", "Ordered", "Received and approved", "Outstanding", "Outstanding value"]}
      rows={rows.map(row => ({ id: row.unit, cells: [
        row.unit, reportQuantity(BigInt(row.ordered_quantity)), reportQuantity(BigInt(row.accepted_quantity)),
        reportQuantity(BigInt(row.outstanding_quantity)), pounds(row.outstanding_pence),
      ] }))} empty="No quantities recorded." />
  </Card>;
}

function groupingName(cost: FinanceCosts, group: Group) {
  if (group === "supplier") return cost.supplier;
  if (group === "material") return cost.material;
  return orderActivityLabels[cost.activity_type as OrderActivityType] ?? cost.activity_type;
}

function CostBreakdown({ records, path, group }: { records: FinanceCosts[]; path: string; group: Group }) {
  const grouped = new Map<string, FinanceCosts[]>();
  for (const cost of records) {
    const key = groupingName(cost, group);
    const existing = grouped.get(key);
    if (existing) existing.push(cost);
    else grouped.set(key, [cost]);
  }
  const rows = Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b, "en-GB")).map(([label, data]) => {
    const totals = totalFinance(data);
    return { id: label, cells: [label, ...financeAmounts.map(key => pounds(totals[key]))] };
  });
  return <Card title="Cost breakdown">
    <nav className="actions" aria-label="Cost breakdown">
      {Object.entries(groups).map(([key, label]) =>
        <Link key={key} className={"button button-" + (key === group ? "primary" : "secondary")}
          aria-current={key === group ? "page" : undefined} href={path + "?group=" + key}>{label}</Link>)}
    </nav>
    <Records caption={"Costs by " + groups[group].toLowerCase()}
      columns={[groups[group], ...financeAmounts.map(key => financeLabels[key])]}
      rows={rows} empty="No costs recorded." />
  </Card>;
}

function InvoiceStatus({ invoice }: { invoice: InvoiceBalance }) {
  if (invoice.has_discrepancy) return <Badge tone="warning">Needs reconciliation</Badge>;
  if (BigInt(invoice.outstanding_pence) === zero) return <Badge tone="positive">Settled</Badge>;
  if (BigInt(invoice.paid_pence) > zero) return <Badge tone="warning">Part-paid</Badge>;
  return <Badge>Unpaid</Badge>;
}

async function InvoiceDetail({ projectId, invoice, material, supplierReference, receiptLabel, writable, saved }: {
  projectId: string; invoice: InvoiceBalance; material?: string; supplierReference?: string | null; receiptLabel?: string;
  writable: boolean; saved: boolean;
}) {
  const { client } = await requireUser();
  const payments = await invoicePayments(client, projectId, invoice.id);
  const canSave = writable && !invoice.has_discrepancy && BigInt(invoice.outstanding_pence) > zero;
  const reconcilePath = operationsPath(projectId, "reconciliation") + "?record=" + invoice.id;
  return <div id="invoice-balance" className="stack">
    <Card title={material ?? invoice.supplier} subtitle={material ? invoice.supplier : undefined}
      action={<LinkButton href={reconcilePath}>View matching records</LinkButton>}>
      {saved && <p className="notice notice-positive" role="status">Payment recorded.</p>}
      <DetailList label="Invoice balance" items={[
        { label: "Invoice reference", value: supplierReference },
        { label: "Purchase order reference", value: invoice.order_reference },
        { label: "Delivery note or receipt", value: receiptLabel },
        { label: "Invoice date", value: dateLabel(invoice.invoice_date) },
        { label: "Status", value: <InvoiceStatus invoice={invoice} /> },
        { label: "Invoiced", value: pounds(invoice.subtotal_pence) },
        { label: "Supplier credits", value: pounds(invoice.credit_pence) },
        { label: "Paid", value: pounds(invoice.paid_pence) },
        { label: "Outstanding", value: pounds(invoice.outstanding_pence) },
      ]} />
    </Card>
    {canSave && <Card title="Record an existing payment">
      <PaymentForm key={invoice.id} action={saveInvoicePayment.bind(null, projectId, invoice.id, randomUUID(), false)} />
    </Card>}
    <Card title="Payment history">
      {payments.error ? <Warning message="Payment history could not be loaded." /> :
        <Records caption="Invoice payment history" columns={["Payment date", "Reference", "Amount", "Recorded"]} empty="No payments recorded."
          rows={payments.data.map(payment => ({
            id: payment.id, cells: [dateLabel(payment.paid_on), payment.payment_reference, pounds(payment.amount_pence), dateLabel(payment.recorded_at)],
          }))} />}
    </Card>
  </div>;
}

export async function FinanceWorkspace({ projectId, query }: { projectId: string; query: FinanceQuery }) {
  const { client, project, role } = await requireProject(projectId);
  if (!financeRoles.includes(role)) notFound();
  const path = projectFinancePath(projectId);
  const group = typeof query.group === "string" && Object.hasOwn(groups, query.group) ? query.group as Group : "supplier";
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const selectedId = isOperationId(query.invoice) ? query.invoice : null;
  const documentId = isOperationId(query.document) ? query.document : null;
  const documentsPage = typeof query.documentsPage === "string" && /^[1-9]\d{0,5}$/.test(query.documentsPage)
    ? Number(query.documentsPage) : 1;
  const [directory, [costs, hire, orders], invoices, selection] = await Promise.all([
    financeProjects(client), financeFigures(client, projectId), financeInvoices(client, projectId, (page - 1) * pageSize, pageSize),
    selectedId ? selectedInvoice(client, projectId, selectedId) : null,
  ]);
  const financeProject = directory.data?.find(row => row.project_id === projectId);
  const tablePage = (n: number) => path + "?page=" + n + "#invoice-register";
  const invoiceRows = invoices.data ?? [];
  const display = await financeInvoiceDisplay(client, projectId, [
    ...invoiceRows.slice(0, pageSize).map(invoice => invoice.id),
    ...(selection?.data ? [selection.data.id] : []),
  ]);
  return <div className="stack">
    <PageTitle title="Finance" subtitle={project.name + " · Amounts excluding VAT"} action={<div className="actions">
      <LinkButton href={operationsPath(projectId, "invoices")}>Invoice register</LinkButton>
      <LinkButton href={operationsPath(projectId, "reconciliation")} primary>Reconcile invoices</LinkButton>
    </div>} />
    {costs.error ? <Warning message="Financial totals could not be loaded." />
      : <FinanceOverview totals={totalFinance(costs.data, hire.data ?? [])} hireAvailable={!hire.error}
        unpricedHires={hire.data?.filter(row => row.estimated_pence === null).length ?? 0} orderBalance={pendingOrderValue(orders.data)} />}
    {!directory.error && !financeProject?.can_record_payment &&
      <Notice title={role === "commercial" ? "Read-only finance access" : "Payment recording requires an active project subscription"} />}
    {directory.error && <Warning message="Payment access could not be confirmed." />}
    {selection?.error ? <Warning message="The selected invoice could not be loaded." /> :
      selectedId && !selection?.data && <Notice title="Invoice unavailable in this project" tone="warning" />}
    {selection?.data && <InvoiceDetail projectId={projectId} invoice={selection.data} {...display.get(selection.data.id)}
      writable={financeProject?.can_record_payment === true} saved={query.saved === "payment"} />}
    <SupplierInvoiceDocuments projectId={projectId} path={path} page={documentsPage} documentId={documentId}
      openForm={query.create === "invoice"} canCreate={role === "finance" && financeProject?.can_record_payment === true}
      canPay={financeProject?.can_record_payment === true} feedback={typeof query.saved === "string" ? query.saved : undefined} />
    <div id="invoice-register">
      <Card title="Standalone invoice balances">
        {invoices.error ? <Warning message="Invoice balances could not be loaded." /> :
          <Records caption="Invoice balances" columns={["Ordered item", "Supplier", "Invoice reference", "Date", "Invoiced", "Paid", "Outstanding", "Status"]}
            rows={invoiceRows.slice(0, pageSize).map(invoice => ({
              id: invoice.id,
              cells: [
                <Link key="invoice" href={invoiceLink(path, invoice.id)}>{display.get(invoice.id)?.material ?? invoice.supplier}</Link>,
                invoice.supplier, invoice.reference, dateLabel(invoice.invoice_date), pounds(invoice.subtotal_pence), pounds(invoice.paid_pence),
                pounds(invoice.outstanding_pence), <InvoiceStatus key="status" invoice={invoice} />,
              ],
            }))} empty="No invoices recorded." />}
        {(page > 1 || invoiceRows.length > pageSize) && <nav aria-label="Invoice pages" className="actions">
          {page > 1 && <LinkButton href={tablePage(page - 1)}>Previous</LinkButton>}
          {invoiceRows.length > pageSize && <LinkButton href={tablePage(page + 1)}>Next</LinkButton>}
        </nav>}
      </Card>
    </div>
    {orders.data && <OrderQuantities rows={orders.data} />}
    {costs.data && <CostBreakdown records={costs.data} path={path} group={group} />}
    <Card title="Active hire estimates" subtitle="Unbilled estimates deduct hire invoices allocated to an individual asset.">
      {hire.error ? <Warning message="Hire estimates could not be loaded." /> :
        <Records caption="Active hire estimates" columns={["Equipment", "Asset reference", "Start date", "Period", "Estimated charge", "Allocated invoices", "Estimated unbilled"]}
          rows={hire.data.map(row => ({
            id: row.asset_id, cells: [row.equipment_name, row.reference, dateLabel(row.started_at),
              hirePeriods[row.rate_period], row.estimated_pence === null ? "Usage required" : pounds(row.estimated_pence),
              pounds(row.allocated_pence), row.unbilled_estimate_pence === null ? "—" : pounds(row.unbilled_estimate_pence)],
          }))} empty="No active hire estimates." />}
    </Card>
  </div>;
}

export async function FinancePortfolio() {
  const { client } = await requireUser();
  const directory = await financeProjects(client);
  if (directory.error) return <main className="site-container"><Warning message="The finance workspace could not be loaded." /></main>;
  if (!directory.data.length) notFound();
  const [costs, hire, orders] = await financeFigures(client);
  const authorisedIds = new Set(directory.data.map(project => project.project_id));
  const scopeCosts = (costs.data ?? []).filter(row => authorisedIds.has(row.project_id));
  const scopeHire = (hire.data ?? []).filter(row => authorisedIds.has(row.project_id));
  const scopeOrders = orders.data?.filter(row => authorisedIds.has(row.project_id)) ?? null;
  const projects = directory.data.map(project => ({
    project,
    totals: totalFinance(scopeCosts.filter(row => row.project_id === project.project_id),
      scopeHire.filter(row => row.project_id === project.project_id)),
    pendingValue: pendingOrderValue(scopeOrders?.filter(row => row.project_id === project.project_id) ?? null),
  }));
  const outstandingByProject = projects.flatMap(({ project, totals }) => {
    const value = reportChartValue(totals.outstanding_pence, 100);
    return value === null ? [] : [{ label: project.name, value }];
  }).sort((a, b) => b.value - a.value);
  const rows = projects.map(({ project, totals, pendingValue }) => ({
    id: project.project_id,
    cells: [<Link key="project" href={projectFinancePath(project.project_id)}>{project.name}</Link>,
      hire.error ? "Unavailable" : pounds(totals.hire),
      pendingValue === null ? "Unavailable" : pounds(pendingValue),
      ...financeAmounts.map(key => pounds(totals[key]))],
  }));
  return <main className="site-container stack">
    <PageTitle title="Finance" subtitle="Authorised projects · Amounts excluding VAT" action={<LinkButton href="/app/projects">Projects</LinkButton>} />
    {costs.error ? <Warning message="Financial totals could not be loaded." /> : <>
      <FinanceOverview totals={totalFinance(scopeCosts, scopeHire)} hireAvailable={!hire.error}
        unpricedHires={scopeHire.filter(row => row.estimated_pence === null).length} orderBalance={pendingOrderValue(scopeOrders)} />
      <RecordsBarChart title="Outstanding invoice balance by project" format="gbp" subtitle="Amounts excluding VAT."
        data={outstandingByProject.some(point => point.value !== 0) ? outstandingByProject : []} empty="No outstanding balances to chart" />
      <Card title="Project costs">
        <Records caption="Finance by authorised project" columns={["Project", "Estimated unbilled active hire", "Outstanding order value", ...financeAmounts.map(key => financeLabels[key])]}
          rows={rows} />
      </Card>
    </>}
  </main>;
}
