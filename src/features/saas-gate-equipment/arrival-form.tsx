"use client";

import { useState } from "react";
import { Field, Notice } from "@/components/ui";
import { purposeLabels } from "@/lib/calculations";
import { gatePath, isEquipmentPurpose, scheduledPurpose, type EquipmentAsset, type GateLoad, type GatePurpose } from "./model";
import { GatePhotoForm } from "./photo-form";

export function EquipmentChoices({ assets, purpose, plannedLoads = [], onSelect }: {
  assets: EquipmentAsset[]; purpose: string; plannedLoads?: string[]; onSelect?: (id: string, checked: boolean) => void;
}) {
  if (!isEquipmentPurpose(purpose)) return null;
  const collection = purpose === "plant-collection";
  const eligible = assets.filter(asset => collection ? asset.delivered_at && !asset.collection_visit_id : !asset.delivery_visit_id);
  return <fieldset className="stack">
    <legend>Equipment records</legend>
    {eligible.length ? <div className="form-grid">
      {eligible.map(asset => <label key={asset.id} className="actions">
        <input name="asset_ids" type="checkbox" value={asset.id} onChange={event => onSelect?.(asset.id, event.currentTarget.checked)} /> {asset.reference} · {asset.equipment_name}
        {asset.expected_collection_load_id && plannedLoads.includes(asset.expected_collection_load_id) && " (expected)"}
      </label>)}
    </div> : <p className="subtle">No eligible equipment records for this movement.</p>}
  </fieldset>;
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
  const [selectedAssets, setSelectedAssets] = useState<string[]>([]);
  const [direction, setDirection] = useState(purpose.endsWith("collection") ? "outbound" : "inbound");
  const additional = load ? expected.filter(row => row.id !== load.id && scheduledPurpose(row.activity_type) === purpose) : [];
  return <GatePhotoForm projectId={projectId} operation="record_gate_arrival" equipment={isEquipmentPurpose(purpose)}
    assets={assets.filter(asset => selectedAssets.includes(asset.id))}
    submitLabel={load ? "Record arrival" : "Record unexpected arrival"} cancelHref={gatePath(projectId, "gate")}>
    {load ? <input type="hidden" name="load_id" value={load.id} /> : <div className="form-grid">
      <Field label="Operational purpose">
        <select name="purpose" value={purpose} onChange={event => {
          const selected = event.currentTarget.value as GatePurpose;
          if (selected !== purpose) setSelectedAssets([]);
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
      <Field label="Vehicle registration">
        <input name="vehicle_plate" autoComplete="off" autoCapitalize="characters" required maxLength={16}
          placeholder={load?.vehicle_registration ?? undefined} />
      </Field>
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
    <EquipmentChoices key={purpose} assets={assets} purpose={purpose} plannedLoads={load ? [load.id] : []}
      onSelect={(id, checked) => setSelectedAssets(current => checked ? [...current, id] : current.filter(assetId => assetId !== id))} />
    {!load && <Notice title="Routing review required" tone="warning">Hold the vehicle at the gate until the Site Manager approves its destination and instructions.</Notice>}
    <Field label="Arrival notes"><textarea name="notes" rows={3} maxLength={2000} /></Field>
  </GatePhotoForm>;
}
