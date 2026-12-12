"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Button, Field } from "@/components/ui";
import type { Portion, Schedule } from "./model";

type Draft = {
  id: number; load_id: string; quantity: string; gate: string; location: string; instructions: string; site_contact: string;
  mode: Portion["mode"]; priority: string;
};
const blankRoute = { gate: "", location: "", instructions: "", site_contact: "", mode: "flexible" as const, priority: "" };

export function PublishButton({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending || disabled}>{pending ? "Saving…" : children}</Button>;
}

export function AllocationEditor({ action, schedules, portions, version }: {
  action: (form: FormData) => Promise<void>; schedules: Schedule[]; portions: Portion[]; version: number;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [replacements, setReplacements] = useState<string[]>([]);
  const [route, setRoute] = useState<Omit<Draft, "id" | "load_id" | "quantity">>(blankRoute);
  const [draft, setDraft] = useState<Draft[]>([]);
  const [counter, setCounter] = useState(1);
  const [reviewed, setReviewed] = useState(false);
  const groups = Map.groupBy(schedules, row => row.context_key);
  const allSchedules = new Map(schedules.map(row => [row.id, row]));

  function available(load: Schedule) {
    const released = portions.filter(portion => portion.load_id === load.id && replacements.includes(portion.id))
      .reduce((sum, portion) => sum + portion.remaining, 0);
    const reserved = draft.filter(portion => portion.load_id === load.id).reduce((sum, portion) => sum + Number(portion.quantity), 0);
    return Math.round((load.available + released - reserved) * 1_000) / 1_000;
  }

  function stageRoute() {
    const chosen = schedules.filter(load => selected.includes(load.id) && available(load) > 0);
    const next = chosen.map((load, index) => ({
      id: counter + index, load_id: load.id, quantity: String(available(load)), ...route,
    }));
    setDraft([...draft, ...next]);
    setCounter(counter + next.length);
    setSelected([]);
    setReviewed(false);
  }

  const rows = draft.map(row => ({
    load_id: row.load_id, quantity: row.quantity, gate: row.gate, location: row.location, instructions: row.instructions,
    site_contact: row.site_contact, mode: row.mode, priority: row.mode === "sequential" ? row.priority || null : null,
  }));

  return <form action={action} className="stack" onChange={() => setReviewed(false)}>
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="portions" value={JSON.stringify(rows)} />
    {!!portions.length && <details>
      <summary>Revise current routes</summary>
      <div className="stack pt-3">
        {portions.map(portion => <label key={portion.id} className="checkbox-row">
          <input type="checkbox" name="replace" value={portion.id} checked={replacements.includes(portion.id)} onChange={event => {
            const checked = event.currentTarget.checked;
            setReplacements(prior => checked ? [...prior, portion.id] : prior.filter(id => id !== portion.id));
          }} /> {portion.reference} · {portion.location} · {portion.remaining} {portion.unit} unconsumed
        </label>)}
      </div>
    </details>}
    {[...groups].map(([key, grouped]) => {
      const first = grouped[0];
      return <fieldset className="stack" key={key}>
        <legend>{first.scheduled_date} · {first.material} · {first.unit}</legend>
        <p>{first.activity_type.replaceAll("_", " ")}{first.specification && <> · {first.specification}</>}</p>
        {grouped.map(load => <label className="checkbox-row" key={load.id}>
          <input type="checkbox" checked={selected.includes(load.id) && available(load) > 0} disabled={available(load) <= 0}
            onChange={event => {
              const checked = event.currentTarget.checked;
              setSelected(prior => checked ? [...new Set([...prior, load.id])] : prior.filter(id => id !== load.id));
            }} /> {load.reference} · {load.order_reference} · {load.supplier_name} · {Math.max(0, available(load))} {load.unit} unallocated
        </label>)}
      </fieldset>;
    })}
    <div className="form-grid">
      <Field label="Entry gate"><input value={route.gate} maxLength={150} onChange={e => setRoute({ ...route, gate: e.target.value })} /></Field>
      <Field label="Unloading location"><input value={route.location} maxLength={250} onChange={e => setRoute({ ...route, location: e.target.value })} /></Field>
      <Field label="Instructions for Traffic Marshal"><textarea value={route.instructions} maxLength={2000} onChange={e => setRoute({ ...route, instructions: e.target.value })} /></Field>
      <Field label="Site contact"><input value={route.site_contact} maxLength={150} onChange={e => setRoute({ ...route, site_contact: e.target.value })} /></Field>
      <Field label="Allocation mode"><select value={route.mode} onChange={e => setRoute({
        ...route, mode: e.target.value === "sequential" ? "sequential" : "flexible",
      })}><option value="flexible">Confirmed alternatives</option><option value="sequential">Approved sequence</option></select></Field>
      {route.mode === "sequential" && <Field label="Sequence position"><input type="number" min="1" step="1" value={route.priority}
        onChange={e => setRoute({ ...route, priority: e.target.value })} /></Field>}
    </div>
    <div className="actions"><Button variant="secondary" onClick={stageRoute} disabled={!selected.length
      || !route.gate.trim() || !route.location.trim() || !route.instructions.trim() || (route.mode === "sequential" && !/^[1-9]\d*$/.test(route.priority))}>Add selected quantities to draft</Button></div>
    {!!draft.length && <div className="stack">
      <h3>Review draft portions</h3>
      {draft.map(row => {
        const load = allSchedules.get(row.load_id);
        return <div className="stack" key={row.id}>
          <strong>{load?.reference} · {row.gate} · {row.location}</strong>
          <span>{row.instructions}{row.site_contact && <> · {row.site_contact}</>}</span>
          <span>{row.mode === "sequential" ? "Sequence " + row.priority : "Confirmed alternatives"}</span>
          <Field label={`Portion quantity (${load?.unit || "unit"})`}><input type="number" step=".001" min=".001" required
            value={row.quantity} onChange={e => {
              const quantity = e.currentTarget.value;
              setDraft(prior => prior.map(item => item.id === row.id ? { ...item, quantity } : item));
            }} /></Field>
          <div className="actions"><Button variant="secondary" onClick={() => {
            setDraft(draft.filter(item => item.id !== row.id));
            setReviewed(false);
          }}>Remove draft portion</Button></div>
        </div>;
      })}
    </div>}
    <label className="checkbox-row"><input type="checkbox" checked={reviewed} name="confirmed" value="yes" required
      onChange={event => { event.stopPropagation(); setReviewed(event.currentTarget.checked); }} /> I confirm these routes and quantities</label>
    <div className="actions"><PublishButton disabled={!reviewed || (!draft.length && !replacements.length)}>Publish allocation</PublishButton></div>
  </form>;
}
