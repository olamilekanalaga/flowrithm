"use client";

import { useState } from "react";
import { Badge, DataTable, Field, type Column } from "@/components/ui";
import { departureMinutes, equipmentState, gateDateInputValue, gateDateTime, gateEvidenceLabel, gatePath, gatePurposeLabel, measuredQuantity, scheduledPurpose,
  type EquipmentAsset, type GateLoad, type GateVisit, type VisitLoadLink } from "./model";

export function ExpectedLoads({ projectId, rows, canRecord }: { projectId: string; rows: GateLoad[]; canRecord: boolean }) {
  const sorted = [...rows].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));
  const columns: Column<GateLoad>[] = [
    { key: "material", label: "Material or activity", minWidth: "13rem", wrap: "words", sortValue: row => row.material,
      render: row => <a className="button button-ghost" href={gatePath(projectId, "gate", { load: row.id })}>{row.material}</a> },
    { key: "supplier_name", label: "Supplier", minWidth: "13rem", wrap: "words" },
    { key: "schedule", label: "Expected date", minWidth: "9rem", wrap: "nowrap",
      sortValue: row => row.scheduled_date, render: row => gateDateTime(row.scheduled_date) },
    { key: "purpose", label: "Purpose", minWidth: "9rem", wrap: "words", sortValue: row => gatePurposeLabel(scheduledPurpose(row.activity_type)),
      render: row => gatePurposeLabel(scheduledPurpose(row.activity_type)) },
    { key: "quantity", label: "Planned quantity", minWidth: "8.5rem", wrap: "nowrap",
      sortValue: row => row.quantity, render: row => measuredQuantity(row.quantity, row.unit) },
    { key: "gate", label: "Gate", minWidth: "6rem" },
    { key: "unloading_location", label: "Approved destination", minWidth: "14rem", wrap: "words",
      render: row => row.unloading_location || (row.approved_at ? "—" : "Bulk allocation") },
    { key: "marshal_instructions", label: "Instructions for Traffic Marshal", minWidth: "19rem", wrap: "words" },
    { key: "site_contact", label: "Site contact", minWidth: "10rem", wrap: "words" },
    { key: "order_reference", label: "Order reference", minWidth: "8rem", wrap: "nowrap" },
    { key: "reference", label: "Load reference", minWidth: "8rem", wrap: "nowrap" },
    { key: "action", label: "Action", render: row => <a className="button button-secondary"
      href={gatePath(projectId, "gate", canRecord ? { arrival: row.id } : { load: row.id })}>{canRecord ? "Record arrival" : "View load"}</a> },
  ];
  return <DataTable label="Approved expected arrivals" placeholder="Search material, supplier, destination or reference" rows={sorted} rowKey={row => row.id}
    columns={columns} empty="No approved loads are awaiting arrival." />;
}

type VisitRow = GateVisit & { batch: GateLoad[]; expected: string };

