import { notFound } from "next/navigation";
import { Badge, Button, Card, DetailList, Field, Metrics, Notice, PageTitle } from "@/components/ui";
import { EvidencePanel } from "@/features/saas/evidence-panel";
import { isOperationId } from "@/features/saas-operations-data";
import { gbp } from "@/lib/calculations";
import { requireProject } from "@/lib/saas/access";
import { saveGateEquipment } from "./actions";
import { EquipmentChoices, GateArrivalForm, LoadChoices } from "./arrival-form";
import { GatePhotoForm } from "./photo-form";
import {
  canPublishGateRouting, canWriteGateEquipment, getEquipmentAssets, getEquipmentEvents, getEquipmentOrders,
  getEquipmentWithoutGatePhotos, getGateBulkRouting, getGateLoads, getGateVisits, getHireEvidence, getVisitLoadLinks,
} from "./data";
import {
  departureMinutes, equipmentCommercialRoles, equipmentEventRoles, equipmentHireEditRoles, equipmentInvoiceEditRoles,
  equipmentMovementRoles, equipmentRegisterRoles, equipmentRoles, equipmentState, gateDateInputValue,
  gateDateTime, gateEvidenceLabel, gatePath, gatePurposeLabel, gateRoles, isEquipmentPurpose, measuredQuantity,
  scheduledPurpose, type EquipmentAsset, type EquipmentEvent, type EquipmentOrderChoice, type GateBulkRoute, type GateLoad, type GateVisit,
} from "./model";
import { EquipmentRegister, ExpectedLoads, VisitHistory } from "./records";
import { GateRecordTable } from "./record-table";

export type GateEquipmentQuery = {
  record?: string; load?: string; arrival?: string; create?: string; saved?: string; error?: string; photo?: string;
};

const savedMessages: Record<string, string> = {
  record_gate_arrival: "Arrival recorded", record_gate_departure: "Departure recorded", approve_gate_routing: "Routing published",
  attach_equipment: "Equipment linked to visit", register_equipment: "Equipment registered", off_hire_equipment: "Off-hire request recorded",
  confirm_off_hire_effective: "Off-hire effective time recorded", save_hire_terms: "Hire terms saved",
  link_equipment_invoice: "Invoice linked", record_equipment_event: "Equipment event recorded",
  match_visit_loads: "Approved loads linked", update_equipment_details: "Equipment details saved",
  schedule_equipment_collection: "Expected collection recorded",
};
const errorMessages: Record<string, string> = {
  invalid: "Check the details and try again.", permission: "This role cannot save this record, or the project is read-only.",
  duplicate: "A matching record already exists. Check the reference or any open visit.",
  unavailable: "The record could not be saved. Try again.",
};

function Feedback({ query, writable }: { query: GateEquipmentQuery; writable: boolean }) {
  const saved = query.saved && Object.hasOwn(savedMessages, query.saved) ? savedMessages[query.saved] : undefined;
  const error = query.error && Object.hasOwn(errorMessages, query.error) ? errorMessages[query.error] : undefined;
  return <>
    {!writable && <Notice title="Read-only project">Historical records remain available to authorised roles.</Notice>}
    {saved && <Notice title={saved} tone="positive" />}
    {error && <Notice title="Unable to save" tone="negative">{error}</Notice>}
  </>;
}

function LoadDetails({ load, routes }: { load: GateLoad; routes?: GateBulkRoute[] | null }) {
  return <Card title="Approved load and routing"><DetailList label="Approved load and routing" items={[
    { label: "Material or activity", value: load.material },
    { label: "Expected supplier", value: load.supplier_name || "—" },
    { label: "Purpose", value: gatePurposeLabel(scheduledPurpose(load.activity_type)) },
    { label: "Expected date", value: gateDateTime(load.scheduled_date) },
    { label: "Expected quantity", value: measuredQuantity(load.quantity, load.unit) },
    { label: "Expected driver", value: load.driver_name || "—" },
    { label: "Expected registration", value: load.vehicle_registration || "—" },
    { label: "Expected gate", value: load.gate },
    { label: "Approved destination", value: load.unloading_location || (load.approved_at ? "—" : "Bulk allocation") },
    { label: "Instructions for Traffic Marshal", value: load.marshal_instructions },
    { label: "Site contact", value: load.site_contact || "—" },
    { label: "Published", value: gateDateTime(load.approved_at) },
    { label: "Order reference", value: load.order_reference },
    { label: "Load reference", value: load.reference },
  ]} />
    {routes === null && <Notice title="Bulk routing is temporarily unavailable" tone="warning" />}
    {!!routes?.length && <GateRecordTable label="Approved bulk allocations" columns={[
      { label: "Load reference", minWidth: "8rem", nowrap: true },
      { label: "Gate", minWidth: "6rem", nowrap: true },
      { label: "Approved location", minWidth: "13rem" },
      { label: "Remaining", minWidth: "8rem", nowrap: true },
      { label: "Sequence", minWidth: "10rem" },
      { label: "Site contact", minWidth: "10rem" },
      { label: "Instructions for Traffic Marshal", minWidth: "18rem" },
    ]} rows={routes.map(route => ({ id: route.portion_id, cells: [
      route.reference, route.gate || "—", route.location, measuredQuantity(route.remaining_quantity, route.unit),
      route.sequence_ready ? "Ready" : "Waiting for earlier allocation", route.site_contact || "—", route.instructions,
    ] }))} />}
  </Card>;
}

