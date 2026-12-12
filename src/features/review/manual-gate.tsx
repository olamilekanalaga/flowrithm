"use client";

import { useState, type FormEvent } from "react";
import { Badge, Button, Card, DataTable, Field, Notice, type Column } from "@/components/ui";
import {
  allocationDates, allocationGroups, formatAllocationQuantity, getAllocationRoutes, parseAllocationQuantity,
  useAllocationReview,
} from "./bulk-allocation-data";
import {
  isEquipmentActivity, recordReviewGateArrival, reviewGateActivities,
  reviewGateClock, timeOfGateVisit, useReviewGateVisits, type ReviewGateActivity, type ReviewGateVisit,
} from "./manual-gate-data";
import { ReviewGateDepartureForm } from "./review-gate-departure";
import { ReviewFactTable } from "./review-tables";
import { PhotoAttachments, PhotoEvidenceTable, usePhotoAttachments } from "./photo-attachments";
import styles from "./manual-gate.module.css";

type RouteChoice = { source: string; groupId: string; locationId: string };
type Feedback = { tone: "positive" | "negative"; text: string };

function field(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function visitDuration(visit: ReviewGateVisit) {
  if (!visit.departedAt) return "—";
  const minutes = Math.max(0, Math.floor((Date.parse(visit.departedAt) - Date.parse(visit.arrivedAt)) / 60_000));
  if (minutes < 1) return "Under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} h ${remainder} min` : `${hours} h`;
}

function photoSummary(visit: ReviewGateVisit) {
  if (visit.exception || visit.departureException) return "Incomplete";
  return visit.example ? "Fictional example" : "Complete";
}

const calendarDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });
const recordedAt = (timestamp: string) => calendarDate.format(new Date(timestamp)) + " · " + timeOfGateVisit(timestamp);
const evidenceBadge = (visit: ReviewGateVisit) => <Badge tone={visit.exception || visit.departureException ? "warning" : "neutral"}>
  {photoSummary(visit)}
</Badge>;

function PlantMovements({ visits, showDetails }: {
  visits: readonly ReviewGateVisit[]; showDetails: (id: string) => void;
}) {
  const equipment = visits.filter(visit => isEquipmentActivity(visit.activity));
  const equipmentId = (visit: ReviewGateVisit) => visit.departureAssetId || visit.assetId || "—";
  const columns: Column<ReviewGateVisit>[] = [
    { key: "purpose", label: "Movement", minWidth: 162, wrap: "words", sortValue: visit => visit.purpose,
      render: visit => <Button variant="ghost" aria-label={visit.purpose + " for " + visit.plate}
        onClick={() => showDetails(visit.id)}>{visit.purpose}</Button> },
    { key: "plate", label: "Vehicle registration", minWidth: 134, wrap: "nowrap" },
    { key: "supplier", label: "Supplier / operator", minWidth: 182, wrap: "words" },
    { key: "equipment", label: "Equipment identifier", minWidth: 142, wrap: "nowrap", sortValue: equipmentId,
      render: visit => equipmentId(visit) },
    { key: "reference", label: "Visit reference", minWidth: 108, wrap: "nowrap" },
    { key: "arrivedAt", label: "Vehicle arrival", minWidth: 178, wrap: "nowrap", sortValue: visit => visit.arrivedAt,
      render: visit => recordedAt(visit.arrivedAt) },
    { key: "departedAt", label: "Vehicle departure", minWidth: 178, wrap: "nowrap", sortValue: visit => visit.departedAt ?? "",
      render: visit => visit.departedAt ? recordedAt(visit.departedAt) : "—" },
    { key: "evidence", label: "Evidence", minWidth: 128, wrap: "nowrap", sortValue: photoSummary, render: evidenceBadge },
  ];
  return <Card title="Plant movements">
    <DataTable label="Plant movements" columns={columns} rows={equipment} rowKey={visit => visit.id}
      placeholder="Search plant, registration or supplier" empty="No recorded plant movements" />
  </Card>;
}

