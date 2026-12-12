import { purposeLabels } from "@/lib/calculations";

export type GatePurpose = keyof typeof purposeLabels;

export const gateRoles = ["company_admin", "site_manager", "traffic_marshal", "supervisor"];
export const equipmentRoles = ["company_admin", "site_manager", "procurement", "traffic_marshal", "supervisor", "finance", "commercial"];
export const equipmentCommercialRoles = ["company_admin", "procurement", "finance", "commercial"];
export const equipmentMovementRoles = ["company_admin", "site_manager", "traffic_marshal"];
export const equipmentRegisterRoles = ["company_admin", "site_manager", "procurement"];
export const equipmentHireEditRoles = ["company_admin", "procurement", "finance"];
export const equipmentInvoiceEditRoles = ["company_admin", "finance"];
export const siteRoutingRoles = ["company_admin", "site_manager"];
export const equipmentEventRoles = ["company_admin", "site_manager", "supervisor"];

export const gateEquipmentActions = [
  "record_gate_arrival", "record_gate_departure", "approve_gate_routing", "attach_equipment",
  "match_visit_loads", "register_equipment", "update_equipment_details", "schedule_equipment_collection", "off_hire_equipment",
  "confirm_off_hire_effective", "save_hire_terms", "link_equipment_invoice", "record_equipment_event",
] as const;
export type GateEquipmentAction = typeof gateEquipmentActions[number];

export type GateLoad = {
  id: string; reference: string; order_reference: string; supplier_name: string; material: string;
  unit: string; quantity: number; scheduled_date: string; scheduled_for: string | null;
  gate: string | null; unloading_location: string | null; marshal_instructions: string | null; site_contact: string | null;
  driver_name: string | null; vehicle_registration: string | null; approved_at: string | null; activity_type: string;
};

export type GateVisit = {
  id: string; reference: string; load_id: string | null; vehicle_plate: string; purpose: GatePurpose;
  direction: "inbound" | "outbound"; gate: string; notes: string; arrived_at: string; departed_at: string | null;
  loaded_supplier: string; driver_name: string; vehicle_description: string; observed_quantity: number | null; observed_unit: string;
  evidence_reference: string; registration_source: "manual" | "ocr"; departure_gate: string; departure_notes: string;
  arrival_evidence_status: "historical" | "photo_confirmed" | "exception"; arrival_evidence_exception: string;
  departure_evidence_status: "not_required" | "reused_photo" | "photo_confirmed" | "exception" | null; departure_evidence_exception: string;
  destination: string; published_instructions: string; published_site_contact: string; routing_approved_at: string | null;
};

export type EquipmentAsset = {
  id: string; reference: string; equipment_name: string; serial_number: string; supplier_name: string; hired: boolean; notes: string;
  fleet_number: string; hire_reference: string; delivery_note_reference: string; site_location: string;
  order_id: string | null; order_reference: string;
  off_hired_at: string | null; off_hire_effective_at: string | null; delivery_visit_id: string | null; delivery_reference: string | null; delivered_at: string | null;
  collection_visit_id: string | null; collection_reference: string | null; collection_arrived_at: string | null; collected_at: string | null;
  collection_expected_date: string | null; collection_expected_at: string | null; expected_collection_load_id: string | null;
  collection_mismatch: boolean;
  physical_days: number | null;
};

export type EquipmentEvent = {
  id: string; visit_id: string | null; event_type: "damage" | "repair" | "service";
  outcome: "recorded" | "attended" | "completed" | "follow_up"; description: string; occurred_at: string;
};
export type VisitLoadLink = { visit_id: string; load_id: string; linked_at: string };
export type EquipmentOrderChoice = { id: string; reference: string };

export type EquipmentEstimate = {
  asset_id: string; started_at: string | null; estimate_end_at: string; rate_period: "day" | "week" | "month" | "fixed" | "usage"; rate_pence: number;
  minimum_periods: number; billing_ends_on: "off_hire" | "collection"; estimated_periods: number | null; estimated_pence: number | null;
  estimate_open: boolean; usage_units: number | null; usage_unit: string;
};

export type GateBulkRoute = {
  portion_id: string; load_id: string; reference: string; gate: string; location: string; instructions: string;
  site_contact: string; mode: string; priority: number; remaining_quantity: number | null; unit: string; sequence_ready: boolean;
};

export function gateEvidenceLabel(status: GateVisit["arrival_evidence_status"] | GateVisit["departure_evidence_status"]) {
  switch (status) {
    case "exception": return "Evidence exception";
    case "photo_confirmed": return "Photos recorded";
    case "reused_photo": return "Existing photos verified";
    case "historical": return "Historical";
    case "not_required": return "No photo required";
    default: return "—";
  }
}

export function gatePath(projectId: string, resource: "gate" | "equipment", query?: Record<string, string>) {
  return "/app/projects/" + projectId + "/" + resource + (query ? "?" + new URLSearchParams(query) : "");
}

export function gatePurposeLabel(value: GatePurpose) {
  return purposeLabels[value] || value;
}

export function scheduledPurpose(value: string): GatePurpose {
  switch (value) {
    case "materials": return "material-delivery";
    case "material_collection": return "material-collection";
    case "equipment_hire":
    case "equipment_delivery": return "plant-delivery";
    case "equipment_collection": return "plant-collection";
    default: return "service";
  }
}

export function isEquipmentPurpose(value: string) {
  return value === "plant-delivery" || value === "plant-collection";
}

export function departureMinutes(visit: GateVisit) {
  if (visit.departed_at === null) return null;
  const duration = Date.parse(visit.departed_at) - Date.parse(visit.arrived_at);
  return Number.isFinite(duration) && duration >= 0 ? Math.round(duration / 60_000) : null;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/London" });
const gateInputFormat = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Europe/London",
});
const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });

export function gateDateTime(value: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isFinite(parsed.valueOf()) ? dayFormat.format(parsed) + (value.includes("T") ? " · " + timeFormat.format(parsed) : "") : "—";
}

export function gateDateInputValue(iso: string | null | undefined) {
  if (!iso) return undefined;
  const precise = new Date(iso);
  return Number.isFinite(precise.valueOf()) ? gateInputFormat.format(precise).replace(" ", "T") : undefined;
}

export function gateLocalTimeToIso(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const clock = Date.parse(input + ":00Z");
  if (!Number.isFinite(clock)) return null;
  const matches = [clock, clock - 3_600_000].map(time => new Date(time).toISOString())
    .filter(iso => gateDateInputValue(iso) === input);
  return matches.length === 1 ? matches[0] : null;
}

export function measuredQuantity(value: number | null, unit: string) {
  return value === null ? "—" : numberFormat.format(value) + (unit ? " " + unit : "");
}

export function equipmentState(asset: EquipmentAsset) {
  if (asset.collected_at) return "Collected";
  if (asset.collection_visit_id) return "Collection in progress";
  if (asset.off_hire_effective_at) return "Off hire · awaiting collection";
  if (asset.off_hired_at) return "Off hire requested";
  return asset.delivered_at ? "On site" : "Awaiting delivery";
}