export function VisitHistory({ projectId, visits, loads, links }: { projectId: string; visits: GateVisit[]; loads: GateLoad[]; links: VisitLoadLink[] }) {
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const loadById = new Map(loads.map(load => [load.id, load]));
  const byVisit = new Map<string, GateLoad[]>();
  for (const link of links) {
    const load = loadById.get(link.load_id);
    if (load) {
      const batch = byVisit.get(link.visit_id) ?? [];
      batch.push(load);
      byVisit.set(link.visit_id, batch);
    }
  }
  const rows = visits.filter(visit => (!date || gateDateInputValue(visit.arrived_at)?.slice(0, 10) === date)
    && (status === "all" || (status === "on-site" && !visit.departed_at) || (status === "departed" && !!visit.departed_at)
      || (status === "routing" && !visit.departed_at && !visit.routing_approved_at)
      || (status === "evidence" && (visit.arrival_evidence_status === "exception" || visit.departure_evidence_status === "exception"))))
    .sort((a, b) => b.arrived_at.localeCompare(a.arrived_at)).map(visit => {
      const batch = byVisit.get(visit.id) ?? [];
      return { ...visit, batch, expected: [...new Set(batch.map(row => row.scheduled_date))].sort().join(" ") };
    });

  const columns: Column<VisitRow>[] = [
    { key: "vehicle_plate", label: "Vehicle registration", minWidth: "8rem", wrap: "nowrap", sortValue: row => row.vehicle_plate,
      render: row => <a className="button button-ghost" href={gatePath(projectId, "gate", { record: row.id })}>{row.vehicle_plate}</a> },
    { key: "purpose", label: "Purpose", minWidth: "9rem", wrap: "words",
      sortValue: row => gatePurposeLabel(row.purpose), render: row => gatePurposeLabel(row.purpose) },
    { key: "expectedActivity", label: "Expected material or activity", minWidth: "15rem", wrap: "words",
      sortValue: row => row.batch.map(load => load.material).join(", "),
      render: row => [...new Set(row.batch.map(load => load.material))].join(", ") || "—" },
    { key: "loaded_supplier", label: "Supplier or carrier", minWidth: "12rem", wrap: "words" },
    { key: "arrivalType", label: "Arrival type", minWidth: "9rem", wrap: "nowrap",
      sortValue: row => row.load_id ? "Scheduled" : "Unexpected", render: row => row.load_id ? "Scheduled" : "Unexpected" },
    { key: "direction", label: "Direction", minWidth: "7rem" },
    { key: "driver_name", label: "Driver", minWidth: "9rem", wrap: "words" },
    { key: "expected", label: "Expected date", minWidth: "9rem", wrap: "words", sortValue: row => row.expected,
      render: row => row.expected ? row.expected.split(" ").map(gateDateTime).join(", ") : "—" },
    { key: "arrived_at", label: "Arrival", minWidth: "10rem", wrap: "nowrap", sortValue: row => row.arrived_at,
      render: row => gateDateTime(row.arrived_at) },
    { key: "departed_at", label: "Departure", minWidth: "10rem", wrap: "nowrap", sortValue: row => row.departed_at ?? "",
      render: row => gateDateTime(row.departed_at) },
    { key: "duration", label: "Turnaround", minWidth: "7rem", wrap: "nowrap", sortValue: row => departureMinutes(row) ?? -1,
      render: row => { const duration = departureMinutes(row); return duration === null ? "—" : duration + " min"; } },
    { key: "status", label: "Status", minWidth: "10rem", wrap: "nowrap", render: row => row.departed_at
      ? <Badge tone="positive">Departed</Badge> : !row.routing_approved_at ? <Badge tone="warning">Awaiting routing</Badge> : <Badge>On site</Badge> },
    { key: "arrival_evidence_status", label: "Arrival evidence", minWidth: "10rem", wrap: "nowrap",
      sortValue: row => gateEvidenceLabel(row.arrival_evidence_status),
      render: row => <Badge tone={row.arrival_evidence_status === "exception" ? "warning" : "neutral"}>{gateEvidenceLabel(row.arrival_evidence_status)}</Badge> },
    { key: "departure_evidence_status", label: "Departure evidence", minWidth: "12rem", wrap: "nowrap",
      sortValue: row => gateEvidenceLabel(row.departure_evidence_status),
      render: row => row.departure_evidence_status ? <Badge tone={row.departure_evidence_status === "exception" ? "warning" : "neutral"}>
        {gateEvidenceLabel(row.departure_evidence_status)}</Badge> : "—" },
    { key: "destination", label: "Destination", minWidth: "13rem", wrap: "words" },
    { key: "notes", label: "Arrival notes", minWidth: "min(68vw, 22rem)", wrap: "words" },
    { key: "reference", label: "Visit reference", minWidth: "8rem", wrap: "nowrap" },
    { key: "loadReference", label: "Order and load references", minWidth: "12rem", wrap: "words", sortValue: row => row.batch[0]?.reference ?? "",
      render: row => row.batch.length ? row.batch.map(load => load.order_reference + " · " + load.reference).join(", ") : "—" },
    { key: "action", label: "Action", render: row => <a className="button button-secondary" href={gatePath(projectId, "gate", { record: row.id })}>
      {row.departed_at ? "View visit" : "Open visit"}</a> },
  ];
  return <div className="stack">
    <div className="form-grid">
      <Field label="Visit status"><select value={status} onChange={event => setStatus(event.currentTarget.value)}>
        <option value="all">All visits</option><option value="on-site">On site</option><option value="departed">Departed</option>
        <option value="routing">Awaiting routing</option><option value="evidence">Evidence exceptions</option>
      </select></Field>
      <Field label="Arrival date"><input type="date" value={date} onChange={event => setDate(event.currentTarget.value)} /></Field>
    </div>
    <DataTable label="Vehicle visit history" rows={rows} rowKey={row => row.id} columns={columns} empty="No matching vehicle visits."
      placeholder="Search registration, activity, supplier or reference" />
  </div>;
}