function GateHistory({
  actor,
  details,
  showDetails,
  onFeedback,
}: {
  actor: string;
  details?: string;
  showDetails: (id?: string) => void;
  onFeedback: (feedback: Feedback) => void;
}) {
  const visits = useReviewGateVisits();
  const selected = visits.find(visit => visit.id === details);

  const [departingId, setDepartingId] = useState<string>();
  const departing = visits.find(visit => visit.id === departingId && !visit.departedAt);

  const columns: Column<ReviewGateVisit>[] = [
    {
      key: "plate", label: "Vehicle registration", minWidth: 135, wrap: "nowrap", sortValue: row => row.plate,
      render: row => <button id={row.reference} className={styles.recordLink} type="button" onClick={() => showDetails(row.id)}>
        {row.plate}
      </button>,
    },
    { key: "purpose", label: "Activity", minWidth: 162, wrap: "words" },
    { key: "supplier", label: "Supplier / operator", minWidth: 170, wrap: "words" },
    { key: "date", label: "Date", minWidth: 118, wrap: "nowrap", sortValue: row => row.arrivedAt,
      render: row => calendarDate.format(new Date(row.arrivedAt)) },
    {
      key: "status", label: "Vehicle status", minWidth: 118, wrap: "nowrap",
      sortValue: row => row.departedAt ? "Departed" : "On site",
      render: row => <Badge tone={row.departedAt ? "neutral" : "positive"}>{row.departedAt ? "Departed" : "On site"}</Badge>,
    },
    {
      key: "arrivedAt", label: "Arrived", minWidth: 98, wrap: "nowrap", sortValue: row => row.arrivedAt,
      render: row => timeOfGateVisit(row.arrivedAt),
    },
    {
      key: "departedAt", label: "Departed", minWidth: 104, wrap: "nowrap",
      sortValue: row => row.departedAt ?? "",
      render: row => row.departedAt ? timeOfGateVisit(row.departedAt) : "—",
    },
    {
      key: "turnaround", label: "Turnaround", minWidth: 124, wrap: "nowrap",
      render: row => visitDuration(row),
    },
    {
      key: "photos", label: "Evidence", minWidth: 130, wrap: "nowrap",
      sortValue: row => photoSummary(row),
      render: evidenceBadge,
    },
    { key: "reference", label: "Visit reference", minWidth: 112, wrap: "nowrap" },
    {
      key: "action", label: "Action", minWidth: 170, wrap: "nowrap",
      render: row => row.departedAt
        ? <Button variant="ghost" onClick={() => showDetails(row.id)}>View record</Button>
        : <Button variant="secondary" onClick={() => setDepartingId(row.id)}>Record departure</Button>,
    },
  ];

  return <>
    <Card title="Gate visit history" className={styles.history}
      action={<a className="button button-secondary" href="#manual-entry">Log arrival</a>}>
      <DataTable label="Gate visit history" columns={columns} rows={[...visits]} rowKey={row => row.id}
        placeholder="Search registration, activity, supplier or reference" empty="No matching gate visits" />
    </Card>
    {departing && <Card title="Review vehicle departure">
      <ReviewGateDepartureForm key={departing.id} visit={departing} actor={actor} onCancel={() => setDepartingId(undefined)}
        onSaved={visit => {
          setDepartingId(undefined);
          showDetails(visit.id);
          onFeedback({ tone: "positive", text: visit.departureException
            ? `Departure recorded with an evidence exception for ${visit.plate}.`
            : `Departure recorded for ${visit.plate}.` });
        }} />
    </Card>}
    {selected && <Card title={selected.plate + " · " + selected.purpose} action={<Button variant="ghost" onClick={() => showDetails()}>Close record</Button>}>
      <div className="stack">
        <ReviewFactTable label="Gate visit details" rows={[
          { label: "Vehicle registration", value: selected.plate },
          { label: "Activity", value: selected.purpose },
          { label: "Supplier / operator", value: selected.supplier },
          { label: "Entry gate", value: selected.gate },
          { label: "Arrival", value: recordedAt(selected.arrivedAt) },
          { label: "Arrival recorded by", value: selected.arrivalActor },
          { label: "Exit gate", value: selected.exitGate },
          { label: "Departure", value: selected.departedAt ? recordedAt(selected.departedAt) : undefined },
          { label: "Departure recorded by", value: selected.departureActor },
          { label: "Turnaround", value: visitDuration(selected) },
          { label: "Visit reference", value: selected.reference },
          { label: "Arrival notes", value: selected.note },
          { label: "Departure notes", value: selected.departureNote },
        ]} />
        <h3>Routing and equipment</h3>
        <ReviewFactTable label="Visit routing and equipment" rows={[
          { label: "Order reference", value: selected.expectedReference },
          { label: "Activity source", value: selected.allocation ? "Approved allocation" : selected.expectedReference ? "Expected vehicle" : "Unallocated operational vehicle" },
          ...(selected.allocation ? [
            { label: "Allocation record", value: selected.allocation.reference },
            { label: "Allocated arrival", value: formatAllocationQuantity(selected.allocation.quantity, selected.allocation.unit) },
            { label: "Unloading location", value: selected.allocation.location },
            { label: "Instructions for traffic marshal", value: selected.allocation.instructions },
            { label: "Allocation version", value: selected.allocation.version },
          ] : []),
          ...(isEquipmentActivity(selected.activity) ? [
            { label: "Equipment identifier", value: selected.assetId },
            { label: "Collected equipment identifier", value: selected.departureAssetId },
          ] : []),
        ]} />
        <h3>Evidence</h3>
        <ReviewFactTable label="Visit evidence" rows={[
          { label: "Evidence status", value: evidenceBadge(selected) },
          { label: "Vehicle photos recorded", value: selected.photoCount },
          { label: "Equipment photos recorded", value: selected.equipmentPhotoCount },
          { label: "Collection photos recorded", value: selected.departurePhotoCount ?? 0 },
          { label: "Arrival evidence exception", value: selected.exception },
          { label: "Departure evidence exception", value: selected.departureException },
          ...(selected.photoCount + selected.equipmentPhotoCount + (selected.departurePhotoCount ?? 0) >
            selected.photos.length + selected.equipmentPhotos.length + (selected.departurePhotos?.length ?? 0)
            ? [{ label: "Preview availability", value: "Available in the session that captured the photo, until the page reloads." }] : []),
        ]} />
        <PhotoEvidenceTable label="Archived vehicle photos" attachments={selected.photos} />
        <PhotoEvidenceTable label="Archived equipment identification photos" attachments={selected.equipmentPhotos} />
        <PhotoEvidenceTable label="Archived collection identification photos" attachments={selected.departurePhotos ?? []} />
      </div>
    </Card>}
    <PlantMovements visits={visits} showDetails={showDetails} />
  </>;
}

