"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { isOperationId } from "@/features/saas-operations-data";
import { gateEquipmentActions, gateLocalTimeToIso, gatePath, type GateEquipmentAction } from "./model";

const fields: Record<GateEquipmentAction, string[]> = {
  record_gate_arrival: ["load_id", "vehicle_plate", "purpose", "direction", "gate", "notes", "arrived_at", "loaded_supplier",
    "driver_name", "vehicle_description", "observed_quantity", "observed_unit", "evidence_reference", "registration_source"],
  record_gate_departure: ["visit_id", "departed_at", "departure_gate", "departure_notes"],
  approve_gate_routing: ["visit_id", "destination", "published_instructions", "published_site_contact"],
  attach_equipment: ["visit_id"],
  register_equipment: ["reference", "equipment_name", "serial_number", "fleet_number", "hire_reference", "delivery_note_reference", "site_location", "order_id", "supplier_name", "hired", "notes"],
  update_equipment_details: ["asset_id", "equipment_name", "serial_number", "fleet_number", "hire_reference", "delivery_note_reference", "site_location", "order_id", "supplier_name", "notes"],
  schedule_equipment_collection: ["asset_id", "expected_collection_date", "expected_collection_load_id"],
  off_hire_equipment: ["asset_id", "occurred_at"],
  confirm_off_hire_effective: ["asset_id", "occurred_at"],
  save_hire_terms: ["asset_id", "rate_period", "rate", "minimum_periods", "billing_ends_on", "agreed_start_at", "usage_units", "usage_unit"],
  link_equipment_invoice: ["asset_id", "invoice_id"],
  record_equipment_event: ["asset_id", "visit_id", "event_type", "outcome", "description", "occurred_at"],
  match_visit_loads: ["visit_id"],
};

function payloadFor(operation: GateEquipmentAction, form: FormData) {
  const payload: Record<string, string | number | string[]> = {};
  for (const field of fields[operation]) {
    const value = form.get(field);
    if (value === null) continue;
    if (typeof value !== "string" || value.length > 2000) return null;
    const trimmed = value.trim();
    if (field === "arrived_at" || field === "departed_at" || field === "occurred_at" || field === "agreed_start_at") {
      if (!trimmed) continue;
      const iso = gateLocalTimeToIso(trimmed);
      if (iso === null) return null;
      payload[field] = iso;
    } else if (field === "rate") {
      if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return null;
      const [whole, fraction = ""] = trimmed.split(".");
      payload.rate_pence = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    } else {
      payload[field] = trimmed;
    }
  }
  if (operation === "record_gate_arrival" || operation === "attach_equipment") {
    const ids = form.getAll("asset_ids");
    if (ids.length > 100 || ids.some(id => !isOperationId(id))) return null;
    payload.asset_ids = ids as string[];
  }
  if (operation === "record_gate_arrival" || operation === "match_visit_loads") {
    const ids = form.getAll("load_ids");
    if (ids.length > 50 || ids.some(id => !isOperationId(id))) return null;
    payload.load_ids = ids as string[];
  }
  return payload;
}

export async function saveGateEquipment(projectId: string, operation: GateEquipmentAction, form: FormData) {
  const { client } = await requireProject(projectId);
  if (!gateEquipmentActions.includes(operation)) notFound();
  const resource = ["record_gate_arrival", "record_gate_departure", "approve_gate_routing", "attach_equipment", "match_visit_loads"].includes(operation) ? "gate" : "equipment";
  const recordId = form.get(resource === "gate" ? "visit_id" : "asset_id");
  const loadId = form.get("load_id");
  const fallback: Record<string, string> = isOperationId(recordId) ? { record: recordId }
    : isOperationId(loadId) ? { arrival: loadId }
      : operation === "record_gate_arrival" ? { arrival: "unexpected" }
        : operation === "register_equipment" ? { create: "1" } : {};
  const payload = payloadFor(operation, form);
  if (!payload) redirect(gatePath(projectId, resource, { ...fallback, error: "invalid" }));
  const result = await client.rpc("write_gate_equipment", { target_project_id: projectId, operation, payload });
  if (result.error || !isOperationId(result.data)) {
    const code = result.error?.code ?? "";
    const error = code === "42501" ? "permission" : code === "23505" ? "duplicate" : /^(22|23)/.test(code) ? "invalid" : "unavailable";
    redirect(gatePath(projectId, resource, { ...fallback, error }));
  }
  revalidatePath(gatePath(projectId, "gate"));
  revalidatePath(gatePath(projectId, "equipment"));
  redirect(gatePath(projectId, resource, { record: result.data, saved: operation }));
}
