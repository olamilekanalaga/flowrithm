"use client";

import { useState } from "react";
import { allocationGroups, getAllocationRoutes, parseAllocationQuantity, type AllocationReviewState } from "./bulk-allocation-data";
import { type AskDraftMode, type AskVisit, type PlannedLoad } from "./ask-engine";
import { isEquipmentActivity, recordReviewGateArrival, recordReviewGateDeparture, reviewGateActivities, type ReviewGateActivity } from "./manual-gate-data";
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

export function AskGateDraft({ draft, visits, loads, photos, actor, onSaved }: {
  draft: { mode: AskDraftMode; reference?: string; plate?: string };
  visits: AskVisit[]; loads: PlannedLoad[]; photos: Photos; actor: string;
  onSaved: (text: string) => void;
}) {
  const [selected, setSelected] = useState(draft.reference ?? "");
  const initialLoad = loads.find(load => load.id === draft.reference);
  const initialVisit = visits.find(visit => visit.id === draft.reference);
  const [plate, setPlate] = useState(draft.plate ?? initialVisit?.plate ?? "");
  const [gate, setGate] = useState(initialLoad?.gate ?? "Gate 1");
  const [activity, setActivity] = useState<ReviewGateActivity>(
    initialLoad && /dumper|roller|excavator/i.test(initialLoad.material) ? "equipment-delivery" : "material-delivery",
  );
  const equipmentPhotos = usePhotoAttachments({ actor, maxFiles: 2 });
  const [assetId, setAssetId] = useState("");
  const equipment = isEquipmentActivity(activity);
  const purpose = reviewGateActivities.find(row => row.value === activity)?.label ?? "Material delivery";
  const [supplier, setSupplier] = useState(initialLoad?.supplier ?? "");
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [exception, setException] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const departing = draft.mode === "departure";
  const load = loads.find(row => row.id === selected);
  const departure = visits.find(row => row.id === selected && !row.departure);
  const plateValid = /^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$/.test(plate.trim().toUpperCase());
  const evidenceMissing = !photos.ready.length;
  const measured = parseAllocationQuantity(quantity);
  const canSave = departing ? Boolean(departure) : plateValid && !!gate.trim()
    && (exception ? reason.trim().length > 0 : !evidenceMissing && !photos.busy && (!equipment || assetId.trim().length > 0
      && equipmentPhotos.ready.length > 0 && !equipmentPhotos.busy))
    && (draft.mode !== "arrival" || !!load && (!load.groupId || !!measured && measured / 1000 <= (load.quantity ?? 0)));

  function chooseLoad(reference: string) {
    const next = loads.find(row => row.id === reference);
    setSelected(reference);
    setSupplier(next?.supplier ?? "");
    setGate(next?.gate ?? "Gate 1");
    setActivity(next && /dumper|roller|excavator/i.test(next.material) ? "equipment-delivery" : "material-delivery");
    setQuantity("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    const result = departing ? recordReviewGateDeparture(selected, actor)
      : recordReviewGateArrival({
        plate, purpose, activity, actor, photos: photos.ready, assetId: equipment ? assetId : undefined,
        equipmentPhotos: equipment ? equipmentPhotos.ready : [], exception: exception ? reason.trim() : undefined,
        expectedReference: load?.order, supplier, gate, note: notes.trim(),
        allocation: load?.groupId && load.locationId && measured
          ? { groupId: load.groupId, locationId: load.locationId, quantity: measured / 1000 } : undefined,
      });
    if (!result.ok) { setError(result.error); return; }
    photos.reset();
    equipmentPhotos.reset();
    onSaved(departing ? "Departure recorded for " + result.visit.reference + " in this review session."
      : exception ? "Arrival recorded as an evidence exception for " + result.visit.reference + "."
        : "Arrival and photo evidence recorded for " + result.visit.reference + " in this review session.");
  }

  return <form className={styles.draft} onSubmit={submit}>
    <h3>{departing ? "Review departure" : draft.mode === "unexpected" ? "Review unexpected arrival" : "Review expected arrival"}</h3>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {departing ? <>
      <label className={styles.field}>Open vehicle visit<select value={selected}
        onChange={event => setSelected(event.currentTarget.value)} required>
        <option value="">Choose vehicle</option>
        {visits.filter(visit => !visit.departure).map(visit =>
          <option key={visit.id} value={visit.id}>{visit.reference} · {visit.plate} · {visit.purpose}</option>)}
      </select></label>
      {departure && <p>{departure.plate} · Arrived {departure.arrival}. The shared review record will use the current departure time.</p>}
    </> : <>
      {draft.mode === "arrival" && <label className={styles.field}>Published load and destination<select
        value={selected} onChange={event => chooseLoad(event.target.value)} required>
        <option value="">Choose a published load</option>
        {loads.map(row => <option key={row.id} value={row.id}>{row.order} · {row.material} · {row.location}</option>)}
      </select></label>}
      {load && <p className={styles.status}>{load.order} · {load.location} · {load.directions}</p>}
      <div className={styles.formGrid}>
        <label>Vehicle registration<input value={plate} onChange={event => setPlate(event.target.value.toUpperCase())}
          autoCapitalize="characters" maxLength={16} required /></label>
        <label>Vehicle purpose<select value={activity} onChange={event => setActivity(event.target.value as ReviewGateActivity)}>
          {reviewGateActivities.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}
        </select></label>
        <label>Gate<input value={gate} onChange={event => setGate(event.target.value)} maxLength={100} readOnly={!!load?.groupId} required /></label>
        <label>Supplier<input value={supplier} onChange={event => setSupplier(event.target.value)} maxLength={150} /></label>
        {load?.groupId && <label>Arrived quantity ({load.unit})<input value={quantity} inputMode="decimal"
          onChange={event => setQuantity(event.target.value)} aria-describedby="ask-remaining-quantity" required />
          <span id="ask-remaining-quantity">{load.quantity} {load.unit} available</span></label>}
      </div>
      <label className={styles.field}>Arrival notes<textarea value={notes} maxLength={500} onChange={event => setNotes(event.target.value)} /></label>
      <PhotoAttachments value={photos} label="Arrival photo evidence" />
      {equipment && <>
        <label className={styles.field}>Equipment identifier<input value={assetId}
          onChange={event => setAssetId(event.target.value)} maxLength={80} required={!exception} /></label>
        <PhotoAttachments value={equipmentPhotos} label="Equipment identification photo" />
      </>}
      <label className={styles.check}><input type="checkbox" checked={exception}
        onChange={event => setException(event.target.checked)} />Record an evidence exception</label>
      {exception ? <label className={styles.field}>Reason photo evidence is unavailable<input value={reason}
        onChange={event => setReason(event.target.value)} maxLength={280} required /></label>
        : evidenceMissing && <p className={styles.meta}>A ready photo is required for a standard arrival.</p>}
    </>}
    <div className={styles.buttons}>
      <button type="submit" className={styles.primary} disabled={!canSave}>
        {departing ? "Confirm departure" : exception ? "Confirm evidence exception" : "Confirm arrival"}
      </button>
    </div>
  </form>;
}