export function ManualGateReview({
  initialGroupId,
  initialLocationId,
  actor = "Casey Reed",
}: {
  initialGroupId?: string;
  initialLocationId?: string;
  actor?: string;
}) {
  const allocations = useAllocationReview();
  const source = `${initialGroupId ?? ""}/${initialLocationId ?? ""}`;
  const initialChoice: RouteChoice = { source, groupId: initialGroupId ?? "", locationId: initialLocationId ?? "" };
  const [choice, setChoice] = useState(initialChoice);
  const selection = choice.source === source ? choice : initialChoice;
  const [activity, setActivity] = useState<ReviewGateActivity>("material-delivery");
  const [exception, setException] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [details, showDetails] = useState<string>();
  const vehiclePhotos = usePhotoAttachments({ actor, clock: reviewGateClock });
  const equipmentPhotos = usePhotoAttachments({ actor, maxFiles: 4, clock: reviewGateClock });
  const group = allocationGroups.find(item => item.id === selection.groupId);
  const routes = group ? getAllocationRoutes(allocations, group.id) : [];
  const eligibleRoutes = routes.filter(item => item.available);
  const route = selection.locationId
    ? eligibleRoutes.find(item => item.locationId === selection.locationId)
    : eligibleRoutes.length === 1 ? eligibleRoutes[0] : undefined;
  const entryActivity: ReviewGateActivity = group ? (group.unit === "units" ? "equipment-delivery" : "material-delivery") : activity;
  const equipment = isEquipmentActivity(entryActivity);
  const activityLabel = reviewGateActivities.find(item => item.value === entryActivity)?.label ?? "Operational vehicle";

  function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (vehiclePhotos.busy || (equipment && equipmentPhotos.busy)) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const reason = exception ? field(values, "exceptionReason") : undefined;
    if (group && !route) {
      setFeedback({ tone: "negative", text: "Choose an approved unloading location." });
      return;
    }
    const quantity = group ? parseAllocationQuantity(field(values, "quantity")) : null;
    if (group && (quantity === null || quantity <= 0)) {
      setFeedback({ tone: "negative", text: "Enter a valid quantity for this allocated arrival." });
      return;
    }

    const result = recordReviewGateArrival({
      plate: field(values, "plate"),
      purpose: group ? group.material + " delivery" : activityLabel,
      activity: entryActivity,
      actor,
      gate: route?.gate || field(values, "gate"),
      supplier: group?.supplier ?? field(values, "supplier"),
      assetId: equipment ? field(values, "assetId") : undefined,
      photos: vehiclePhotos.ready,
      equipmentPhotos: equipment ? equipmentPhotos.ready : undefined,
      exception: reason,
      note: field(values, "note"),
      expectedReference: group?.reference,
      allocation: group && route && quantity !== null ? {
        groupId: group.id, locationId: route.locationId, quantity: quantity / 1000,
      } : undefined,
    });
    if (!result.ok) {
      setFeedback({ tone: "negative", text: result.error });
      return;
    }
    form.reset();
    vehiclePhotos.reset();
    equipmentPhotos.reset();
    setException(false);
    showDetails(result.visit.id);
    setFeedback({ tone: "positive", text: reason
      ? `Arrival ${result.visit.reference} recorded with an evidence exception.`
      : `Arrival ${result.visit.reference} recorded.` });
  }

  return <div className="stack">
    {feedback && <div role={feedback.tone === "positive" ? "status" : undefined}>
      <Notice title={feedback.text} tone={feedback.tone} />
    </div>}
    <GateHistory actor={actor} details={details} showDetails={showDetails} onFeedback={setFeedback} />
    <section id="manual-entry" aria-label="Manual gate entry" className={styles.entryAnchor}>
      <Card title="Manual gate entry">
        <form className="stack" onSubmit={record}>
          <div className={styles.formGrid}>
            <Field label="Vehicle registration"><input name="plate" maxLength={16} required autoComplete="off" autoCapitalize="characters" spellCheck={false} className={styles.plate} /></Field>
            <div className="field">
              <label htmlFor="review-gate-group">Expected delivery or activity</label>
              <select id="review-gate-group" value={selection.groupId} onChange={event => setChoice({ source, groupId: event.currentTarget.value, locationId: "" })}>
                <option value="">Unallocated operational vehicle</option>
                {allocationGroups.map(item => <option key={item.id} value={item.id}>
                  {item.material} · {item.supplier} · {allocationDates.find(date => date.value === item.date)?.label ?? item.date} ({item.reference})
                </option>)}
              </select>
            </div>
            {!group && <>
              <div className="field">
                <label htmlFor="review-gate-activity">Activity</label>
                <select id="review-gate-activity" value={activity} onChange={event => setActivity(event.currentTarget.value as ReviewGateActivity)}>
                  {reviewGateActivities.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="review-gate-entry">Entry gate</label>
                <select id="review-gate-entry" name="gate">
                  <option>Gate 1</option><option>Gate 2</option><option>Gate 3</option>
                </select>
              </div>
              <Field label="Supplier / operator"><input name="supplier" autoComplete="organization" maxLength={120} /></Field>
            </>}
            {group && <>
              <div className="field">
                <label htmlFor="review-gate-location">Approved unloading location</label>
                <select id="review-gate-location" value={route?.locationId ?? ""} required
                  onChange={event => setChoice({ source, groupId: group.id, locationId: event.currentTarget.value })}>
                  <option value="">Choose location</option>
                  {eligibleRoutes.map(item => <option key={item.locationId} value={item.locationId}>
                    {item.locationName} · {formatAllocationQuantity(item.remaining, group.unit)} remaining
                  </option>)}
                </select>
              </div>
              <Field label={`Arrival quantity (${group.unit})`}><input name="quantity" inputMode="decimal" defaultValue="1" required /></Field>
            </>}
            {equipment && <Field label="Equipment identifier"><input name="assetId" autoComplete="off" maxLength={60} required={!exception} /></Field>}
          </div>
          {group && !routes.length && <Notice title="No locations approved for this activity group." tone="warning" />}
          {group && routes.length > 0 && eligibleRoutes.length === 0 && <Notice title="No approved quantity remains for this activity group." tone="warning" />}
          {group && route && <ReviewFactTable label="Approved delivery routing" rows={[
            { label: "Supplier", value: group.supplier },
            { label: "Entry gate", value: route.gate },
            { label: "Unloading location", value: route.locationName },
            { label: "Instructions for traffic marshal", value: route.instructions },
            { label: "Remaining", value: formatAllocationQuantity(route.remaining, group.unit) },
          ]} />}
          <PhotoAttachments value={vehiclePhotos} label="Vehicle photos" required={!exception} />
          {equipment && <PhotoAttachments value={equipmentPhotos} label="Equipment identification photos" required={!exception} />}
          <div className={styles.exception}>
            <label><input type="checkbox" checked={exception} onChange={event => setException(event.currentTarget.checked)} />
              Flag incomplete evidence
            </label>
            {exception && <Field label="Evidence exception reason"><textarea name="exceptionReason" maxLength={300} required /></Field>}
          </div>
          <Field label="Gate notes"><textarea name="note" maxLength={500} /></Field>
          <div className="actions">
            <Button type="submit" disabled={vehiclePhotos.busy || equipment && equipmentPhotos.busy}>
              {exception ? "Record incomplete arrival" : "Record arrival"}
            </Button>
          </div>
        </form>
      </Card>
    </section>
  </div>;
}
