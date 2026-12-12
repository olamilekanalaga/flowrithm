import { notFound } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { recordCsv } from "@/features/saas-gate-equipment/csv";
import { getEquipmentAssets } from "@/features/saas-gate-equipment/data";
import { equipmentRoles, equipmentState } from "@/features/saas-gate-equipment/model";

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { client, role } = await requireProject(projectId);
  if (!equipmentRoles.includes(role)) notFound();
  try {
    const assets = await getEquipmentAssets(client, projectId);
    return recordCsv("equipment-register", [
      "Reference", "Equipment", "Fleet number", "Serial number", "Hire reference", "Delivery note", "Order", "Supplier", "Ownership", "Site location",
      "Delivery visit", "Delivered at ISO UTC", "Off-hire requested at ISO UTC", "Off-hire effective at ISO UTC", "Expected collection date",
      "Collection visit", "Collection arrival at ISO UTC", "Collected at ISO UTC", "Collection mismatch", "Physical days", "Status", "Notes",
    ], assets.sort((a, b) => a.reference.localeCompare(b.reference)).map(asset => [
      asset.reference, asset.equipment_name, asset.fleet_number, asset.serial_number, asset.hire_reference, asset.delivery_note_reference,
      asset.order_reference, asset.supplier_name, asset.hired ? "Hired" : "Owned", asset.site_location, asset.delivery_reference, asset.delivered_at,
      asset.off_hired_at, asset.off_hire_effective_at, asset.collection_expected_date, asset.collection_reference, asset.collection_arrived_at,
      asset.collected_at, asset.collection_mismatch, asset.physical_days, equipmentState(asset), asset.notes,
    ]));
  } catch {
    return new Response("Equipment records are temporarily unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
