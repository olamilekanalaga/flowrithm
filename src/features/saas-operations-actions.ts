"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/saas/access";
import { isOperationId, operationalResources, operations, operationsPath, type Operation, type OperationalResource } from "./saas-operations-data";

const keys: Record<Operation, string[]> = {
  create_supplier: ["name"],
  create_order: ["supplier_id", "reference", "activity_type", "material", "specification", "quantity", "unit", "unit_price"],
  add_order_item: ["order_id", "material", "specification", "quantity", "unit", "unit_price"],
  schedule_load: ["item_id", "reference", "quantity", "scheduled_date", "driver_name", "vehicle_registration"],
  approve_load: ["load_id", "gate", "unloading_location", "marshal_instructions", "site_contact", "confirmed", "expected_routing_version"],
  revise_load_routing: ["load_id", "gate", "unloading_location", "marshal_instructions", "site_contact", "confirmed", "expected_routing_version"],
  record_arrival: ["load_id", "vehicle_plate", "purpose", "gate", "notes"],
  record_departure: ["visit_id"],
  record_receipt: ["visit_id", "load_id", "reference", "delivered_quantity", "accepted_quantity", "rejected_quantity", "damage", "evidence_reference", "exception_note"],
  record_invoice: ["receipt_id", "reference", "invoice_date", "quantity", "unit_price"],
  resolve_invoice: ["invoice_id", "decision", "credit", "details"],
};

function minorUnits(value: string) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

function buildPayload(operation: Operation, formData: FormData) {
  const payload: Record<string, string | number> = {};
  for (const field of keys[operation]) {
    const value = formData.get(field);
    if (typeof value !== "string" || value.length > 2000) {
      if (value === null) continue;
      return null;
    }
    const trimmed = value.trim();
    if (field === "unit_price" || field === "credit") {
      if (field === "credit" && trimmed === "") continue;
      const amount = minorUnits(trimmed);
      if (amount === null) return null;
      payload[field === "unit_price" ? "unit_rate_pence" : "credit_pence"] = amount;
    } else {
      payload[field] = trimmed;
    }
  }
  if (operation === "record_receipt" && !payload.reference) {
    payload.reference = "FG-GR-" + randomUUID().toUpperCase();
  }
  return payload;
}

export async function saveOperation(
  projectId: string, resource: OperationalResource, operation: Operation, formData: FormData,
) {
  const { client } = await requireUser();
  if (!isOperationId(projectId) || !operationalResources.includes(resource) || !operations.includes(operation)) notFound();
  const path = operationsPath(projectId, resource);
  const payload = buildPayload(operation, formData);
  if (!payload) redirect(path + "?error=invalid");
  const result = await client.rpc("record_project_operation", { target_project_id: projectId, operation, payload });
  if (result.error) {
    const code = result.error.code;
    const error = code === "42501" ? "permission" : code === "23505" ? "duplicate" : code === "40001" ? "routing-conflict"
      : /^(22|23)/.test(code) ? "invalid" : "unavailable";
    redirect(path + "?error=" + error);
  }
  revalidatePath(path);
  redirect(path + "?saved=" + operation);
}