function LinkedLoadRouting({ projectId, loads }: { projectId: string; loads: GateLoad[] }) {
  if (!loads.length) return null;
  return <Card title="Linked loads and current routing">
    <GateRecordTable label="Linked loads and current routing" columns={[
      { label: "Material or activity", minWidth: "12rem" }, { label: "Expected supplier", minWidth: "12rem" },
      { label: "Purpose", minWidth: "9rem" }, { label: "Expected driver", minWidth: "10rem" },
      { label: "Expected registration", minWidth: "8rem", nowrap: true }, { label: "Expected date", minWidth: "9rem", nowrap: true },
      { label: "Expected quantity", minWidth: "9rem", nowrap: true }, { label: "Expected gate", minWidth: "8rem", nowrap: true },
      { label: "Approved destination", minWidth: "14rem" }, { label: "Instructions for Traffic Marshal", minWidth: "18rem" },
      { label: "Site contact", minWidth: "10rem" }, { label: "Published", minWidth: "10rem", nowrap: true },
      { label: "Order reference", minWidth: "8rem", nowrap: true }, { label: "Load reference", minWidth: "8rem", nowrap: true },
    ]} rows={loads.map(load => ({ id: load.id, cells: [
      <a key="load" href={gatePath(projectId, "gate", { load: load.id })}>{load.material}</a>, load.supplier_name || "—",
      gatePurposeLabel(scheduledPurpose(load.activity_type)), load.driver_name || "—", load.vehicle_registration || "—", gateDateTime(load.scheduled_date), measuredQuantity(load.quantity, load.unit), load.gate,
      load.unloading_location || (load.approved_at ? "—" : "Bulk allocation"), load.marshal_instructions,
      load.site_contact || "—", gateDateTime(load.approved_at), load.order_reference, load.reference,
    ] }))} />
  </Card>;
}

