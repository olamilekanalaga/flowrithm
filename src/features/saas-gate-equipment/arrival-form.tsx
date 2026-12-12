"use client";

import { useState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { purposeLabels } from "@/lib/calculations";
import { gatePath, isEquipmentPurpose, scheduledPurpose, type EquipmentAsset, type GateLoad, type GatePurpose } from "./model";
import { saveGateEquipment } from "./actions";

type PlateDetector = new () => { detect: (image: ImageBitmap) => Promise<{ rawValue: string }[]> };

export function EquipmentChoices({ assets, purpose, plannedLoads = [] }: { assets: EquipmentAsset[]; purpose: string; plannedLoads?: string[] }) {
  if (!isEquipmentPurpose(purpose)) return null;
  const collection = purpose === "plant-collection";
  const eligible = assets.filter(asset => collection ? asset.delivered_at && !asset.collection_visit_id : !asset.delivery_visit_id);
  return <fieldset className="stack">
    <legend>Equipment records</legend>
    {eligible.length ? <div className="form-grid">
      {eligible.map(asset => <label key={asset.id} className="actions">
        <input name="asset_ids" type="checkbox" value={asset.id} /> {asset.reference} · {asset.equipment_name}
        {asset.expected_collection_load_id && plannedLoads.includes(asset.expected_collection_load_id) && " (expected)"}
      </label>)}
    </div> : <p className="subtle">No eligible equipment records for this movement.</p>}
  </fieldset>;
}

function RegistrationField({ expected }: { expected?: string | null }) {
  const [registration, setRegistration] = useState("");
  const [source, setSource] = useState("manual");
  const [message, setMessage] = useState("");
  const [scanning, setScanning] = useState(false);

  async function readPlate(file: File | undefined) {
    if (!file) return;
    const detector = (window as Window & { TextDetector?: PlateDetector }).TextDetector;
    if (!detector) {
      setMessage("Plate recognition isn’t supported on this device. Enter the registration manually.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setMessage("Choose an image under 12 MB or enter the registration manually.");
      return;
    }
    setScanning(true);
    setMessage("");
    let image: ImageBitmap | undefined;
    try {
      image = await createImageBitmap(file, { resizeWidth: 1600, resizeQuality: "high" });
      const detected = (await new detector().detect(image)).map(item => item.rawValue.toUpperCase()).join(" ");
      const match = detected.match(/(?:^|[^A-Z0-9])([A-Z]{2}\s*\d{2})[\s-]*([A-Z]{3})(?![A-Z0-9])/);
      if (!match) {
        setMessage("No clear registration found. Try another photo or enter it manually.");
        return;
      }
      setRegistration(match[1].replaceAll(/\s/g, "") + " " + match[2]);
      setSource("ocr");
      setMessage("Check the suggested registration before saving.");
    } catch {
      setMessage("The image couldn’t be read. Try another photo or enter the registration manually.");
    } finally {
      image?.close();
      setScanning(false);
    }
  }

  return <div className="stack">
    <Field label="Vehicle registration">
      <input name="vehicle_plate" autoComplete="off" required maxLength={16} value={registration} placeholder={expected ?? undefined}
        onChange={event => { setRegistration(event.target.value.toUpperCase()); setSource("manual"); }} />
    </Field>
    <input type="hidden" name="registration_source" value={source} />
    <Field label="Read registration from photo" hint="Uses on-device recognition where supported. Manual entry is always available.">
      <input type="file" accept="image/*" capture="environment" disabled={scanning}
        onChange={event => void readPlate(event.currentTarget.files?.[0])} />
    </Field>
    {message && <p className="subtle" role="status">{message}</p>}
  </div>;
}

export function LoadChoices({ loads, legend }: { loads: GateLoad[]; legend: string }) {
  return <fieldset className="stack"><legend>{legend}</legend>
    <div className="form-grid">
      {loads.map(load => <label key={load.id} className="actions"><input name="load_ids" type="checkbox" value={load.id} />
        {load.order_reference} · {load.reference} · {load.material}</label>)}
    </div>
  </fieldset>;
}

export function GateArrivalForm({ projectId, load, assets, expected }: { projectId: string; load?: GateLoad; assets: EquipmentAsset[]; expected: GateLoad[] }) {
  const [purpose, setPurpose] = useState<GatePurpose>(load ? scheduledPurpose(load.activity_type) : "material-delivery");
  const [direction, setDirection] = useState(purpose.endsWith("collection") ? "outbound" : "inbound");
  const additional = load ? expected.filter(row => row.id !== load.id && scheduledPurpose(row.activity_type) === purpose) : [];
  return <form className="stack" action={saveGateEquipment.bind(null, projectId, "record_gate_arrival")}>
    {load ? <input type="hidden" name="load_id" value={load.id} /> : <div className="form-grid">
      <Field label="Operational purpose">
        <select name="purpose" value={purpose} onChange={event => {
          const selected = event.currentTarget.value as GatePurpose;
          setPurpose(selected);
          setDirection(selected.endsWith("collection") ? "outbound" : "inbound");
        }}>
          {Object.entries(purposeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>
      <Field label="Movement direction">
        <select name="direction" value={direction} onChange={event => setDirection(event.currentTarget.value)}>
          <option value="inbound">Inbound</option><option value="outbound">Outbound</option>
        </select>
      </Field>
    </div>}
    {additional.length > 0 && <LoadChoices loads={additional} legend="Other approved loads on this vehicle (optional)" />}
    <div className="detail-grid">
      <RegistrationField expected={load?.vehicle_registration} />
      <div className="stack">
        <Field label="Entry gate"><input name="gate" required maxLength={150} defaultValue={load?.gate ?? ""} /></Field>
      </div>
    </div>
    <div className="form-grid">
      <Field label="Actual supplier or carrier"><input name="loaded_supplier" maxLength={150} /></Field>
      <Field label="Actual driver name"><input name="driver_name" maxLength={150} /></Field>
      <Field label="Vehicle type or description"><input name="vehicle_description" maxLength={150} /></Field>
      <Field label="Evidence or ticket reference"><input name="evidence_reference" maxLength={250} /></Field>
      <Field label="Observed quantity"><input type="number" min="0" max="9999999.999" step="0.001" name="observed_quantity" /></Field>
      <Field label="Observed unit"><input name="observed_unit" maxLength={30} defaultValue={load?.unit ?? ""} /></Field>
    </div>
    <EquipmentChoices assets={assets} purpose={purpose} plannedLoads={load ? [load.id] : []} />
    {!load && <Notice title="Routing review required" tone="warning">Hold the vehicle at the gate until the Site Manager approves its destination and instructions.</Notice>}
    <Field label="Arrival notes"><textarea name="notes" rows={3} maxLength={2000} /></Field>
    <div className="actions">
      <Button type="submit">{load ? "Record arrival" : "Record unexpected arrival"}</Button>
      <a className="button button-secondary" href={gatePath(projectId, "gate")}>Cancel</a>
    </div>
  </form>;
}