export function EquipmentRegister({ projectId, assets }: { projectId: string; assets: EquipmentAsset[] }) {
  const columns: Column<EquipmentAsset>[] = [
    { key: "equipment_name", label: "Equipment", minWidth: "13rem", wrap: "words", sortValue: asset => asset.equipment_name,
      render: asset => <a className="button button-ghost" href={gatePath(projectId, "equipment", { record: asset.id })}>{asset.equipment_name}</a> },
    { key: "supplier_name", label: "Supplier", minWidth: "12rem", wrap: "words" },
    { key: "status", label: "Status", minWidth: "13.5rem", wrap: "nowrap", sortValue: equipmentState, render: asset => <Badge>{equipmentState(asset)}</Badge> },
    { key: "reference", label: "Equipment reference", minWidth: "8rem", wrap: "nowrap" },
    { key: "serial_number", label: "Serial number", minWidth: "9rem", wrap: "nowrap" },
    { key: "fleet_number", label: "Fleet number", minWidth: "9rem", wrap: "nowrap" },
    { key: "hire_reference", label: "Hire reference", minWidth: "9rem", wrap: "nowrap" },
    { key: "delivery_note_reference", label: "Delivery note", minWidth: "9rem", wrap: "nowrap" },
    { key: "site_location", label: "Site location", minWidth: "12rem", wrap: "words" },
    { key: "order_reference", label: "Order reference", minWidth: "8rem", wrap: "nowrap" },
    { key: "hired", label: "Ownership", minWidth: "7rem", sortValue: asset => asset.hired ? 1 : 0, render: asset => asset.hired ? "Hired" : "Owned" },
    { key: "delivered_at", label: "Delivered", minWidth: "10rem", wrap: "nowrap", sortValue: asset => asset.delivered_at ?? "",
      render: asset => gateDateTime(asset.delivered_at) },
    { key: "off_hired_at", label: "Off-hire request", minWidth: "11rem", wrap: "nowrap", sortValue: asset => asset.off_hired_at ?? "",
      render: asset => gateDateTime(asset.off_hired_at) },
    { key: "off_hire_effective_at", label: "Off-hire effective", minWidth: "11rem", wrap: "nowrap", sortValue: asset => asset.off_hire_effective_at ?? "",
      render: asset => gateDateTime(asset.off_hire_effective_at) },
    { key: "collection_expected_date", label: "Expected collection", minWidth: "10rem", wrap: "nowrap", sortValue: asset => asset.collection_expected_date ?? "",
      render: asset => gateDateTime(asset.collection_expected_date) },
    { key: "collected_at", label: "Collected", minWidth: "10rem", wrap: "nowrap", sortValue: asset => asset.collected_at ?? "",
      render: asset => gateDateTime(asset.collected_at) },
    { key: "physical_days", label: "Physical days", minWidth: "7.5rem", wrap: "nowrap" },
    { key: "action", label: "Action", render: asset => <a className="button button-secondary" href={gatePath(projectId, "equipment", { record: asset.id })}>View equipment</a> },
  ];
  return <DataTable label="Equipment register" rows={assets} rowKey={row => row.id} columns={columns} empty="No equipment registered for this project."
    placeholder="Search equipment, reference or supplier" />;
}