function GateVisitDetail({ projectId, visit, loads, expected, assets, writable, canRecord, canRoute, canAttach, photo, missingAssetIds }: {
  projectId: string; visit: GateVisit; loads: GateLoad[]; expected: GateLoad[]; assets: EquipmentAsset[]; writable: boolean;
  canRecord: boolean; canRoute: boolean; canAttach: boolean; photo?: string; missingAssetIds: string[] | null;
}) {
  const duration = departureMinutes(visit);
  const load = loads.find(row => row.id === visit.load_id);
  const matchable = expected.filter(row => scheduledPurpose(row.activity_type) === visit.purpose);
  const linkedLoadIds = loads.map(row => row.id);
  const linked = assets.filter(asset => asset.delivery_visit_id === visit.id || asset.collection_visit_id === visit.id);
  const eligible = assets.filter(asset => visit.purpose === "plant-collection" ? asset.delivered_at && !asset.collection_visit_id : !asset.delivery_visit_id);
  const routable = !visit.load_id && !visit.routing_approved_at && !visit.departed_at;
  const hasBulkRouting = loads.some(row => !row.approved_at);
  return <>
    <Card title="Vehicle visit" action={<Badge tone={routable ? "warning" : visit.departed_at ? "positive" : "neutral"}>
      {visit.departed_at ? "Departed" : routable ? "Awaiting routing" : "On site"}
    </Badge>}><DetailList label="Vehicle visit" items={[
      { label: "Vehicle registration", value: visit.vehicle_plate },
      { label: "Registration capture", value: visit.registration_source === "ocr" ? "Historical capture" : "Manual entry" },
      { label: "Purpose", value: gatePurposeLabel(visit.purpose) },
      { label: "Movement direction", value: visit.direction === "outbound" ? "Outbound" : "Inbound" },
      { label: "Arrival type", value: visit.load_id ? "Scheduled visit" : "Unexpected visit" },
      { label: "Expected material or activity", value: [...new Set(loads.map(row => row.material))].join(", ") || "—" },
      { label: "Vehicle description", value: visit.vehicle_description || "—" },
      { label: "Actual supplier or carrier", value: visit.loaded_supplier || "—" },
      { label: "Actual driver", value: visit.driver_name || "—" },
      { label: "Observed quantity", value: measuredQuantity(visit.observed_quantity, visit.observed_unit) },
      { label: "Delivery note or ticket number", value: visit.evidence_reference || "—" },
      { label: "Arrival evidence", value: gateEvidenceLabel(visit.arrival_evidence_status) },
      ...(visit.arrival_evidence_exception ? [{ label: "Arrival evidence exception", value: visit.arrival_evidence_exception }] : []),
      { label: "Departure evidence", value: gateEvidenceLabel(visit.departure_evidence_status) },
      ...(visit.departure_evidence_exception ? [{ label: "Departure evidence exception", value: visit.departure_evidence_exception }] : []),
      { label: "Entry gate", value: visit.gate },
      { label: "Expected dates", value: loads.length ? [...new Set(loads.map(row => row.scheduled_date))].sort().map(gateDateTime).join(", ") : "—" },
      { label: "Actual arrival", value: gateDateTime(visit.arrived_at) },
      { label: "Departure", value: gateDateTime(visit.departed_at) },
      { label: "Exit gate", value: visit.departure_gate || "—" },
      { label: "Turnaround", value: duration === null ? "—" : duration + " min" },
      { label: "Arrival notes", value: visit.notes || "—" },
      { label: "Departure notes", value: visit.departure_notes || "—" },
      { label: "Order and load references", value: loads.map(row => row.order_reference + " · " + row.reference).join(", ") || "—" },
    ]} /></Card>
    {(visit.arrival_evidence_status === "exception" || visit.departure_evidence_status === "exception") &&
      <Notice title="Evidence incomplete" tone="warning" />}
    {writable && canRecord && !visit.departed_at && loads.length > 0 && <div className="actions">
      <a className="button button-secondary" href={"/app/projects/" + projectId + "/allocation/gate?visit=" + visit.id}>
        {hasBulkRouting ? "Choose approved bulk allocation" : "Check bulk allocations"}
      </a>
    </div>}
    {routable && <Notice title="Awaiting routing" tone="warning">Hold the vehicle at the gate until a destination and instructions are published.</Notice>}
    {visit.routing_approved_at && <Card title={visit.load_id ? "Routing recorded on arrival" : "Published routing"}>
      <DetailList label="Routing history" items={[
        { label: "Destination", value: visit.destination }, { label: "Instructions for Traffic Marshal", value: visit.published_instructions },
        { label: "Site contact", value: visit.published_site_contact || "—" }, { label: "Published", value: gateDateTime(visit.routing_approved_at) },
      ]} />
    </Card>}
    <LinkedLoadRouting projectId={projectId}
      loads={loads.filter(row => row.id !== load?.id || row.approved_at !== visit.routing_approved_at)} />
    {writable && canAttach && matchable.length > 0 && <Card title="Link approved loads to this visit">
      <form className="stack" action={saveGateEquipment.bind(null, projectId, "match_visit_loads")}>
        <input type="hidden" name="visit_id" value={visit.id} />
        <LoadChoices loads={matchable} legend="Matching approved loads" />
        <div className="actions"><Button type="submit">Link selected loads</Button></div>
      </form>
    </Card>}
    {writable && canRoute && routable && <Card title="Publish routing for unexpected vehicle">
      <form className="stack" action={saveGateEquipment.bind(null, projectId, "approve_gate_routing")}>
        <input type="hidden" name="visit_id" value={visit.id} />
        <Field label="Destination"><input name="destination" maxLength={250} required /></Field>
        <Field label="Instructions for Traffic Marshal"><textarea rows={3} name="published_instructions" maxLength={2000} required /></Field>
        <Field label="Site contact"><input name="published_site_contact" maxLength={150} /></Field>
        <div className="actions"><Button type="submit">Publish routing</Button></div>
      </form>
    </Card>}
    {isEquipmentPurpose(visit.purpose) && <Card title="Equipment on this visit">
      {linked.some(asset => asset.collection_mismatch && asset.collection_visit_id === visit.id) &&
        <Notice title="Actual equipment differs from the collection plan" tone="warning">The equipment on the original collection plan remains unchanged.</Notice>}
      <EquipmentRegister projectId={projectId} assets={linked} />
      {!visit.departed_at && writable && canAttach && eligible.length > 0 && <form className="stack" action={saveGateEquipment.bind(null, projectId, "attach_equipment")}>
        <input type="hidden" name="visit_id" value={visit.id} />
        <EquipmentChoices assets={assets} purpose={visit.purpose} plannedLoads={linkedLoadIds} />
        <div className="actions"><Button type="submit">Link selected equipment</Button></div>
      </form>}
    </Card>}
    <EvidencePanel projectId={projectId} recordType="visit" recordId={visit.id} feedback={photo} />
    {writable && canRecord && !visit.departed_at && <Card title="Record departure">
      {missingAssetIds === null && <Notice title="Could not check existing equipment photos" tone="warning" />}
      <GatePhotoForm projectId={projectId} operation="record_gate_departure" equipment={linked.length > 0}
        assets={linked} missingAssetIds={missingAssetIds ?? linked.map(asset => asset.id)} submitLabel="Record departure">
        <input type="hidden" name="visit_id" value={visit.id} />
        <div className="form-grid">
          <Field label="Exit gate"><input name="departure_gate" maxLength={150} defaultValue={visit.gate} required /></Field>
        </div>
        <Field label="Departure notes"><textarea name="departure_notes" maxLength={2000} rows={3} /></Field>
      </GatePhotoForm>
    </Card>}
  </>;
}

