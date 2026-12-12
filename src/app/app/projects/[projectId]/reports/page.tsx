import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordsBarChart, RecordsDonutChart } from "@/components/records-charts";
import { Card, DetailList, EmptyState, Metrics, Notice, PageTitle } from "@/components/ui";
import {
  operationsPath, readOperationalReportRecords, type OperationalRecords, type OperationalResource,
} from "@/features/saas-operations-data";
import { projectReport, reportMoney, reportQuantity } from "@/features/saas-project-report-data";
import { requireProject } from "@/lib/saas/access";
import { canOpenProjectResource } from "@/lib/saas/project-nav";

const number = new Intl.NumberFormat("en-GB");
const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 });
const minute = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
type CollectionResult = {
  supplier: string;
  collected_assets: number;
  awaiting_after_off_hire: number;
  compared_collections: number;
  late_collections: number;
  observed_intervals: number;
  same_day_collections: number;
  average_days_to_collect: number | null;
  median_days_to_collect: number | null;
};
type PageProps = { params: Promise<{ projectId: string }> };

function ReportTable({
  label, headings, rows, empty,
}: {
  label: string; headings: string[]; rows: { id: string; values: string[] }[]; empty: string;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row">{row.values[0]}</th>
        {row.values.slice(1).map((value, index) => <td key={headings[index + 1]}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export default async function ProjectReports({ params }: PageProps) {
  const { projectId } = await params;
  const { client, project, role, companyAdmin } = await requireProject(projectId);
  if (!companyAdmin && !["site_manager", "supervisor", "commercial"].includes(role)) notFound();

  const includeInvoices = canOpenProjectResource(role, "invoices");
  const heading = <PageTitle title="Project reports" subtitle={project.name + " · All recorded history"} />;
  let records: OperationalRecords | null;
  let collections: { data: CollectionResult[] | null; error: unknown };
  try {
    [records, collections] = await Promise.all([
      readOperationalReportRecords(client, projectId, includeInvoices),
      client.from("op_supplier_collection_performance")
        .select("supplier,collected_assets,awaiting_after_off_hire,compared_collections,late_collections,observed_intervals,same_day_collections,average_days_to_collect,median_days_to_collect")
        .eq("project_id", projectId).order("collected_assets", { ascending: false }).order("supplier").limit(100)
        .overrideTypes<CollectionResult[], { merge: false }>(),
    ]);
  } catch {
    return <>{heading}<Notice tone="negative" title="Project reports are temporarily unavailable." /></>;
  }
  if (!records) notFound();
  const totals = projectReport(records, includeInvoices);
  const source = (resource: OperationalResource, label: string) => canOpenProjectResource(role, resource) && (
    <div className="actions">
      <Link className="button button-secondary" href={operationsPath(projectId, resource)}>{label}</Link>
      <a className="button button-secondary" href={operationsPath(projectId, resource) + "/export"}>Export CSV</a>
    </div>
  );
  const deliveryItems = [
    ...(totals.approvedLoads === null ? [] : [{ label: "Approved loads", value: number.format(totals.approvedLoads) }]),
    ...(totals.pendingRouting === null ? [] : [{ label: "Pending routing approvals", value: number.format(totals.pendingRouting) }]),
    ...(totals.vehicles === null ? [] : [
      { label: "Loads with a gate arrival", value: number.format(totals.vehicles.linkedLoads) },
      { label: "Unexpected vehicle visits", value: number.format(totals.vehicles.unexpected) },
    ]),
    ...(totals.receiptCount === null ? [] : [{ label: "Approved receipts", value: number.format(totals.receiptCount) }]),
  ];

  return <>
    {heading}
    {!records.permissions.project_writable && <Notice title="Historical project report">Exports and report history are available to authorised project roles.</Notice>}
    {deliveryItems.length > 0 && <Card title="Delivery activity"><Metrics items={deliveryItems} /></Card>}
    {totals.orders && <Card title="Purchase orders by supplier" subtitle="Order values exclude VAT." action={source("orders", "View orders")}>
      <div className="stack">
        <Metrics items={[
          { label: "Purchase orders", value: number.format(totals.orders.count) },
          { label: "Ordered value", value: reportMoney(totals.orders.total) },
        ]} />
        <ReportTable label="Purchase orders by supplier" headings={["Supplier", "Orders", "Ordered value"]} empty="No purchase orders yet"
          rows={totals.orders.suppliers.map(row => ({
            id: row.id, values: [row.supplier, number.format(row.orders), reportMoney(row.value)],
          }))} />
      </div>
    </Card>}
    {totals.receipts && <Card title="Delivery acceptance by unit" action={source("receipts", "View receipts")}>
      <ReportTable label="Delivery acceptance by unit" headings={["Unit", "Receipts", "Scheduled", "Delivered", "Accepted", "Rejected", "Shortage"]}
        empty="No approved receipts to report" rows={totals.receipts.map(row => ({
          id: row.unit,
          values: [row.unit, number.format(row.count), reportQuantity(row.scheduled), reportQuantity(row.delivered),
            reportQuantity(row.accepted), reportQuantity(row.rejected), reportQuantity(row.shortage)],
        }))} />
    </Card>}
    {totals.vehicles && <div className="detail-grid">
      <Card title="Vehicle turnaround" subtitle="Turnaround uses visits with a recorded departure." action={source("gate", "View vehicle visits")}>
        <div className="stack">
          <Metrics items={[
            { label: "Completed visits", value: number.format(totals.vehicles.completed) },
            { label: "Average turnaround", value: totals.vehicles.average === null ? "—" : minute.format(totals.vehicles.average) + " min" },
          ]} />
          <ReportTable label="Vehicle turnaround by purpose" headings={["Purpose", "Visits", "Completed", "Average (min)"]} empty="No vehicle visits yet"
            rows={totals.vehicles.byPurpose.map(row => ({
              id: row.key, values: [row.label, number.format(row.visits), number.format(row.completed), row.average === null ? "—" : minute.format(row.average)],
            }))} />
        </div>
      </Card>
      <RecordsBarChart title="Average turnaround by purpose" subtitle="Minutes per completed visit."
        data={totals.vehicles.byPurpose.flatMap(row => row.average === null ? [] : [{
          label: row.label, value: Math.round(row.average * 10) / 10,
        }])} empty="No recorded departures to chart" />
    </div>}
    <Card title="Supplier collections" action={<Link className="button button-secondary"
      href={`/app/projects/${projectId}/equipment`}>View equipment</Link>}>
      {collections.error ? <Notice title="Collection figures are unavailable." tone="warning" /> :
        <ReportTable label="Supplier collections" empty="No equipment collection activity yet"
          headings={["Supplier", "Assets collected", "Awaiting after off-hire", "Late collection visits", "Average days", "Median days", "Same-day assets", "Observed intervals"]}
          rows={(collections.data ?? []).map(row => ({
            id: row.supplier,
            values: [row.supplier, number.format(row.collected_assets), number.format(row.awaiting_after_off_hire),
              row.compared_collections ? `${row.late_collections} of ${row.compared_collections}` : "—",
              row.average_days_to_collect == null ? "—" : minute.format(row.average_days_to_collect),
              row.median_days_to_collect == null ? "—" : minute.format(row.median_days_to_collect),
              row.observed_intervals ? percent.format(row.same_day_collections / row.observed_intervals) : "—",
              number.format(row.observed_intervals)],
          }))} />}
    </Card>
    {totals.finance && <div className="detail-grid">
      <Card title="Invoices and reconciliation" subtitle="Amounts exclude VAT." action={source("reconciliation", "View reconciliation")}>
        <DetailList label="Financial totals" items={[
          { label: "Recorded invoice lines", value: number.format(totals.finance.count) },
          { label: "Invoiced subtotal", value: reportMoney(totals.finance.invoiced) },
          { label: "Accepted value for invoiced receipts", value: reportMoney(totals.finance.accepted) },
          { label: "Supplier credits recorded", value: reportMoney(totals.finance.credits) },
          { label: "Invoiced value after credits", value: reportMoney(totals.finance.adjusted) },
          { label: "Open discrepancies", value: number.format(totals.finance.open) },
          { label: "Open overbilling", value: reportMoney(totals.finance.overbilled) },
          { label: "Open underbilling", value: reportMoney(totals.finance.underbilled) },
        ]} />
      </Card>
      <RecordsDonutChart title="Invoice line match status" empty="No recorded invoices to chart"
        data={totals.finance.count > 0 ? [
          { label: "Matched", value: totals.finance.matched },
          { label: "Resolved", value: totals.finance.resolved },
          { label: "Open discrepancies", value: totals.finance.open },
        ] : []} />
    </div>}
  </>;
}
