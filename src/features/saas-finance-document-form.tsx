"use client";

import { useActionState, useRef, useState } from "react";
import { Button, Field, Notice } from "@/components/ui";
import { orderActivityLabels, type OrderActivityType } from "@/lib/saas/order-activity";
import type { PaymentFormState } from "./saas-finance-actions";
import type { InvoiceSourceAsset, InvoiceSourceReceipt, InvoiceSourceRepair } from "./saas-finance-data";

function emptyLine(id: number) {
  return { id, receipt: "", quantity: "", rate: "", asset: "", repair: "" };
}

const price = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export function DocumentForm({ action, receipts, assets, repairs }: {
  action: (state: PaymentFormState, data: FormData) => Promise<PaymentFormState>;
  receipts: InvoiceSourceReceipt[]; assets: InvoiceSourceAsset[]; repairs: InvoiceSourceRepair[];
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [reference, setReference] = useState("");
  const [date, setDate] = useState("");
  const [lines, setLines] = useState([emptyLine(0)]);
  const nextId = useRef(1);
  const sources = new Map(receipts.map(receipt => [receipt.id, receipt]));
  const supplier = lines.map(line => sources.get(line.receipt)?.supplier_id).find(Boolean);
  const chosen = new Set(lines.map(line => line.receipt));
  const eligible = (current: string) => receipts.filter(receipt => receipt.id === current
    || ((!supplier || supplier === receipt.supplier_id) && !chosen.has(receipt.id)));
  const update = (id: number, changes: Partial<ReturnType<typeof emptyLine>>) =>
    setLines(current => current.map(line => line.id === id ? { ...line, ...changes } : line));

  return <form action={submit} className="stack">
    {state.error && <Notice tone="negative" title={state.error} />}
    <div className="form-grid">
      <Field label="Supplier invoice reference"><input name="reference" maxLength={70} value={reference}
        onChange={event => setReference(event.currentTarget.value)} required /></Field>
      <Field label="Invoice date"><input name="date" type="date" value={date}
        onChange={event => setDate(event.currentTarget.value)} required /></Field>
    </div>
    {lines.map((line, index) => {
      const source = sources.get(line.receipt);
      const repairOptions = source?.activity_type === "repair" ? repairs.filter(repair => repair.asset_id === line.asset) : [];
      return <fieldset key={line.id} className="stack">
        <legend>Invoice line {index + 1}</legend>
        <div className="form-grid">
          <Field label="Approved receipt"><select name="receipt" value={line.receipt}
            onChange={event => update(line.id, { receipt: event.currentTarget.value, asset: "", repair: "" })} required>
            <option value="">Select receipt</option>
            {eligible(line.receipt).map(receipt => <option value={receipt.id} key={receipt.id}>
              {receipt.material ?? orderActivityLabels[receipt.activity_type as OrderActivityType] ?? "Ordered item"} · {receipt.supplier} · {receipt.receiptLabel ?? "Approved receipt"} · {receipt.order_reference}
            </option>)}
          </select></Field>
          <Field label="Invoiced quantity"><input name="quantity" type="number" min="0.001" max="9999999.999" step="0.001"
            value={line.quantity} onChange={event => update(line.id, { quantity: event.currentTarget.value })} required /></Field>
          <Field label="Invoiced unit price (£)"><input name="unit_price" inputMode="decimal" maxLength={10} value={line.rate}
            onChange={event => update(line.id, { rate: event.currentTarget.value })} required /></Field>
          <Field label="Equipment asset (optional)"><select name="asset" value={line.asset}
            onChange={event => update(line.id, { asset: event.currentTarget.value, repair: "" })}>
            <option value="">Select asset</option>
            {assets.map(asset => <option key={asset.id} value={asset.id}>{[asset.equipment_name, asset.fleet_number || asset.serial_number || asset.reference].filter(Boolean).join(" · ")}</option>)}
          </select></Field>
          {repairOptions.length ? <Field label="Repair event (optional)"><select name="repair" value={line.repair}
            onChange={event => update(line.id, { repair: event.currentTarget.value })}>
            <option value="">Select repair event</option>
            {repairOptions.map(repair => <option key={repair.id} value={repair.id}>{repair.description.slice(0, 120)}</option>)}
          </select></Field> : <input name="repair" type="hidden" value="" />}
        </div>
        {source && <p className="subtle">Approved {Number(source.quantity).toLocaleString("en-GB", { maximumFractionDigits: 3 })}
          {" "}{source.unit} · Ordered rate {price.format(Number(source.unit_rate_pence) / 100)}</p>}
        {lines.length > 1 && <div className="actions"><Button variant="secondary"
          onClick={() => setLines(current => current.filter(candidate => candidate.id !== line.id))}>Remove line {index + 1}</Button></div>}
      </fieldset>;
    })}
    <div className="actions">
      <Button variant="secondary" disabled={pending || lines.length >= 50 || eligible("").length === 0}
        onClick={() => {
          const row = emptyLine(nextId.current++);
          setLines(current => [...current, row]);
        }}>Add invoice line</Button>
      <Button type="submit" disabled={pending}>{pending ? "Recording invoice…" : "Record supplier invoice"}</Button>
    </div>
  </form>;
}