export async function GatePage({ projectId, query }: { projectId: string; query: GateEquipmentQuery }) {
  const { client, role, project } = await requireProject(projectId);
  if (!gateRoles.includes(role)) notFound();
  const result = await Promise.all([
    getGateLoads(client, projectId), getGateVisits(client, projectId), getEquipmentAssets(client, projectId), getVisitLoadLinks(client, projectId),
    canWriteGateEquipment(client, projectId), canPublishGateRouting(client, projectId),
  ]).catch(() => null);
  if (!result) return <Notice tone="negative" title="Gate records are temporarily unavailable" />;
  const [loads, visits, assets, links, writable, canRoute] = result;
  const canRecord = writable && role === "traffic_marshal";
  const usedLoads = new Set(links.map(link => link.load_id));
  const expected = loads.filter(load => !usedLoads.has(load.id));
  const visit = query.record ? visits.find(row => row.id === query.record) : undefined;
  if (query.record && !visit) notFound();
  const selectedLoad = query.load ? loads.find(row => row.id === query.load) : undefined;
  if (query.load && !selectedLoad) notFound();
  const arrivalLoad = isOperationId(query.arrival) ? expected.find(row => row.id === query.arrival) : undefined;
  if (isOperationId(query.arrival) && !arrivalLoad) notFound();
  const routeLoad = selectedLoad ?? arrivalLoad;
  const [missingAssetIds, bulkRouting] = await Promise.all([
    visit && canRecord && !visit.departed_at ? getEquipmentWithoutGatePhotos(client, projectId, visit.id) : Promise.resolve([]),
    routeLoad ? getGateBulkRouting(client, projectId, routeLoad.id) : Promise.resolve(undefined),
  ]);
  const specific = !!(visit || selectedLoad || query.arrival);
  const base = gatePath(projectId, "gate");
  return <div className="stack">
    <PageTitle title={visit ? visit.vehicle_plate + " · " + gatePurposeLabel(visit.purpose) : selectedLoad ? selectedLoad.material + " · Expected" :
      query.arrival === "unexpected" ? "Log unexpected vehicle" : arrivalLoad ? "Record expected arrival" : "Gate and logistics"}
      subtitle={project.name} action={specific ? <a className="button button-secondary" href={base}>Back to gate</a>
        : <a className="button button-secondary" href={base + "/export"}>Export CSV</a>} />
    <Feedback query={query} writable={writable} />
    {visit ? <GateVisitDetail projectId={projectId} visit={visit} loads={loads.filter(row => links.some(link => link.visit_id === visit.id && link.load_id === row.id))} expected={expected} assets={assets}
      writable={writable} canRecord={canRecord} canRoute={canRoute} canAttach={equipmentMovementRoles.includes(role)} photo={query.photo} missingAssetIds={missingAssetIds} />
      : selectedLoad ? <>
        <LoadDetails load={selectedLoad} routes={bulkRouting} />
        {canRecord && !usedLoads.has(selectedLoad.id) && <div className="actions"><a className="button button-primary" href={gatePath(projectId, "gate", { arrival: selectedLoad.id })}>Record arrival</a></div>}
      </> : query.arrival && canRecord ? query.arrival === "select" ? <Card title="Choose expected delivery or activity">
        <form action={base}>
          <div className="actions">
            <Field label="Expected delivery or activity"><select name="arrival" defaultValue="" required>
              <option value="" disabled>Choose a delivery or activity</option>
              {expected.map(load => <option key={load.id} value={load.id}>{load.material} · {load.supplier_name || "Supplier unrecorded"} · {load.unloading_location || "Bulk allocation"} ({load.reference})</option>)}
            </select></Field>
            <Button type="submit">Continue</Button>
          </div>
        </form>
      </Card> : arrivalLoad || query.arrival === "unexpected" ? <>
        {arrivalLoad && <LoadDetails load={arrivalLoad} routes={bulkRouting} />}
        <Card title="Arrival details"><GateArrivalForm projectId={projectId} load={arrivalLoad} assets={assets} expected={expected} /></Card>
      </> : <Notice title="Select an approved expected load" /> : query.arrival ? <Notice title="Arrival logging is unavailable for this project role" /> : <>
        <Metrics items={[
          { label: "Expected loads", value: expected.length },
          { label: "Vehicles on site", value: visits.filter(row => !row.departed_at).length },
          { label: "Awaiting routing", value: visits.filter(row => !row.departed_at && !row.routing_approved_at).length },
          { label: "Departed", value: visits.filter(row => !!row.departed_at).length },
        ]} />
        {canRecord && <div className="actions">
          {expected.length > 0 && <a className="button button-primary" href={gatePath(projectId, "gate", { arrival: "select" })}>Record expected arrival</a>}
          <a className="button button-secondary" href={gatePath(projectId, "gate", { arrival: "unexpected" })}>Log unexpected vehicle</a>
        </div>}
        <Card title="Expected deliveries"><ExpectedLoads projectId={projectId} rows={expected} canRecord={canRecord} /></Card>
        <Card title="Visit history"><VisitHistory projectId={projectId} visits={visits} loads={loads} links={links} /></Card>
      </>}
  </div>;
}

