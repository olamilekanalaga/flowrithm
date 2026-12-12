import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordsBarChart } from "@/components/records-charts";
import { Card, EmptyState, MetricCards, Notice, PageTitle } from "@/components/ui";
import {
  operationsPath, readOperationalReportRecords, type OperationalRecords, type OperationalResource,
} from "@/features/saas-operations-data";
import {
  projectReportTables, supplierCollectionTable, type SupplierCollectionFigures,
} from "@/features/saas-project-report-data";
import { requireProject } from "@/lib/saas/access";
import { canOpenProjectResource } from "@/lib/saas/project-nav";
import { formatReportCell, reportChartValue, type ReportTable } from "@/lib/saas/report-tables";

type PageProps = { params: Promise<{ projectId: string }> };

function ReportRecords({ table, empty }: { table: ReportTable; empty: string }) {
  if (!table.rows.length) return <EmptyState title={empty} />;
  return <div className="table-scroll" role="region" aria-label={table.title} tabIndex={0}>
    <table aria-label={table.title}>
      <thead><tr>{table.columns.map(column => <th scope="col" key={column.key}>{column.label}</th>)}</tr></thead>
      <tbody>{table.rows.map(row => <tr key={row.id}>
        {table.columns.map((column, index) => {
          const value = row.cells[column.key];
          const metricUnit = column.key === "value" && typeof row.cells.unit === "string" ? row.cells.unit : undefined;
          const display = column.key === "unit" && value === "GBP_minor"
            ? "GBP"
            : column.key === "unit" && value === null ? "—" : formatReportCell(value, column, metricUnit);
          return index === 0
            ? <th scope="row" key={column.key}>{display}</th>
            : <td key={column.key}>{display}</td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function columnPoints(table: ReportTable | undefined, labelKey: string, valueKey: string, divisor = 1) {
  return table?.rows.flatMap(({ cells }) => {
    const value = reportChartValue(cells[valueKey], divisor);
    return typeof cells[labelKey] === "string" && value !== null ? [{ label: cells[labelKey], value }] : [];
  }) ?? [];
}

function ProjectReportOverview({ tables }: { tables: ReadonlyMap<string, ReportTable> }) {
  const headlineRows = ["delivery-activity", "purchase-order-totals", "financial-totals"].flatMap(id =>
    tables.get(id)?.rows.filter(row => ["approved-loads", "arrived-loads", "approved-receipts", "ordered", "open"].includes(row.id)) ?? []);
  const metrics = headlineRows.map(({ id, cells }) => ({
    label: String(cells.metric),
    value: formatReportCell(cells.value, { key: "value", label: "Value", format: "number" },
      typeof cells.unit === "string" ? cells.unit : undefined),
    tone: id === "open" && typeof cells.value === "number" && cells.value > 0 ? "warning" as const : "neutral" as const,
  }));
  const turnaround = tables.get("vehicle-turnaround");
  const match = tables.get("invoice-match-status");
  const hasInvoiceLines = tables.get("financial-totals")?.rows.some(row => row.id === "lines" && typeof row.cells.value === "number" && row.cells.value > 0);
  const orders = tables.get("purchase-orders");
  const supplierSpend = columnPoints(orders, "supplier", "ordered", 100).sort((a, b) => b.value - a.value);
  return <>
    <MetricCards label="Project report overview" items={metrics} />
    {(turnaround || match || orders) && <div className="detail-grid">
      {turnaround && <RecordsBarChart title="Vehicle turnaround by purpose"
        subtitle="Average minutes per visit with a recorded departure."
        data={columnPoints(turnaround, "purpose", "average")} empty="No recorded departure times" />}
      {orders && <RecordsBarChart title="Ordered value by supplier" format="gbp"
        subtitle="Purchase orders, excluding VAT."
        data={supplierSpend} empty="No purchase order values to chart" />}
      {match && <RecordsBarChart title="Invoice lines by match status"
        data={hasInvoiceLines ? columnPoints(match, "metric", "value") : []} empty="No invoice lines to chart" />}
    </div>}
  </>;
}

function ReceiptQuantityCharts({ table }: { table: ReportTable }) {
  return table.rows.length > 0 && <div className="detail-grid">
    {table.rows.map(({ id, cells }) => {
      const columns = table.columns.filter(column => column.format === "quantity-thousandths");
      const quantities = columns.flatMap(({ key, label }) => {
        const value = reportChartValue(cells[key], 1000);
        return value === null ? [] : [{ label, value }];
      });
      return <RecordsBarChart key={id} title={`Delivery quantities (${cells.unit})`} data={quantities} />;
    })}
  </div>;
}

const reportGroups: {
  title: string;
  tables: string[];
  empty: string;
  source?: [OperationalResource, string];
}[] = [
  { title: "Delivery activity", tables: ["delivery-activity"], empty: "No delivery activity" },
  { title: "Purchase orders by supplier", tables: ["purchase-order-totals", "purchase-orders"],
    empty: "No purchase orders yet", source: ["orders", "View orders"] },
  { title: "Delivery acceptance by unit", tables: ["delivery-acceptance"],
    empty: "No approved receipts to report", source: ["receipts", "View receipts"] },
  { title: "Vehicle turnaround", tables: ["vehicle-turnaround-totals", "vehicle-turnaround"],
    empty: "No vehicle visits yet", source: ["gate", "View vehicle visits"] },
  { title: "Invoices and reconciliation", tables: ["financial-totals", "invoice-match-status"],
    empty: "No recorded invoice lines", source: ["reconciliation", "View reconciliation"] },
];

export default async function ProjectReports({ params }: PageProps) {
  const { projectId } = await params;
  const { client, project, role, companyAdmin } = await requireProject(projectId);
  if (!companyAdmin && !["site_manager", "supervisor", "commercial"].includes(role)) notFound();

  const includeInvoices = canOpenProjectResource(role, "invoices");
  const heading = <PageTitle title="Project reports" subtitle={project.name + " · All recorded history"} />;
  let records: OperationalRecords | null;
  let collections: { data: SupplierCollectionFigures[] | null; error: unknown };
  try {
    [records, collections] = await Promise.all([
      readOperationalReportRecords(client, project.id, includeInvoices),
      client.from("op_supplier_collection_performance")
        .select("supplier,collected_assets,awaiting_after_off_hire,compared_collections,late_collections,observed_intervals,same_day_collections,average_days_to_collect,median_days_to_collect")
        .eq("project_id", project.id).order("collected_assets", { ascending: false }).order("supplier").limit(100)
        .overrideTypes<SupplierCollectionFigures[], { merge: false }>(),
    ]);
  } catch {
    return <>{heading}<Notice tone="negative" title="Project reports are temporarily unavailable." /></>;
  }
  if (!records) notFound();
  const tables = new Map(projectReportTables(records, includeInvoices).map(table => [table.id, table]));
  const source = (resource: OperationalResource, label: string) => canOpenProjectResource(role, resource) && (
    <div className="actions">
      <Link className="button button-secondary" href={operationsPath(project.id, resource)}>{label}</Link>
      <a className="button button-secondary" href={operationsPath(project.id, resource) + "/export"}>Export CSV</a>
    </div>
  );

  return <>
    {heading}
    {!records.permissions.project_writable && <Notice title="Historical project report">Exports and report history are available to authorised project roles.</Notice>}
    <ProjectReportOverview tables={tables} />
    {reportGroups.map(group => {
      const items = group.tables.flatMap(id => tables.get(id) ?? []);
      if (!items.length) return null;
      return <div key={group.title} className="stack">
        {group.tables[0] === "delivery-acceptance" && <ReceiptQuantityCharts table={items[0]} />}
        <Card title={group.title} action={group.source && source(...group.source)}>
          <div className="stack">
            {items.map(table => <ReportRecords key={table.id} table={table} empty={group.empty} />)}
          </div>
        </Card>
      </div>;
    })}
    <Card title="Supplier collections" action={<Link className="button button-secondary"
      href={`/app/projects/${project.id}/equipment`}>View equipment</Link>}>
      {collections.error ? <Notice title="Collection figures are unavailable." tone="warning" /> :
        <ReportRecords table={supplierCollectionTable(collections.data ?? [])} empty="No equipment collection activity yet" />}
    </Card>
  </>;
}
