"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { isOperationId } from "@/features/saas-operations-data";
import { evidenceBucket, evidenceContentType } from "@/lib/saas/operational-evidence";
import { gatePhotoBytes, gatePhotoLimit, type GateEvidenceOperation, type GatePhotoKind } from "./photo-fields";
import { gateEquipmentActions, gateLocalTimeToIso, gatePath, type GateEquipmentAction } from "./model";

const fields: Record<GateEquipmentAction, string[]> = {
  record_gate_arrival: ["load_id", "vehicle_plate", "purpose", "direction", "gate", "notes", "arrived_at", "loaded_supplier",
    "driver_name", "vehicle_description", "observed_quantity", "observed_unit", "evidence_reference"],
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

function photoExtension(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return "png";
  if ([82, 73, 70, 70].every((byte, index) => bytes[index] === byte)
    && [87, 69, 66, 80].every((byte, index) => bytes[index + 8] === byte)) return "webp";
  return null;
}

async function submittedPhotos(form: FormData) {
  const files = form.getAll("gate_photo");
  const kinds = form.getAll("gate_photo_kind");
  if (files.length > gatePhotoLimit || kinds.length !== files.length) return null;
  const photos: { file_name: string; photo_kind: GatePhotoKind; asset_ids: string[]; bytes: Uint8Array<ArrayBuffer> }[] = [];
  for (const [index, file] of files.entries()) {
    const kind = kinds[index];
    const assetIds = form.getAll("gate_photo_assets_" + index);
    if (!(file instanceof File) || file.size < 1 || file.size > gatePhotoBytes ||
      (kind !== "vehicle" && kind !== "equipment_identification") || assetIds.length > 100 ||
      (kind === "vehicle" && assetIds.length) || assetIds.some(id => !isOperationId(id))) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extension = photoExtension(bytes);
    if (!extension) return null;
    photos.push({ file_name: randomUUID() + "." + extension, photo_kind: kind, asset_ids: assetIds as string[], bytes });
  }
  return photos;
}

export async function saveGateVisitWithEvidence(projectId: string, operation: GateEvidenceOperation, form: FormData) {
  const { client, role } = await requireProject(projectId);
  if (role !== "traffic_marshal" || (operation !== "record_gate_arrival" && operation !== "record_gate_departure")) {
    return { error: "You do not have permission to record this movement." };
  }

  const payload = payloadFor(operation, form);
  const rawReason = form.get("evidence_exception_reason");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (!payload || reason.length > 500 || (form.get("evidence_exception") === "yes" && !reason)) {
    return { error: "Check the movement details and enter a reason if evidence is missing." };
  }
  const photos = await submittedPhotos(form);
  if (!photos) return { error: "Choose up to four valid JPG, PNG or WebP photos." };
  if (operation === "record_gate_arrival" && !reason && !photos.length) {
    return { error: "Add at least one photo or record an evidence exception." };
  }

  let batchId: string | undefined;
  let paths: string[] = [];
  const bucket = client.storage.from(evidenceBucket);
  async function discardUnconfirmed() {
    if (!batchId) return;
    const { data } = await client.rpc("abort_gate_evidence", { p_project_id: projectId, p_batch_id: batchId });
    if (data === true) await bucket.remove(paths);
  }
  try {
    if (photos.length) {
      const visitId = operation === "record_gate_departure" ? payload.visit_id : null;
      if (operation === "record_gate_departure" && !isOperationId(visitId)) return { error: "Open a vehicle visit before saving." };
      const staged = await client.rpc("stage_gate_evidence", {
        p_project_id: projectId, p_phase: operation === "record_gate_arrival" ? "arrival" : "departure",
        p_visit_id: visitId, p_files: photos.map(({ file_name, photo_kind, asset_ids }) => ({ file_name, photo_kind, asset_ids })),
      });
      if (staged.error || !isOperationId(staged.data?.batch_id) || !isOperationId(staged.data?.visit_id)) {
        return { error: "Evidence could not be prepared. Check this visit and try again." };
      }
      batchId = staged.data.batch_id;
      paths = photos.map(photo => projectId + "/visit/" + staged.data.visit_id + "/" + photo.file_name);
      const uploads = await Promise.allSettled(photos.map((photo, index) => bucket.upload(paths[index], photo.bytes, {
        contentType: evidenceContentType(photo.file_name), cacheControl: "0", upsert: false,
      })));
      if (uploads.some(upload => upload.status === "rejected" || upload.value.error)) {
        await discardUnconfirmed();
        return { error: "A photo could not be uploaded. Check your connection and try again." };
      }
    }
    const result = await client.rpc("write_gate_equipment", {
      target_project_id: projectId, operation, payload: { ...payload, evidence_batch_id: batchId, evidence_exception_reason: reason },
    });
    if (result.error || !isOperationId(result.data)) {
      await discardUnconfirmed();
      const message = result.error?.message ?? "";
      if (/^Add |^Photo tags |^Upload all selected photos/.test(message)) return { error: message };
      if (result.error?.code === "42501") return { error: "You do not have permission to record this movement." };
      if (result.error?.code === "23505") return { error: "This departure or arrival may already be recorded. Check the visit before trying again." };
      return { error: "The movement could not be saved. Check the details and try again." };
    }
    revalidatePath(gatePath(projectId, "gate"));
    revalidatePath(gatePath(projectId, "equipment"));
    return { href: gatePath(projectId, "gate", { record: result.data, saved: operation }) };
  } catch {
    await discardUnconfirmed().catch(() => undefined);
    return { error: "The movement could not be saved. Check your connection and try again." };
  }
}