function vehicleVisitLabel(visit: GateVisit) {
  return [visit.vehicle_plate, gatePurposeLabel(visit.purpose), gateDateTime(visit.arrived_at)].join(" · ");
}

function EquipmentCondition({ projectId, assetId, events, visits, editable, linkableGate }: {
  projectId: string; assetId: string; events: EquipmentEvent[]; visits: GateVisit[]; editable: boolean; linkableGate: boolean;
}) {
  const labels = new Map(visits.map(visit => [visit.id, vehicleVisitLabel(visit)]));
  return <Card title="Damage, repair and service history">
    <div className="table-scroll" role="region" aria-label="Equipment condition history table" tabIndex={0}>
      <table aria-label="Equipment condition history">
        <thead><tr><th scope="col">Event</th><th scope="col">Outcome</th><th scope="col">Recorded time</th><th scope="col">Linked vehicle visit</th><th scope="col">Notes</th></tr></thead>
        <tbody>{events.length ? events.map(event => <tr key={event.id}>
          <td style={{ minWidth: "7rem", textTransform: "capitalize" }}>{event.event_type}</td>
          <td style={{ minWidth: "7rem" }}>{{ recorded: "Recorded", attended: "Attended", completed: "Completed", follow_up: "Follow-up required" }[event.outcome]}</td>
          <td style={{ minWidth: "10rem" }}>{gateDateTime(event.occurred_at)}</td>
          <td style={{ minWidth: "12rem" }}>{event.visit_id
            ? linkableGate ? <a href={gatePath(projectId, "gate", { record: event.visit_id })}>{labels.get(event.visit_id) ?? "Visit record"}</a>
              : labels.get(event.visit_id) ?? "Visit record"
            : "—"}</td>
          <td style={{ minWidth: "min(64vw, 18rem)" }}>{event.description}</td>
        </tr>) : <tr><td className="table-empty" colSpan={5}>No damage, repair or service events recorded.</td></tr>}</tbody>
      </table>
    </div>
    {editable && <form className="stack" action={saveGateEquipment.bind(null, projectId, "record_equipment_event")}>
      <input type="hidden" name="asset_id" value={assetId} />
      <div className="form-grid">
        <Field label="Event type"><select name="event_type"><option value="damage">Damage</option><option value="repair">Repair</option><option value="service">Service</option></select></Field>
        <Field label="Outcome"><select name="outcome"><option value="recorded">Recorded</option><option value="attended">Attended</option><option value="completed">Completed</option><option value="follow_up">Follow-up required</option></select></Field>
        <Field label="Event time (UK)" hint="Leave blank to use the current time."><input name="occurred_at" type="datetime-local" /></Field>
        <Field label="Related visit"><select name="visit_id" defaultValue=""><option value="">No linked visit</option>
          {visits.map(visit => <option key={visit.id} value={visit.id}>{vehicleVisitLabel(visit)}</option>)}
        </select></Field>
      </div>
      <Field label="Condition and work recorded"><textarea name="description" rows={3} maxLength={2000} required /></Field>
      <div className="actions"><Button type="submit">Record event</Button></div>
    </form>}
  </Card>;
}

const hirePeriodLabels = { day: "Daily", week: "Weekly", month: "Monthly", fixed: "Fixed price", usage: "Usage-based" };

