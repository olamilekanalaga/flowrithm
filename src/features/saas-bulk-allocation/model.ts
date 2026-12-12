export type Schedule = {
  id: string; reference: string; order_reference: string; supplier_name: string; scheduled_date: string; activity_type: string;
  material: string; specification: string; unit: string; quantity: number; available: number; context_key: string;
  separate_routing_at: string | null;
};
export type Portion = {
  id: string; load_id: string; reference: string; quantity: number; remaining: number; unit: string; gate: string; location: string;
  instructions: string; site_contact: string; mode: "flexible" | "sequential"; priority: number | null; version: number;
  published_at: string; published_by: string;
};
export type Observation = {
  id: string; visit_reference: string; observed_quantity: number | null; observed_unit: string | null; actual_location: string | null;
  planned_location: string | null; consumed_quantity: number; result: string; recorded_at: string;
};
export type AllocationWorkspace = {
  version: number; can_publish: boolean; schedules: Schedule[]; portions: Portion[]; observations: Observation[];
  reminders: { missing: number; partial: number; tomorrow_missing: number; excess: number; revised: number; unallocated_actuals: number };
};
export type GateAllocation = {
  portion_id: string; load_id: string; reference: string; gate: string; location: string; instructions: string; site_contact: string;
  mode: Portion["mode"]; priority: number | null; remaining_quantity: number; unit: string; sequence_ready: boolean;
};

export const allocationResult: Record<string, string> = {
  applied: "Allocation balance updated",
  excess: "Quantity exceeded the selected allocation",
  no_confirmed_allocation: "No confirmed allocation selected",
  allocation_changed: "Selected allocation has changed",
  unmeasured: "Quantity could not be verified",
  incompatible_unit: "Actual unit differs from planned unit",
  unknown_location: "Actual location could not be verified",
  location_differs: "Actual location differs from approved location",
  sequence_pending: "Earlier allocation still has a balance",
  vehicle_count_already_recorded: "Visit was already counted",
  measurement_already_recorded: "Measurement was already recorded for this route",
};
