"use client";

import { useRef, useState } from "react";
import { allocationGroups, getAllocationRoutes, parseAllocationQuantity, type AllocationReviewState } from "./bulk-allocation-data";
import { type AskGateDraftDetails, type PlannedLoad } from "./ask-engine";
import { isEquipmentActivity, recordReviewGateArrival, reviewGateActivities, reviewGateClock,
  useReviewGateVisits, type ReviewGateActivity } from "./manual-gate-data";
import { ReviewGateDepartureForm } from "./review-gate-departure";
import { PhotoAttachments, usePhotoAttachments } from "./photo-attachments";
import styles from "./ask-review.module.css";

const date = "2026-12-14";

export function getAskGateLoads(state: AllocationReviewState): PlannedLoad[] {
  return allocationGroups.filter(group => group.date === date).flatMap(group =>
    getAllocationRoutes(state, group.id).filter(route => route.remaining > 0).map(route => ({
      id: group.reference + "-" + route.sequence, order: group.reference, material: group.material,
      supplier: group.supplier, time: "Time unrecorded", location: route.locationName, directions: route.instructions,
      gate: route.gate, groupId: group.id, locationId: route.locationId, quantity: route.remaining, unit: group.unit,
    })));
}

type Photos = ReturnType<typeof usePhotoAttachments>;

export function AskGateDraft(props: {
  draft: AskGateDraftDetails; loads: PlannedLoad[]; photos: Photos; actor: string;
  onSaved: (text: string) => void; onCancel: () => void;
}) {
  return props.draft.mode === "departure"
    ? <AskGateDeparture draft={props.draft} actor={props.actor} onSaved={props.onSaved} onCancel={props.onCancel} />
    : <AskGateArrival {...props} />;
}

function AskGateDeparture({ draft, actor, onSaved, onCancel }: {
  draft: AskGateDraftDetails; actor: string; onSaved: (text: string) => void; onCancel: () => void;
}) {
  const visits = useReviewGateVisits().filter(visit => !visit.departedAt);
  const [selected, setSelected] = useState(draft.reference ?? "");
  const visit = visits.find(row => row.id === selected);
  return <section className={styles.draft}>
    <h3>Review departure</h3>
    <label className={styles.field}>Open vehicle visit<select value={selected} onChange={event => setSelected(event.currentTarget.value)}>
      <option value="">Choose vehicle</option>
      {visits.map(row => <option key={row.id} value={row.id}>{row.reference} · {row.plate} · {row.purpose}</option>)}
    </select></label>
    {visit ? <ReviewGateDepartureForm key={visit.id} visit={visit} actor={actor} onCancel={onCancel}
      onSaved={saved => onSaved(saved.departureException
        ? "Departure recorded with an evidence exception for " + saved.reference + "."
        : "Departure recorded for " + saved.reference + ".")} />
      : <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>}
  </section>;
}

function loadActivity(load: PlannedLoad | undefined): ReviewGateActivity {
  return load?.unit === "units" || load && /dumper|roller|excavator/i.test(load.material) ? "equipment-delivery" : "material-delivery";
}