function HireDetails({ projectId, asset, commercial, editable, showInvoices, linkInvoices }: {
  projectId: string; asset: EquipmentAsset; commercial: Awaited<ReturnType<typeof getHireEvidence>>; editable: boolean;
  showInvoices: boolean; linkInvoices: boolean;
}) {
  const { estimate, links, invoices } = commercial;
  const linkedIds = new Set(links.map(link => link.invoice_id));
  const unlinked = invoices.filter(invoice => !linkedIds.has(invoice.id) && (!asset.order_id || invoice.order_id === asset.order_id));
  return <>
    <Card title="Hire agreement and estimate">
      {estimate ? <DetailList label="Hire agreement" items={[
        { label: "Agreed start", value: gateDateTime(estimate.started_at) },
        { label: "Rate basis", value: hirePeriodLabels[estimate.rate_period] },
        { label: "Agreed rate", value: gbp(estimate.rate_pence / 100) },
        { label: "Minimum billable units", value: estimate.minimum_periods },
        { label: "Charges end at", value: estimate.billing_ends_on === "off_hire" ? "Effective off-hire time" : "Physical collection" },
        ...(estimate.rate_period === "usage" ? [{ label: "Measured usage", value: measuredQuantity(estimate.usage_units, estimate.usage_unit) }] : []),
        { label: "Estimated billable units", value: estimate.estimated_periods ?? "—" },
        { label: "Estimated hire charge", value: estimate.estimated_pence === null ? "—" : gbp(estimate.estimated_pence / 100) },
        { label: estimate.estimate_open ? "Estimate as of" : "Estimate end", value: gateDateTime(estimate.estimate_end_at) },
      ]} /> : <p className="subtle">No hire terms recorded for this equipment.</p>}
      {editable && <form className="stack" action={saveGateEquipment.bind(null, projectId, "save_hire_terms")}>
        <input type="hidden" name="asset_id" value={asset.id} />
        <div className="form-grid">
          <Field label="Agreed billing start (UK)"><input name="agreed_start_at" type="datetime-local"
            defaultValue={gateDateInputValue(estimate?.started_at ?? asset.delivered_at)} required /></Field>
          <Field label="Rate basis"><select name="rate_period" defaultValue={estimate?.rate_period ?? "day"}>
            {Object.entries(hirePeriodLabels).map(([unit, label]) => <option key={unit} value={unit}>{label}</option>)}
          </select></Field>
          <Field label="Agreed rate (£)"><input name="rate" type="number" min="0" max="1000000" step="0.01"
            defaultValue={estimate ? (estimate.rate_pence / 100).toFixed(2) : undefined} required /></Field>
          <Field label="Minimum billable units"><input name="minimum_periods" type="number" min="0" max="999" defaultValue={estimate?.minimum_periods ?? 0} /></Field>
          <Field label="Charges end at"><select name="billing_ends_on" defaultValue={estimate?.billing_ends_on ?? "off_hire"}>
            <option value="off_hire">Effective off-hire time</option><option value="collection">Physical collection</option>
          </select></Field>
          <Field label="Usage quantity" hint="For usage-based hire."><input type="number" min="0" max="9999999.999" step="0.001" name="usage_units" defaultValue={estimate?.usage_units ?? undefined} /></Field>
          <Field label="Usage unit" hint="For usage-based hire."><input name="usage_unit" maxLength={30} defaultValue={estimate?.usage_unit ?? ""} /></Field>
        </div>
        <div className="actions"><Button type="submit">Save hire terms</Button></div>
      </form>}
    </Card>
    {showInvoices && <Card title="Linked invoices">
      <div className="table-scroll" role="region" aria-label="Equipment invoice links table" tabIndex={0}>
        <table aria-label="Equipment invoice links">
          <thead><tr><th scope="col">Invoice</th><th scope="col">Invoice date</th><th scope="col">Linked</th></tr></thead>
          <tbody>{links.length ? links.map(link => {
            const invoice = invoices.find(row => row.id === link.invoice_id);
            return <tr key={link.invoice_id}><td>{invoice?.reference ?? "Invoice record"}</td>
              <td>{gateDateTime(invoice?.invoice_date ?? null)}</td><td>{gateDateTime(link.linked_at)}</td></tr>;
          }) : <tr><td className="table-empty" colSpan={3}>No linked invoices.</td></tr>}</tbody>
        </table>
      </div>
      {linkInvoices && unlinked.length > 0 && <form className="stack" action={saveGateEquipment.bind(null, projectId, "link_equipment_invoice")}>
        <input type="hidden" name="asset_id" value={asset.id} />
        <Field label="Project invoice"><select name="invoice_id" defaultValue="" required><option value="" disabled>Select invoice</option>
          {unlinked.map(invoice => <option key={invoice.id} value={invoice.id}>{invoice.reference}</option>)}</select></Field>
        <div className="actions"><Button type="submit">Link invoice</Button></div>
      </form>}
    </Card>}
  </>;
}

