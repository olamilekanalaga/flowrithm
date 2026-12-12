import "server-only";
import type { serverClient } from "@/lib/saas/supabase";
import type { EquipmentAsset, EquipmentEstimate, EquipmentEvent, EquipmentOrderChoice, GateBulkRoute, GateLoad, GateVisit, VisitLoadLink } from "./model";

type Client = Awaited<ReturnType<typeof serverClient>>;
type Id = { id: string };

export const gateVisitColumns = [
  "id", "reference", "load_id", "vehicle_plate", "purpose", "direction", "gate", "notes", "arrived_at", "departed_at",
  "loaded_supplier", "driver_name", "vehicle_description", "observed_quantity", "observed_unit", "evidence_reference",
  "registration_source", "departure_gate", "departure_notes", "destination", "published_instructions",
  "published_site_contact", "routing_approved_at", "arrival_evidence_status", "arrival_evidence_exception",
  "departure_evidence_status", "departure_evidence_exception",
].join(",");

async function projectRows<T extends Id>(client: Client, projectId: string, table: string, columns: string) {
  const pageSize = 500;
  const collected: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = client.from(table).select(columns).eq("project_id", projectId).order("id").limit(pageSize);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("Project records are temporarily unavailable.");
    const batch = (data ?? []) as unknown as T[];
    collected.push(...batch);
    if (batch.length < pageSize) return collected;
    cursor = batch.at(-1)?.id;
  }
}

export const getGateVisits = (client: Client, projectId: string) => projectRows<GateVisit>(client, projectId, "op_visits", gateVisitColumns);
export const getEquipmentOrders = (client: Client, projectId: string) =>
  projectRows<EquipmentOrderChoice>(client, projectId, "op_orders", "id,reference");
export const getGateLoads = (client: Client, projectId: string) => projectRows<GateLoad>(
  client, projectId, "op_gate_schedulable_loads",
  "id,reference,order_reference,supplier_name,material,unit,quantity,scheduled_date,scheduled_for,gate,unloading_location,marshal_instructions,site_contact,driver_name,vehicle_registration,approved_at,activity_type",
);

export const getEquipmentAssets = (client: Client, projectId: string) => projectRows<EquipmentAsset>(
  client, projectId, "op_equipment_lifecycle",
  "id,reference,equipment_name,serial_number,fleet_number,hire_reference,delivery_note_reference,site_location,order_id,order_reference,supplier_name,hired,notes,off_hired_at,off_hire_effective_at,delivery_visit_id,delivery_reference,collection_expected_date,collection_expected_at,expected_collection_load_id,collection_mismatch,delivered_at,collection_visit_id,collection_reference,collection_arrived_at,collected_at,physical_days",
);

export async function getVisitLoadLinks(client: Client, projectId: string) {
  const pageSize = 500;
  const rows: VisitLoadLink[] = [];
  let cursor: string | undefined;
  for (;;) {
    let query = client.from("op_visit_loads").select("visit_id,load_id,linked_at")
      .eq("project_id", projectId).order("load_id").limit(pageSize);
    if (cursor) query = query.gt("load_id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("Visit links are temporarily unavailable.");
    const batch = (data ?? []) as VisitLoadLink[];
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
    cursor = batch.at(-1)?.load_id;
  }
}

export async function getEquipmentEvents(client: Client, projectId: string, assetId: string) {
  const { data, error } = await client.from("op_equipment_events").select("id,visit_id,event_type,outcome,description,occurred_at")
    .eq("project_id", projectId).eq("asset_id", assetId).order("occurred_at", { ascending: false }).limit(500);
  if (error) throw new Error("Condition history is temporarily unavailable.");
  return (data ?? []) as EquipmentEvent[];
}

export async function getHireEvidence(client: Client, projectId: string, assetId: string, includeInvoices: boolean) {
  const [estimate, links, invoices] = await Promise.all([
    client.from("op_equipment_hire_estimates").select("asset_id,started_at,estimate_end_at,rate_period,rate_pence,minimum_periods,billing_ends_on,estimated_periods,estimated_pence,estimate_open,usage_units,usage_unit")
      .eq("project_id", projectId).eq("asset_id", assetId).maybeSingle(),
    includeInvoices
      ? client.from("op_equipment_invoice_links").select("invoice_id,linked_at").eq("project_id", projectId).eq("asset_id", assetId)
      : Promise.resolve({ data: [], error: null }),
    includeInvoices
      ? projectRows<{ id: string; reference: string; invoice_date: string; order_id: string }>(client, projectId, "op_invoices", "id,reference,invoice_date,order_id")
      : Promise.resolve([]),
  ]);
  if (estimate.error || links.error) throw new Error("Hire records are temporarily unavailable.");
  return {
    estimate: estimate.data as EquipmentEstimate | null,
    links: (links.data ?? []) as { invoice_id: string; linked_at: string }[],
    invoices,
  };
}

export async function canWriteGateEquipment(client: Client, projectId: string) {
  const { data, error } = await client.rpc("can_write_project", { p_project_id: projectId });
  if (error) throw new Error("Project permissions are temporarily unavailable.");
  return data === true;
}

export async function canPublishGateRouting(client: Client, projectId: string) {
  const { data, error } = await client.rpc("project_operations_permissions", { target_project_id: projectId });
  if (error) throw new Error("Project permissions are temporarily unavailable.");
  return Array.isArray(data?.actions) && data.actions.includes("approve_load");
}

export async function getEquipmentWithoutGatePhotos(client: Client, projectId: string, visitId: string) {
  const { data, error } = await client.rpc("gate_equipment_without_photos", { p_project_id: projectId, p_visit_id: visitId });
  if (error) return null;
  return (data ?? []) as string[];
}

export async function getGateBulkRouting(client: Client, projectId: string, loadId: string) {
  const { data, error } = await client.rpc("gate_bulk_routing_for_load", { p_project_id: projectId, p_load_id: loadId });
  if (error) return null;
  return (data ?? []) as GateBulkRoute[];
}