function AskGateArrival({ draft, loads, photos, actor, onSaved, onCancel }: {
  draft: AskGateDraftDetails; loads: PlannedLoad[]; photos: Photos; actor: string;
  onSaved: (text: string) => void; onCancel: () => void;
}) {
  const [selected, setSelected] = useState(draft.reference ?? "");
  const initialLoad = loads.find(load => load.id === draft.reference);
  const [plate, setPlate] = useState(draft.plate ?? "");
  const [gate, setGate] = useState(initialLoad?.gate ?? "Gate 1");
  const [activity, setActivity] = useState<ReviewGateActivity>(
    draft.activity ?? loadActivity(initialLoad),
  );
  const equipmentPhotos = usePhotoAttachments({ actor, maxFiles: 2, clock: reviewGateClock });
  const [assetId, setAssetId] = useState(draft.assetId ?? "");
  const equipment = isEquipmentActivity(activity);
  const activityLabel = reviewGateActivities.find(row => row.value === activity)?.label ?? "Material delivery";
  const [material, setMaterial] = useState(draft.material ?? "");
  const [supplier, setSupplier] = useState(initialLoad?.supplier ?? "");
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [exception, setException] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const submitted = useRef(false);
  const load = loads.find(row => row.id === selected);
  const needsMaterial = !load && (activity === "material-delivery" || activity === "material-collection");
  const cargo = load?.material ?? material.trim();
  const purpose = cargo ? cargo + " · " + activityLabel : activityLabel;
  const plateValid = /^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$/.test(plate.trim().toUpperCase());
  const evidenceMissing = !photos.ready.length;
  const measured = parseAllocationQuantity(quantity);
  const canSave = plateValid && !!gate.trim() && (!needsMaterial || !!cargo) && !photos.busy && !equipmentPhotos.busy
    && (exception ? reason.trim().length > 0 : !evidenceMissing && (!equipment || assetId.trim().length > 0 && equipmentPhotos.ready.length > 0))
    && (draft.mode !== "arrival" || !!load && (!load.groupId || !!measured && measured / 1000 <= (load.quantity ?? 0)));

  function chooseLoad(reference: string) {
    const next = loads.find(row => row.id === reference);
    setSelected(reference);
    setSupplier(next?.supplier ?? "");
    setGate(next?.gate ?? "Gate 1");
    setActivity(draft.activity ?? loadActivity(next));
    setQuantity("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave || submitted.current) return;
    submitted.current = true;
    const result = recordReviewGateArrival({
        plate, purpose, activity, actor, photos: photos.ready, assetId: equipment ? assetId : undefined,
        equipmentPhotos: equipment ? equipmentPhotos.ready : [], exception: exception ? reason.trim() : undefined,
        expectedReference: load?.order, supplier, gate, note: notes.trim(),
        allocation: load?.groupId && load.locationId && measured
          ? { groupId: load.groupId, locationId: load.locationId, quantity: measured / 1000 } : undefined,
      });
    if (!result.ok) { submitted.current = false; setError(result.error); return; }
    photos.reset();
    equipmentPhotos.reset();
    onSaved(exception ? "Arrival recorded as an evidence exception for " + result.visit.reference + "."
        : "Arrival and photo evidence recorded for " + result.visit.reference + " in this review session.");
  }

  return <form className={styles.draft} onSubmit={submit}>
    <h3>{draft.mode === "unexpected" ? "Review unexpected arrival" : "Review expected arrival"}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
      {draft.mode === "arrival" && <label className={styles.field}>Published load and destination<select
        value={selected} onChange={event => chooseLoad(event.target.value)} required>
        <option value="">Choose a published load</option>
        {loads.map(row => <option key={row.id} value={row.id}>{row.order} · {row.material} · {row.location}</option>)}
      </select></label>}
      {load && <p className={styles.status}>{load.order} · {load.location} · {load.directions}</p>}
      <div className={styles.formGrid}>
        <label>Vehicle registration<input value={plate} onChange={event => setPlate(event.target.value.toUpperCase())}
          autoCapitalize="characters" maxLength={16} required /></label>
        <label>Vehicle purpose<select value={activity} disabled={Boolean(load)} onChange={event => setActivity(event.target.value as ReviewGateActivity)}>
          {reviewGateActivities.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}
        </select></label>
        {needsMaterial && <label>Material<input value={material} maxLength={120} required
          onChange={event => setMaterial(event.currentTarget.value)} /></label>}
        <label>Gate<input value={gate} onChange={event => setGate(event.target.value)} maxLength={100} readOnly={!!load?.groupId} required /></label>
        <label>Supplier<input value={supplier} onChange={event => setSupplier(event.target.value)} maxLength={150} /></label>
        {load?.groupId && <label>Arrived quantity ({load.unit})<input value={quantity} inputMode="decimal"
          onChange={event => setQuantity(event.target.value)} aria-describedby="ask-remaining-quantity" required />
          <span id="ask-remaining-quantity">{load.quantity} {load.unit} available</span></label>}
      </div>
      <label className={styles.field}>Arrival notes<textarea value={notes} maxLength={500} onChange={event => setNotes(event.target.value)} /></label>
      <PhotoAttachments value={photos} label="Arrival photo evidence" required={!exception} />
      {equipment && <>
        <label className={styles.field}>Equipment identifier<input value={assetId}
          onChange={event => setAssetId(event.target.value)} maxLength={80} required={!exception} /></label>
        <PhotoAttachments value={equipmentPhotos} label="Equipment identification photo" required={!exception} />
      </>}
      <label className={styles.check}><input type="checkbox" checked={exception}
        onChange={event => setException(event.target.checked)} />Record an evidence exception</label>
      {exception ? <label className={styles.field}>Reason photo evidence is unavailable<input value={reason}
        onChange={event => setReason(event.target.value)} maxLength={280} required /></label>
        : evidenceMissing && <p className={styles.meta}>A ready photo is required for a standard arrival.</p>}
    <div className={styles.buttons}>
      <button type="submit" className={styles.primary} disabled={!canSave}>
        {exception ? "Confirm evidence exception" : "Confirm arrival"}
      </button>
      <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}