function EquipmentDetailsForm({ projectId, orders, asset }: { projectId: string; orders: EquipmentOrderChoice[]; asset?: EquipmentAsset }) {
  return <Card title={asset ? "Edit equipment details" : "Equipment details"}>
    <form className="stack" action={saveGateEquipment.bind(null, projectId, asset ? "update_equipment_details" : "register_equipment")}>
      {asset && <input type="hidden" name="asset_id" value={asset.id} />}
      <div className="form-grid">
        {!asset && <Field label="Project equipment reference"><input name="reference" maxLength={70} required /></Field>}
        <Field label="Equipment name"><input name="equipment_name" maxLength={150} defaultValue={asset?.equipment_name} required /></Field>
        <Field label="Serial number"><input name="serial_number" maxLength={150} defaultValue={asset?.serial_number} /></Field>
        <Field label="Fleet number"><input name="fleet_number" maxLength={150} defaultValue={asset?.fleet_number} /></Field>
        <Field label="Hire reference"><input name="hire_reference" maxLength={150} defaultValue={asset?.hire_reference} /></Field>
        <Field label="Delivery note reference"><input name="delivery_note_reference" maxLength={150} defaultValue={asset?.delivery_note_reference} /></Field>
        <Field label="Site location"><input name="site_location" maxLength={250} defaultValue={asset?.site_location} /></Field>
        <Field label="Supplier"><input name="supplier_name" maxLength={150} defaultValue={asset?.supplier_name} /></Field>
        {orders.length > 0 && <Field label="Related purchase order"><select name="order_id" defaultValue={asset?.order_id ?? ""}>
          <option value="">No linked order</option>{orders.map(order => <option key={order.id} value={order.id}>{order.reference}</option>)}
        </select></Field>}
        {!asset && <Field label="Ownership"><select name="hired"><option value="true">Hired</option><option value="false">Owned</option></select></Field>}
      </div>
      <Field label="Equipment notes"><textarea name="notes" rows={3} maxLength={2000} defaultValue={asset?.notes} /></Field>
      <div className="actions"><Button type="submit">{asset ? "Save details" : "Register equipment"}</Button>
        {!asset && <a className="button button-secondary" href={gatePath(projectId, "equipment")}>Cancel</a>}</div>
    </form>
  </Card>;
}

async function EquipmentDetail({ projectId, asset, role, writable, photo }: {
  projectId: string; asset: EquipmentAsset; role: string; writable: boolean; photo?: string;
}) {
  const { client } = await requireProject(projectId);
  const canSeeHire = asset.hired && equipmentCommercialRoles.includes(role);
  const canWriteDetails = writable && equipmentRegisterRoles.includes(role);
  const showInvoices = role !== "procurement";
  const [events, visits, commercial, collections, orders] = await Promise.all([
    getEquipmentEvents(client, projectId, asset.id), getGateVisits(client, projectId),
    canSeeHire ? getHireEvidence(client, projectId, asset.id, showInvoices) : Promise.resolve(null),
    canWriteDetails ? getGateLoads(client, projectId).then(loads => loads.filter(load => load.activity_type === "equipment_collection")) : Promise.resolve([]),
    canWriteDetails ? getEquipmentOrders(client, projectId) : Promise.resolve([]),
  ]).catch(() => [null, null, null, [], []] as const);
  const canRequestOffHire = canWriteDetails && asset.hired && asset.delivered_at && !asset.off_hire_effective_at;
  const canViewGate = gateRoles.includes(role);
  const deliveryVisit = visits?.find(visit => visit.id === asset.delivery_visit_id);
  const collectionVisit = visits?.find(visit => visit.id === asset.collection_visit_id);
  return <>
    <Card title="Equipment record"><DetailList label="Equipment lifecycle" items={[
      { label: "Equipment", value: asset.equipment_name }, { label: "Reference", value: asset.reference },
      { label: "Status", value: <Badge>{equipmentState(asset)}</Badge> },
      { label: "Serial number", value: asset.serial_number || "—" }, { label: "Fleet number", value: asset.fleet_number || "—" },
      { label: "Hire reference", value: asset.hire_reference || "—" }, { label: "Delivery note reference", value: asset.delivery_note_reference || "—" },
      { label: "Site location", value: asset.site_location || "—" }, { label: "Order", value: asset.order_reference || "—" },
      { label: "Supplier", value: asset.supplier_name || "—" },
      { label: "Ownership", value: asset.hired ? "Hired" : "Owned" },
      { label: "Delivery vehicle visit", value: asset.delivery_visit_id && canViewGate
        ? <a href={gatePath(projectId, "gate", { record: asset.delivery_visit_id })}>
          {deliveryVisit ? vehicleVisitLabel(deliveryVisit) : "View delivery vehicle visit"}
        </a> : asset.delivery_visit_id ? "Delivery vehicle visit recorded" : "—" },
      { label: "Delivered", value: gateDateTime(asset.delivered_at) },
      ...(asset.hired ? [
        { label: "Off-hire requested", value: gateDateTime(asset.off_hired_at) },
        { label: "Off-hire effective", value: gateDateTime(asset.off_hire_effective_at) },
      ] : []),
      { label: "Collection vehicle visit", value: asset.collection_visit_id && canViewGate
        ? <a href={gatePath(projectId, "gate", { record: asset.collection_visit_id })}>
          {collectionVisit ? vehicleVisitLabel(collectionVisit) : "View collection vehicle visit"}
        </a> : asset.collection_visit_id ? "Collection vehicle visit recorded" : "—" },
      { label: "Expected collection date", value: gateDateTime(asset.collection_expected_date) },
      { label: "Collection vehicle arrived", value: gateDateTime(asset.collection_arrived_at) },
      { label: "Collected", value: gateDateTime(asset.collected_at) },
      ...(asset.collection_mismatch ? [{ label: "Collection exception", value: "Actual asset differs from the original plan" }] : []),
      { label: "Physical days on site", value: asset.physical_days ?? "—" },
      { label: "Notes", value: asset.notes || "—" },
    ]} /></Card>
    {events && visits ? <EquipmentCondition projectId={projectId} assetId={asset.id} events={events} visits={visits}
      editable={writable && equipmentEventRoles.includes(role)} linkableGate={canViewGate} /> : <Notice title="Condition history is unavailable" tone="warning" />}
    <EvidencePanel projectId={projectId} recordType="equipment" recordId={asset.id} feedback={photo} />
    {commercial && <HireDetails projectId={projectId} asset={asset} commercial={commercial} editable={writable && equipmentHireEditRoles.includes(role)}
      showInvoices={showInvoices} linkInvoices={writable && equipmentInvoiceEditRoles.includes(role)} />}
    {canRequestOffHire && <Card title={asset.off_hired_at ? "Confirm effective off-hire" : "Record off-hire request"}>
      <form className="stack" action={saveGateEquipment.bind(null, projectId, asset.off_hired_at ? "confirm_off_hire_effective" : "off_hire_equipment")}>
        <input type="hidden" name="asset_id" value={asset.id} />
        <Field label={asset.off_hired_at ? "Effective time (UK)" : "Request time (UK)"} hint="Leave blank to use the current time.">
          <input type="datetime-local" name="occurred_at" />
        </Field>
        <div className="actions"><Button type="submit">{asset.off_hired_at ? "Confirm effective off-hire" : "Record off-hire request"}</Button></div>
      </form>
    </Card>}
    {canWriteDetails && !asset.collection_visit_id && <Card title="Plan equipment collection">
      <form className="stack" action={saveGateEquipment.bind(null, projectId, "schedule_equipment_collection")}>
        <input type="hidden" name="asset_id" value={asset.id} />
        <div className="form-grid">
          <Field label="Expected collection date"><input name="expected_collection_date" type="date" defaultValue={asset.collection_expected_date ?? ""} /></Field>
          {collections.length > 0 && <Field label="Approved collection load" hint="Uses the load’s expected date when selected.">
            <select name="expected_collection_load_id" defaultValue={asset.expected_collection_load_id ?? ""}><option value="">No linked load</option>
              {collections.map(load => <option value={load.id} key={load.id}>{load.material} · {load.supplier_name || "Supplier unrecorded"} · {gateDateTime(load.scheduled_date)} ({load.reference})</option>)}
            </select>
          </Field>}
        </div>
        <div className="actions"><Button type="submit">Save collection plan</Button></div>
      </form>
    </Card>}
    {canWriteDetails && <EquipmentDetailsForm projectId={projectId} orders={[...orders]} asset={asset} />}
  </>;
}

