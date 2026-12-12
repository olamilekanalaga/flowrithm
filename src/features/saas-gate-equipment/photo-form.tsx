"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { saveGateVisitWithEvidence } from "./actions";
import { GateRecordTable } from "./record-table";
import { gatePhotoBytes, gatePhotoLimit, type GateEvidenceOperation, type GatePhotoKind } from "./photo-fields";

const watchHydration = () => () => undefined;
const clientReady = () => true;
const serverReady = () => false;

type PhotoAsset = { id: string; reference: string; equipment_name: string };
type Photo = { id: number; url: string; file: Blob; kind: GatePhotoKind; assetIds: string[] };

async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > 24_000_000) throw new Error("Choose a photo under 24 MB.");
  let image: ImageBitmap | undefined;
  try {
    image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error();
    for (const longestEdge of [1440, 1080, 800]) {
      const scale = Math.min(1, longestEdge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65, 0.5]) {
        const compressed = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (compressed && compressed.size <= gatePhotoBytes) return compressed;
      }
    }
  } catch {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= gatePhotoBytes) return file;
  } finally {
    image?.close();
  }
  throw new Error("Choose a readable JPG, PNG or WebP photo.");
}

export function GatePhotoForm({
  projectId, operation, equipment, assets = [], missingAssetIds = [], submitLabel, children, cancelHref,
}: {
  projectId: string; operation: GateEvidenceOperation; equipment: boolean; assets?: PhotoAsset[]; missingAssetIds?: string[];
  submitLabel: string; children: ReactNode; cancelHref?: string;
}) {
  const router = useRouter();
  const ready = useSyncExternalStore(watchHydration, clientReady, serverReady);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [exception, setException] = useState(false);
  const [message, setMessage] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const retakeId = useRef<number | null>(null);
  const photoId = useRef(0);
  const submitted = useRef(false);
  const urls = useRef(new Set<string>());
  const arrival = operation === "record_gate_arrival";
  const showEvidence = arrival || equipment;
  const locked = !ready || preparing || saving;
  const uncovered = missingAssetIds.some(id => !photos.some(photo => photo.kind === "equipment_identification" && photo.assetIds.includes(id)));
  let evidenceError = "";
  if (!exception && arrival && !photos.some(photo => !equipment || photo.kind === "vehicle")) {
    evidenceError = "Add a vehicle photo or record an evidence exception.";
  } else if (!exception && arrival && equipment && !photos.some(photo => photo.kind === "equipment_identification")) {
    evidenceError = "Add an equipment identification photo or record an evidence exception.";
  } else if (!exception && !arrival && uncovered) {
    evidenceError = "Add and tag identification photos for the equipment listed below, or record an evidence exception.";
  }

  useEffect(() => {
    const objectUrls = urls.current;
    return () => { objectUrls.forEach(url => URL.revokeObjectURL(url)); };
  }, []);

  function revoke(url: string) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }

  async function addPhotos(files: File[]) {
    if (!files.length) return;
    const replacement = retakeId.current;
    retakeId.current = null;
    setMessage("");
    if (replacement === null && photos.length + files.length > gatePhotoLimit) {
      setMessage("Choose up to four photos.");
      return;
    }
    setPreparing(true);
    try {
      const compressed = await Promise.all(files.map(preparePhoto));
      const replacements = compressed.map(file => {
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        return { id: photoId.current++, file, url, kind: "vehicle" as const, assetIds: [] };
      });
      if (replacement === null) setPhotos(current => [...current, ...replacements]);
      else {
        const previous = photos.find(photo => photo.id === replacement);
        if (previous) {
          revoke(previous.url);
          setPhotos(current => current.map(photo => photo.id === replacement
            ? { ...photo, file: replacements[0].file, url: replacements[0].url } : photo));
        } else {
          replacements.forEach(photo => revoke(photo.url));
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The photo could not be prepared.");
    } finally {
      setPreparing(false);
    }
  }

  function updatePhoto(id: number, update: (photo: Photo) => Partial<Photo>) {
    setPhotos(current => current.map(photo => photo.id === id ? { ...photo, ...update(photo) } : photo));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || submitted.current) return;
    setMessage("");
    const form = new FormData(event.currentTarget);
    if (evidenceError) {
      setMessage(evidenceError);
      return;
    }
    photos.forEach((photo, index) => {
      form.append("gate_photo", photo.file, "evidence");
      form.append("gate_photo_kind", equipment ? photo.kind : "vehicle");
      if (equipment) photo.assetIds.filter(id => assets.some(asset => asset.id === id))
        .forEach(id => form.append("gate_photo_assets_" + index, id));
    });
    submitted.current = true;
    setSaving(true);
    try {
      const result = await saveGateVisitWithEvidence(projectId, operation, form);
      if (result.href) {
        router.push(result.href);
        router.refresh();
        return;
      }
      setMessage(result.error || "The movement could not be saved.");
    } catch {
      setMessage("The movement could not be saved. Check your connection and try again.");
    }
    submitted.current = false;
    setSaving(false);
  }

  return <form className="stack" method="post" onSubmit={event => void submit(event)}>
    <fieldset disabled={locked} className="stack">
      {children}
      {showEvidence && <fieldset className="stack">
        <legend>Photo evidence</legend>
        {arrival ? <p className="subtle">{equipment ? "Vehicle photo and equipment identification photo required." : "Vehicle photo required."}</p>
          : missingAssetIds.length ? <p className="subtle">Identification photo needed for {assets.filter(asset => missingAssetIds.includes(asset.id)).map(asset => asset.reference).join(", ")}.</p>
            : <p className="subtle">Existing identification photos cover all linked equipment.</p>}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden
          onChange={event => { void addPhotos(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
        <input ref={upload} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
          onChange={event => { retakeId.current = null; void addPhotos(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
        <div className="actions">
          <Button variant="secondary" type="button" disabled={photos.length >= gatePhotoLimit}
            onClick={() => { retakeId.current = null; camera.current?.click(); }}>Take photo</Button>
          <Button variant="secondary" type="button" disabled={photos.length >= gatePhotoLimit}
            onClick={() => upload.current?.click()}>Choose photos</Button>
        </div>
        {!!photos.length && <GateRecordTable label="Photos attached to this movement" columns={[
          { label: "Photo", minWidth: "4rem" },
          { label: "Preview", minWidth: "9rem" },
          ...(equipment ? [{ label: "Type", minWidth: "12rem" }] : []),
          ...(equipment && assets.length ? [{ label: "Equipment identified", minWidth: "14rem" }] : []),
          { label: "Actions", minWidth: "7rem" },
        ]} rows={photos.map((photo, index) => ({
          id: String(photo.id),
          cells: [
            index + 1,
            <Image key="preview" unoptimized src={photo.url} width={400} height={240} alt={"Evidence photo " + (index + 1)}
              style={{ width: "100%", height: "auto", maxHeight: 180, objectFit: "contain" }} />,
            ...(equipment ? [<select key="kind" aria-label={"Photo " + (index + 1) + " type"} value={photo.kind} onChange={event => {
              const kind = event.currentTarget.value as GatePhotoKind;
              updatePhoto(photo.id, () => ({ kind, assetIds: [] }));
            }}>
              <option value="vehicle">Vehicle</option>
              <option value="equipment_identification">Equipment identification</option>
            </select>] : []),
            ...(equipment && assets.length ? [photo.kind === "equipment_identification" ? <fieldset key="assets" className="stack">
              <legend className="sr-only">Equipment identified in photo {index + 1}</legend>
              {assets.map(asset => <label className="actions" key={asset.id}><input type="checkbox"
                checked={photo.assetIds.includes(asset.id)} onChange={event => {
                  const checked = event.currentTarget.checked;
                  updatePhoto(photo.id, old => ({ assetIds: checked ? [...old.assetIds, asset.id] : old.assetIds.filter(id => id !== asset.id) }));
                }} />{asset.equipment_name} ({asset.reference})</label>)}
            </fieldset> : "—"] : []),
            <div key="actions" className="stack">
              <Button type="button" variant="secondary" onClick={() => { retakeId.current = photo.id; camera.current?.click(); }}>Retake</Button>
              <Button type="button" variant="secondary" onClick={() => { revoke(photo.url); setPhotos(current => current.filter(item => item.id !== photo.id)); }}>Remove</Button>
            </div>,
          ],
        }))} />}
        <label className="actions"><input type="checkbox" name="evidence_exception" value="yes" checked={exception}
          onChange={event => setException(event.currentTarget.checked)} />Record an evidence exception</label>
        {exception && <Field label="Reason evidence could not be captured">
          <textarea name="evidence_exception_reason" rows={3} required maxLength={500} />
        </Field>}
      </fieldset>}
    </fieldset>
    {message && <div role="alert"><Notice tone="negative" title="Unable to save or attach photo">{message}</Notice></div>}
    <div className="actions">
      <Button type="submit" disabled={locked || !!evidenceError}>{saving ? "Saving…" : submitLabel}</Button>
      {cancelHref && !saving && <a className="button button-secondary" href={cancelHref}>Cancel</a>}
    </div>
    {(preparing || saving) && <p role="status" className="subtle">{preparing ? "Preparing photos…" : photos.length ? "Uploading photos and saving movement…" : "Saving movement…"}</p>}
  </form>;
}
