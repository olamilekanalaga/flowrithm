import { randomUUID } from "node:crypto";
import Link from "next/link";
import { dateLabel, LinkButton, Records, Warning } from "@/app/owner/_ui";
import { Badge, Card, DetailList, Notice } from "@/components/ui";
import { requireUser } from "@/lib/saas/access";
import { saveInvoiceDocument, saveInvoicePayment } from "./saas-finance-actions";
import { financeDocument, financeDocuments, financeInvoiceDisplay, financeReceiptDisplay, invoiceDocumentSources } from "./saas-finance-data";
import { DocumentForm } from "./saas-finance-document-form";
import { PaymentForm } from "./saas-finance-form";
import { goodsReceiptLabel, operationsPath } from "./saas-operations-data";
import { reportMoney } from "./saas-project-report-data";

const zero = BigInt(0);
const pounds = (amount: string | bigint) => reportMoney(BigInt(amount));

export async function SupplierInvoiceDocuments({ projectId, path, page, documentId, openForm, canCreate, canPay, feedback }: {
  projectId: string; path: string; page: number; documentId: string | null;
  openForm: boolean; canCreate: boolean; canPay: boolean; feedback: string | undefined;
}) {
  const { client } = await requireUser();
  const [documents, selected, sources] = await Promise.all([
    financeDocuments(client, projectId, page),
    documentId ? financeDocument(client, projectId, documentId) : null,
    openForm && canCreate ? invoiceDocumentSources(client, projectId) : null,
  ]);
  const document = selected?.[0].data;
  const lines = selected?.[1].data ?? [];
  const approvedReceipts = sources?.[0].data ?? [];
  const [display, receiptDetails] = await Promise.all([
    financeInvoiceDisplay(client, projectId, lines.map(line => line.invoice_id)),
    financeReceiptDisplay(client, projectId, approvedReceipts.map(receipt => receipt.id)),
  ]);
  const total = lines.reduce((sum, line) => sum + BigInt(line.subtotal_pence), zero);
  const paid = lines.reduce((sum, line) => sum + BigInt(line.paid_pence), zero);
  const outstanding = lines.reduce((sum, line) => sum + BigInt(line.outstanding_pence), zero);
  const discrepancy = lines.some(line => line.has_discrepancy);
  return <>
    <div id="invoice-documents" className="stack">
      <Card title="Supplier invoices" action={canCreate
        ? <LinkButton primary href={path + (openForm ? "#invoice-documents" : "?create=invoice#invoice-documents")}>
          {openForm ? "Close entry form" : "Record supplier invoice"}
        </LinkButton>
        : undefined}>
        {documents.error ? <Warning message="Supplier invoices could not be loaded." /> :
          <Records caption="Supplier invoice documents" columns={["Supplier", "Invoice reference", "Date"]}
            rows={documents.data.slice(0, 25).map(row => ({
              id: row.id, cells: [
                <Link key="invoice" href={path + "?document=" + row.id + "#invoice-document"}>{row.op_suppliers?.name ?? "Supplier invoice"}</Link>,
                row.reference, dateLabel(row.invoice_date),
              ],
            }))} empty="No grouped supplier invoices recorded." />}
        {(page > 1 || (documents.data?.length ?? 0) > 25) && <nav className="actions" aria-label="Supplier invoice pages">
          {page > 1 && <LinkButton href={path + "?documentsPage=" + (page - 1) + "#invoice-documents"}>Previous</LinkButton>}
          {(documents.data?.length ?? 0) > 25 && <LinkButton href={path + "?documentsPage=" + (page + 1) + "#invoice-documents"}>Next</LinkButton>}
        </nav>}
      </Card>
      {sources && <Card title="Record supplier invoice">
        {sources.some(result => result.error) ? <Warning message="Invoice sources could not be loaded." /> :
          !sources[0].data?.length ? <Notice title="No approved receipts awaiting an invoice" /> :
            <DocumentForm action={saveInvoiceDocument.bind(null, projectId, randomUUID())}
              receipts={approvedReceipts.map(receipt => ({
                ...receipt, receiptLabel: goodsReceiptLabel({ reference: receipt.receipt_reference }), ...receiptDetails.get(receipt.id),
              }))}
              assets={sources[1].data ?? []} repairs={sources[2].data ?? []} />}
      </Card>}
    </div>

    {selected && (selected.some(result => result.error) ? <Warning message="Invoice details could not be loaded." /> :
      !document ? <Notice title="Supplier invoice unavailable in this project" tone="warning" /> :
        <div id="invoice-document" className="stack">
          <Card title={document.op_suppliers?.name ?? "Supplier invoice"}>
            {feedback === "payment" && <p className="notice notice-positive" role="status">Payment recorded.</p>}
            {feedback === "document" && <p className="notice notice-positive" role="status">Supplier invoice recorded.</p>}
            <DetailList label="Supplier invoice totals" items={[
              { label: "Invoice reference", value: document.reference },
              { label: "Invoice date", value: dateLabel(document.invoice_date) },
              { label: "Invoiced", value: pounds(total) },
              { label: "Supplier credits", value: pounds(total - paid - outstanding) },
              { label: "Paid", value: pounds(paid) },
              { label: "Outstanding", value: pounds(outstanding) },
            ]} />
            <Records caption="Invoice lines and matching records"
              columns={["Ordered item", "Line", "Order reference", "Delivery note or receipt", "Equipment", "Repair event", "Invoiced quantity", "Unit price", "Invoiced", "Balance", "Matching"]}
              rows={lines.map(line => {
                const item = display.get(line.invoice_id);
                const equipment = item?.equipment;
                return { id: line.invoice_id, cells: [
                  item?.material ?? "Invoice item", String(line.line_number), line.order_reference,
                  item?.receiptLabel ?? goodsReceiptLabel({ reference: line.receipt_reference }),
                  equipment ? [equipment.equipment_name, equipment.fleet_number || equipment.serial_number || equipment.reference].filter(Boolean).join(" · ")
                    : line.asset_reference ?? "—",
                  line.repair_description ?? "—", Number(line.quantity).toLocaleString("en-GB", { maximumFractionDigits: 3 }) + " " + line.unit,
                  pounds(line.unit_rate_pence), pounds(line.subtotal_pence), pounds(line.outstanding_pence),
                  <Link key="match" href={operationsPath(projectId, "reconciliation") + "?record=" + line.invoice_id}>
                    <Badge tone={line.has_discrepancy ? "warning" : "positive"}>{line.has_discrepancy ? "Review discrepancy" : "View match"}</Badge>
                  </Link>,
                ] };
              })} />
          </Card>
          {canPay && !discrepancy && outstanding > zero && <Card title="Record an existing payment">
            <PaymentForm key={document.id} action={saveInvoicePayment.bind(null, projectId, document.id, randomUUID(), true)} />
          </Card>}
          <Card title="Line payment balances">
            <Records caption="Payment balances by invoice line" columns={["Ordered item", "Line", "Paid", "Outstanding"]}
              rows={lines.map(line => ({
                id: line.invoice_id, cells: [
                  <Link key="payments" href={path + "?invoice=" + line.invoice_id + "#invoice-balance"}>{display.get(line.invoice_id)?.material ?? "Invoice item"}</Link>,
                  String(line.line_number), pounds(line.paid_pence), pounds(line.outstanding_pence),
                ],
              }))} />
          </Card>
        </div>)}
  </>;
}