export async function EquipmentPage({ projectId, query }: { projectId: string; query: GateEquipmentQuery }) {
  const { client, role, project } = await requireProject(projectId);
  if (!equipmentRoles.includes(role)) notFound();
  const result = await Promise.all([getEquipmentAssets(client, projectId), canWriteGateEquipment(client, projectId)]).catch(() => null);
  if (!result) return <Notice title="Equipment records are temporarily unavailable" tone="negative" />;
  const [assets, writable] = result;
  const selected = query.record ? assets.find(asset => asset.id === query.record) : undefined;
  if (query.record && !selected) notFound();
  const canRegister = writable && equipmentRegisterRoles.includes(role);
  const orderOptions = query.create && canRegister ? await getEquipmentOrders(client, projectId).catch(() => []) : [];
  const base = gatePath(projectId, "equipment");
  return <div className="stack">
    <PageTitle title={selected ? selected.equipment_name : query.create ? "Register equipment" : "Equipment"} subtitle={project.name}
      action={selected || query.create ? <a className="button button-secondary" href={base}>Equipment register</a>
        : <div className="actions">{canRegister && <a className="button button-primary" href={gatePath(projectId, "equipment", { create: "1" })}>Register equipment</a>}
          <a className="button button-secondary" href={base + "/export"}>Export CSV</a></div>} />
    <Feedback query={query} writable={writable} />
    {selected ? <EquipmentDetail projectId={projectId} asset={selected} role={role} writable={writable} photo={query.photo} />
      : query.create && canRegister ? <EquipmentDetailsForm projectId={projectId} orders={orderOptions} />
        : <Card title="Equipment register"><EquipmentRegister projectId={projectId} assets={assets} /></Card>}
  </div>;
}
