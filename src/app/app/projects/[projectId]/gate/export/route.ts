import { notFound } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { recordCsv } from "@/features/saas-gate-equipment/csv";
import { getGateLoads, getGateVisits, getVisitLoadLinks } from "@/features/saas-gate-equipment/data";
import { departureMinutes, gateEvidenceLabel, gatePurposeLabel, gateRoles, type GateLoad } from "@/features/saas-gate-equipment/model";

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { client, role } = await requireProject(projectId);
  if (!gateRoles.includes(role)) notFound();
  try {
    const [loads, visits, links] = await Promise.all([getGateLoads(client, projectId), getGateVisits(client, projectId), getVisitLoadLinks(client, projectId)]);
    const loadsById = new Map(loads.map(load => [load.id, load]));
    const loadsByVisit = new Map<string, GateLoad[]>();
    for (const link of links) {
      const load = loadsById.get(link.load_id);
      if (!load) continue;
      const batch = loadsByVisit.get(link.visit_id) ?? [];
      batch.push(load);
      loadsByVisit.set(link.visit_id, batch);
    }
    return recordCsv("gate-visit-history", [
      "Visit", "Arrival type", "Registration", "Registration source", "Direction", "Purpose", "Vehicle", "Order references",
      "Load references", "Expected dates", "Actual supplier", "Actual driver", "Observed quantity", "Unit", "Entry gate",
      "Arrived at ISO UTC", "Departure at ISO UTC", "Exit gate", "Turnaround minutes", "Arrival notes", "Departure notes",
      "Evidence reference", "Arrival evidence", "Arrival evidence exception", "Departure evidence", "Departure evidence exception", "Approved destination", "Published instructions", "Site contact", "Routing published at ISO UTC",
    ], visits.sort((a, b) => b.arrived_at.localeCompare(a.arrived_at)).map(visit => {
      const batch = loadsByVisit.get(visit.id) ?? [];
      return [
        visit.reference, visit.load_id ? "Scheduled" : "Unexpected", visit.vehicle_plate, visit.registration_source, visit.direction,
        gatePurposeLabel(visit.purpose), visit.vehicle_description, batch.map(load => load.order_reference).join(" / "),
        batch.map(load => load.reference).join(" / "), [...new Set(batch.map(load => load.scheduled_date))].sort().join(" / "),
        visit.loaded_supplier, visit.driver_name, visit.observed_quantity, visit.observed_unit, visit.gate, visit.arrived_at, visit.departed_at, visit.departure_gate,
        departureMinutes(visit), visit.notes, visit.departure_notes, visit.evidence_reference, gateEvidenceLabel(visit.arrival_evidence_status), visit.arrival_evidence_exception,
        gateEvidenceLabel(visit.departure_evidence_status), visit.departure_evidence_exception, visit.destination,
        visit.published_instructions, visit.published_site_contact, visit.routing_approved_at,
      ];
    }));
  } catch {
    return new Response("Gate records are temporarily unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
