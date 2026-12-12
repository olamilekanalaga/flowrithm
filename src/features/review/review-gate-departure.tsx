"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button, Field, Notice } from "@/components/ui";
import {
  hasReviewCollectionIdentification, recordReviewGateDeparture, reviewGateClock, timeOfGateVisit,
  type ReviewGateVisit,
} from "./manual-gate-data";
import { PhotoAttachments, usePhotoAttachments } from "./photo-attachments";

export function ReviewGateDepartureForm({ visit, actor, onSaved, onCancel }: {
  visit: ReviewGateVisit; actor: string; onSaved: (visit: ReviewGateVisit) => void; onCancel?: () => void;
}) {
  const [asset, setAsset] = useState(visit.assetId ?? "");
  const [exception, setException] = useState(false);
  const [error, setError] = useState("");
  const submitted = useRef(false);
  const identification = usePhotoAttachments({ actor, maxFiles: 3, clock: reviewGateClock });
  const collection = visit.activity === "equipment-collection";
  const existing = collection && hasReviewCollectionIdentification(visit, asset);
  const ready = !collection || exception || Boolean(asset.trim() && (existing || identification.ready.length));
  const changedAsset = Boolean(visit.assetId && asset.trim() && asset.trim().toUpperCase() !== visit.assetId.toUpperCase());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitted.current || !ready || identification.busy) return;
    submitted.current = true;
    const form = new FormData(event.currentTarget);
    const result = recordReviewGateDeparture(visit.id, actor, {
      exitGate: String(form.get("exitGate") ?? ""), note: String(form.get("departureNotes") ?? ""),
      assetId: collection ? asset : undefined, photos: collection ? identification.ready : undefined,
      exception: exception ? String(form.get("departureException") ?? "") : undefined,
    });
    if (!result.ok) {
      submitted.current = false;
      setError(result.error);
      return;
    }
    identification.reset();
    onSaved(result.visit);
  }

  return <form className="stack" onSubmit={submit}>
    <p className="subtle">{visit.reference} · {visit.plate} · Arrived {timeOfGateVisit(visit.arrivedAt)}</p>
    {error && <Notice tone="negative" title="Departure could not be saved">{error}</Notice>}
    <Field label="Exit gate"><input name="exitGate" required maxLength={100} defaultValue={visit.gate} /></Field>
    <Field label="Departure notes"><textarea name="departureNotes" maxLength={500} rows={2} /></Field>
    {collection && <>
      <Field label="Collected equipment identifier">
        <input maxLength={80} value={asset} required={!exception} onChange={event => setAsset(event.currentTarget.value)} />
      </Field>
      {changedAsset && <p className="subtle">This identifier differs from the arrival record. The original identifier stays in Gate history.</p>}
      {existing ? <p className="subtle">Identification photo from this visit is available to reuse.</p> :
        <PhotoAttachments value={identification} label="Collection identification photo" required={!exception} />}
      <label className="actions"><input type="checkbox" checked={exception} onChange={event => setException(event.currentTarget.checked)} />
        Record an evidence exception</label>
      {exception && <Field label="Collection evidence exception reason">
        <textarea name="departureException" required maxLength={280} rows={2} />
      </Field>}
    </>}
    <div className="actions">
      <Button type="submit" disabled={!ready || identification.busy}>{exception ? "Confirm departure with exception" : "Confirm departure"}</Button>
      {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
    </div>
  </form>;
}
