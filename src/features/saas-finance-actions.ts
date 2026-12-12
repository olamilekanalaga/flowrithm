"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { isOperationId } from "./saas-operations-data";

export type PaymentFormState = { error?: string };

function parsePence(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^\d{1,13}(\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, pence = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(pence.padEnd(2, "0"));
}

export async function saveInvoicePayment(
  projectId: string, invoiceId: string, submissionKey: string, document: boolean, _: PaymentFormState, form: FormData,
): Promise<PaymentFormState> {
  const { client, role } = await requireProject(projectId);
  if (!["company_admin", "finance"].includes(role) || !isOperationId(invoiceId) || !isOperationId(submissionKey)) notFound();
  const amountPence = parsePence(form.get("amount"));
  const date = form.get("date");
  const reference = form.get("reference");
  if (amountPence === null || amountPence < 1 || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || typeof reference !== "string" || !reference.trim() || reference.trim().length > 150) {
    return { error: "Enter a positive amount, a payment date and a payment reference." };
  }
  const { error } = document
    ? await client.rpc("record_invoice_document_payment", {
      p_project_id: projectId, p_document_id: invoiceId, p_submission_key: submissionKey,
      p_amount_pence: amountPence, p_paid_on: date, p_reference: reference.trim(),
    })
    : await client.rpc("record_invoice_payment", {
      p_project_id: projectId, p_invoice_id: invoiceId, p_submission_key: submissionKey,
      p_amount_pence: amountPence, p_paid_on: date, p_payment_reference: reference.trim(),
    });
  if (error) {
    if (error.code === "42501") return { error: "Payment recording requires an assigned finance role and an active project subscription." };
    if (error.code === "23505") return { error: "This submission was already used. Reopen the invoice to record another payment." };
    if (/^22/.test(error.code)) return { error: error.code === "22023" ? error.message : "Enter a valid payment date and amount." };
    return { error: "The payment could not be recorded. Try again." };
  }
  const path = "/app/projects/" + projectId + "/finance";
  revalidatePath(path);
  revalidatePath("/app/finance");
  redirect(path + (document ? "?document=" : "?invoice=") + invoiceId
    + "&saved=payment" + (document ? "#invoice-document" : "#invoice-balance"));
}

export async function saveInvoiceDocument(
  projectId: string, submissionKey: string, _: PaymentFormState, form: FormData,
): Promise<PaymentFormState> {
  const { client, role } = await requireProject(projectId);
  if (role !== "finance" || !isOperationId(submissionKey)) notFound();
  const reference = form.get("reference");
  const date = form.get("date");
  const receipts = form.getAll("receipt");
  const quantities = form.getAll("quantity");
  const rates = form.getAll("unit_price");
  const assets = form.getAll("asset");
  const repairs = form.getAll("repair");
  if (typeof reference !== "string" || !reference.trim() || reference.trim().length > 70
    || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || receipts.length < 1 || receipts.length > 50 || new Set(receipts).size !== receipts.length
    || [quantities, rates, assets, repairs].some(values => values.length !== receipts.length)) {
    return { error: "Enter the invoice details and distinct approved receipt lines." };
  }
  const lines = [];
  for (let i = 0; i < receipts.length; i++) {
    const receipt = receipts[i], quantity = quantities[i], asset = assets[i], repair = repairs[i];
    const rate = parsePence(rates[i]);
    if (!isOperationId(receipt) || typeof quantity !== "string" || !/^\d{1,7}(\.\d{1,3})?$/.test(quantity)
      || Number(quantity) <= 0 || rate === null || rate > 100000000 || (asset !== "" && !isOperationId(asset))
      || (repair !== "" && !isOperationId(repair))) return { error: "Check each quantity, unit price and source reference." };
    lines.push({ receipt_id: receipt, quantity, unit_rate_pence: rate, asset_id: asset || null, repair_event_id: repair || null });
  }
  const { data, error } = await client.rpc("record_invoice_document", {
    p_project_id: projectId, p_submission_key: submissionKey, p_reference: reference.trim(), p_invoice_date: date, p_lines: lines,
  });
  if (error) {
    if (error.code === "42501") return { error: "Recording invoices requires an assigned Finance role and an active project subscription." };
    if (error.code === "23505") return { error: "An invoice reference or receipt line is already recorded." };
    if (error.code === "22023") return { error: error.message };
    return { error: "The invoice could not be recorded. Check the entered dates and line values." };
  }
  if (!isOperationId(data)) return { error: "The saved invoice could not be opened." };
  const path = "/app/projects/" + projectId + "/finance";
  revalidatePath(path);
  revalidatePath("/app/finance");
  redirect(path + "?document=" + data + "&saved=document#invoice-document");
}
