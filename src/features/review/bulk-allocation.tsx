"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, Field, Metrics, Notice } from "@/components/ui";
import { ReviewConfirmedWork } from "./ask-work-draft";
import {
  allocationDates, allocationGroups, allocationLocations, formatAllocationQuantity,
  getAllocationDraft, getAllocationReviewReminders, getAllocationRoutes, getAllocationTotals, getDraftDistribution, importAllocationProposal,
  parseAllocationQuantity, publishAllocations, saveAllocationDate, saveAllocationDrafts, saveDraftDistribution, useAllocationReview,
  type AllocationDistribution, type AllocationDraft, type AllocationGroup, type AllocationReviewState,
} from "./bulk-allocation-data";
import styles from "./bulk-allocation.module.css";

type Workspace = "site" | "gate";
type Mode = "all" | "split";

function RecordTable({ name, columns, rows }: {
  name: string; columns: { title: string; className?: string }[]; rows: { id: string; anchor?: string; cells: ReactNode[] }[];
}) {
  return <div className={"table-scroll " + styles.records} role="region" aria-label={name} tabIndex={0}>
    <table>
      <caption className="sr-only">{name}</caption>
      <thead><tr>{columns.map(column => <th key={column.title} scope="col" className={column.className}>{column.title}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr id={row.anchor} key={row.id}>{row.cells.map((cell, index) =>
        <td key={columns[index].title} className={columns[index].className}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function DateField({ date, setDate }: { date: string; setDate: (date: string) => void }) {
  return <Field label="Expected date">
    <select value={date} onChange={event => setDate(event.target.value)}>
      {allocationDates.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </Field>;
}

function LocationSelect({ value, onChange, taken = [] }: { value: string; onChange: (id: string) => void; taken?: string[] }) {
  return <select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Select destination</option>
    {allocationLocations.map(option =>
      <option key={option.id} value={option.id} disabled={taken.includes(option.id) && option.id !== value}>{option.name}</option>)}
  </select>;
}

function DraftGroup({ group, draft, onChange, open }: {
  group: AllocationGroup; draft: AllocationDraft[]; onChange: (draft: AllocationDraft[]) => void; open: boolean;
}) {
  const draftTotal = draft.reduce((sum, entry) => sum + (parseAllocationQuantity(entry.quantity) ?? 0), 0);
  const unassigned = Math.round(group.quantity * 1_000) - draftTotal;
  const taken = draft.map(entry => entry.locationId);
  const available = allocationLocations.find(location => !taken.includes(location.id));
  const pretty = (quantity: number) => formatAllocationQuantity(quantity / 1_000, group.unit);
  const replace = (index: number, row: AllocationDraft) => onChange(draft.map((current, position) => position === index ? row : current));
  function move(index: number, offset: number) {
    const next = [...draft];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }

  return <details className={styles.details} open={open}>
    <summary>{group.reference} · {group.material} · {formatAllocationQuantity(group.quantity, group.unit)}</summary>
    <div className={styles.detailsBody + " stack"}>
      <p className={styles.hint} aria-live="polite">
        {pretty(draftTotal)} drafted · {unassigned < 0 ? pretty(-unassigned) + " over expected" : pretty(unassigned) + " unallocated"}
      </p>
      {draft.map((row, index) => <fieldset key={index} className={styles.route}>
        <legend>Destination {index + 1}</legend>
        <div className={styles.routeFields}>
          <Field label="Destination"><LocationSelect value={row.locationId} taken={taken} onChange={locationId => replace(index, { ...row, locationId })} /></Field>
          <Field label={"Quantity (" + group.unit + ")"}>
            <input inputMode={group.unit === "loads" ? "numeric" : "decimal"} maxLength={11} value={row.quantity}
              onChange={event => replace(index, { ...row, quantity: event.target.value })} />
          </Field>
          <Field label="Entry gate">
            <input maxLength={80} value={row.gate} onChange={event => replace(index, { ...row, gate: event.target.value })} />
          </Field>
        </div>
        <Field label="Instructions for Traffic Marshal">
          <textarea rows={2} maxLength={400} value={row.instructions}
            onChange={event => replace(index, { ...row, instructions: event.target.value })} />
        </Field>
        <div className={styles.routeActions}>
          <Button variant="ghost" disabled={index === 0} onClick={() => move(index, -1)} aria-label={"Move destination " + (index + 1) + " earlier"}>Move up</Button>
          <Button variant="ghost" disabled={index === draft.length - 1} onClick={() => move(index, 1)} aria-label={"Move destination " + (index + 1) + " later"}>Move down</Button>
          <Button variant="ghost" onClick={() => onChange(draft.filter((_, position) => position !== index))}
            aria-label={"Remove destination " + (index + 1)}>Remove</Button>
        </div>
      </fieldset>)}
      <div className={styles.actions}>
        {available && <Button variant="secondary" onClick={() => onChange([
          ...draft, { locationId: available.id, quantity: "", gate: "Gate 1", instructions: "" },
        ])}>Add destination</Button>}
        {group.id === "aggregate-a" && !draft.length && <Button variant="secondary" onClick={() => onChange([
          { locationId: "north-stock", quantity: "10", gate: "Gate 1", instructions: "Direct the vehicle to the north stockpile." },
          { locationId: "plot-45", quantity: "15", gate: "Gate 1", instructions: "Direct the vehicle to Plot 45 in Zone B." },
        ])}>Use 10 and 15 example split</Button>}
      </div>
    </div>
  </details>;
}

const historyTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

function AllocationHistory({ state, groups }: { state: AllocationReviewState; groups: AllocationGroup[] }) {
  const groupIds = new Set(groups.map(group => group.id));
  const versions = state.history.filter(plan => groupIds.has(plan.groupId)).toReversed();
  return <Card title="Published version history">
    {versions.length === 0 ? <EmptyState title="No allocations published for this date" /> : <div className="stack">
      {versions.map(plan => {
        const group = groups.find(item => item.id === plan.groupId)!;
        return <details className={styles.details} key={plan.groupId + "-" + plan.version}>
          <summary>{group.reference} · Version {plan.version} · {state.published[plan.groupId]?.version === plan.version ? "Current" : "Superseded"}</summary>
          <div className={styles.detailsBody}>
            <p className={styles.historyMeta}>{plan.confirmedBy} · {historyTime.format(new Date(plan.confirmedAt))} · {plan.distribution === "flexible" ? "Flexible" : "Sequential"}</p>
            <RecordTable name={group.reference + " version " + plan.version} columns={[
              { title: "Sequence" }, { title: "Destination", className: styles.wide }, { title: "Allocated", className: styles.quantity },
              { title: "Gate" }, { title: "Instructions", className: styles.notes },
            ]} rows={plan.routes.map((route, index) => ({
              id: route.locationId,
              cells: [index + 1, allocationLocations.find(location => location.id === route.locationId)?.name,
                formatAllocationQuantity(route.milliQuantity / 1_000, group.unit), route.gate, route.instructions],
            }))} />
          </div>
        </details>;
      })}
    </div>}
  </Card>;
}

function SiteAllocation({ state, date, setDate }: {
  state: AllocationReviewState; date: string; setDate: (date: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [supplier, setSupplier] = useState("");
  const [mode, setMode] = useState<Mode>("all");
  const [location, setLocation] = useState("");
  const [gate, setGate] = useState("Gate 1");
  const [instructions, setInstructions] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean; published?: boolean }>();
  const groups = allocationGroups.filter(group => group.date === date);
  const suppliers = [...new Set(groups.map(group => group.supplier))];
  const visible = groups.filter(group => !supplier || group.supplier === supplier);
  const chosen = visible.filter(group => selected.includes(group.id));
  const allSelected = visible.length > 0 && visible.length === chosen.length;
  const reminders = getAllocationReviewReminders(state, date);
  const count = (kind: string) => reminders.find(row => row.kind === kind)?.count ?? 0;

  function changeDate(value: string) {
    setDate(value);
    setSupplier("");
    setSelected([]);
    setConfirmed(false);
    setResult(undefined);
  }

  function updateSelection(ids: string[]) {
    setSelected(ids);
    setConfirmed(false);
    setResult(undefined);
  }

  function saveDrafts(drafts: Record<string, AllocationDraft[]>) {
    saveAllocationDrafts(drafts);
    setConfirmed(false);
    setResult(undefined);
  }

  function assignAll() {
    if (!chosen.length || !location) return;
    saveDrafts(Object.fromEntries(chosen.map(group => [group.id, [{
      locationId: location, quantity: String(group.quantity), gate, instructions,
    }]])));
    setMode("split");
    setResult({ message: "Draft allocations saved." });
  }

  function updateDistribution(distribution: AllocationDistribution) {
    saveDraftDistribution(chosen.map(group => group.id), distribution);
    setConfirmed(false);
    setResult(undefined);
  }

  function importProposal() {
    const ids = importAllocationProposal();
    const first = allocationGroups.find(group => group.id === ids[0]);
    if (!first) return;
    changeDate(first.date);
    setSelected(ids);
    setMode("split");
    setResult({ message: "Proposal imported as a draft. Confirm instructions before publishing." });
  }

  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const outcome = publishAllocations(chosen.map(group => group.id), confirmed);
    setResult(outcome.ok ? { message: "Allocations published to Gate.", published: true } : { message: outcome.error, error: true });
    if (outcome.ok) setConfirmed(false);
  }

  return <section className={styles.workspace} aria-label="Site bulk allocation">
    <Metrics items={[
      { label: "Expected groups", value: groups.length },
      { label: "Fully allocated", value: groups.length - count("unallocated") - count("partial") },
      { label: "Partial groups", value: count("partial") },
      { label: "Awaiting allocation", value: count("unallocated") },
    ]} />
    {state.proposal && <Card title="Ask Site proposal" subtitle={state.proposal.title}
      action={<Button onClick={importProposal}>Import draft</Button>}>
      <p className={styles.hint}>{state.proposal.lines.length} suggested destination allocations</p>
    </Card>}
    <Card title="Delivery groups">
      <div className={styles.controls}>
        <DateField date={date} setDate={changeDate} />
        <Field label="Supplier">
          <select value={supplier} onChange={event => { setSupplier(event.target.value); updateSelection([]); }}>
            <option value="">All suppliers</option>
            {suppliers.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
      </div>
      <div className={styles.selection}>
        <label className={styles.check}>
          <input type="checkbox" checked={allSelected} disabled={visible.length === 0}
            ref={element => { if (element) element.indeterminate = chosen.length > 0 && !allSelected; }}
            onChange={event => updateSelection(event.target.checked ? visible.map(group => group.id) : [])} />
          Select all groups
        </label>
        <Badge>{chosen.length} selected</Badge>
      </div>
      {visible.length === 0 ? <EmptyState title="No delivery groups for this filter" /> : <RecordTable name="Delivery groups" columns={[
        { title: "Select" }, { title: "Order" }, { title: "Group", className: styles.wide }, { title: "Supplier", className: styles.wide },
        { title: "Expected", className: styles.quantity }, { title: "Allocated", className: styles.quantity },
        { title: "Unallocated", className: styles.quantity }, { title: "Status" },
      ]} rows={visible.map(group => {
        const totals = getAllocationTotals(state, group);
        return { id: group.id, anchor: group.reference, cells: [
          <input key="select" type="checkbox" aria-label={"Select " + group.reference} checked={selected.includes(group.id)}
            onChange={event => updateSelection(event.target.checked ? [...selected, group.id] : selected.filter(id => id !== group.id))} />,
          group.reference, group.material, group.supplier, formatAllocationQuantity(group.quantity, group.unit),
          formatAllocationQuantity(totals.allocated, group.unit), formatAllocationQuantity(totals.unallocated, group.unit),
          <Badge key="status">{totals.allocated === 0 ? "Unallocated" : totals.unallocated > 0 ? "Partial" : "Allocated"}</Badge>,
        ] };
      })} />}
    </Card>
    {reminders.some(reminder => reminder.kind === "excess" || reminder.kind === "changed") && <Card title="Draft reminders">
      <ul className="stack">
        {reminders.filter(reminder => reminder.kind === "excess" || reminder.kind === "changed").map(reminder =>
          <li key={reminder.kind}>{reminder.label} · {reminder.count}</li>)}
      </ul>
    </Card>}
    {chosen.length > 0 && <Card title="Allocate destinations"><div className="stack">
      <div role="group" aria-label="Allocation method" className={styles.actions}>
        <Button variant="secondary" aria-pressed={mode === "all"} onClick={() => setMode("all")}>Assign all</Button>
        <Button variant="secondary" aria-pressed={mode === "split"} onClick={() => setMode("split")}>Split quantities</Button>
      </div>
      {mode === "all" ? <>
        <div className={styles.routeFields}>
          <Field label="Destination"><LocationSelect value={location} onChange={setLocation} /></Field>
          <Field label="Entry gate"><input maxLength={80} value={gate} onChange={event => setGate(event.target.value)} /></Field>
        </div>
        <Field label="Instructions for Traffic Marshal">
          <textarea rows={2} maxLength={400} value={instructions} onChange={event => setInstructions(event.target.value)} />
        </Field>
        <div className={styles.actions}>
          <Button disabled={!location} onClick={assignAll}>Apply to selected groups</Button>
        </div>
      </> : <form className="stack" onSubmit={publish}>
        <div className="stack">
          <div className={styles.actions} role="group" aria-label="Distribution sequence">
            <Button variant="secondary" aria-pressed={chosen.every(group => getDraftDistribution(state, group.id) === "sequential")}
              onClick={() => updateDistribution("sequential")}>Sequential</Button>
            <Button variant="secondary" aria-pressed={chosen.every(group => getDraftDistribution(state, group.id) === "flexible")}
              onClick={() => updateDistribution("flexible")}>Flexible</Button>
          </div>
          <p className={styles.hint}>Sequential uses one destination at a time. Flexible allows any destination with a remaining allocation.</p>
        </div>
        {chosen.map((group, index) => <DraftGroup key={group.id} group={group} open={index === 0}
          draft={getAllocationDraft(state, group.id)} onChange={draft => saveDrafts({ [group.id]: draft })} />)}
        <div className={styles.confirmation}>
          <label className={styles.check}>
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            Confirm gate and unloading instructions
          </label>
          <div className={styles.actions}><Button type="submit" disabled={!confirmed}>Publish allocations</Button></div>
        </div>
      </form>}
      {result && (result.error ? <Notice tone="negative" title={result.message} />
        : <div className={styles.actions}>
          <p role="status" className={styles.result}>{result.message}</p>
          {result.published && <Link className="button button-secondary"
            href={`/review?role=gate&view=allocations&group=${chosen[0].id}`}>View Gate allocations</Link>}
        </div>)}
    </div></Card>}
    <AllocationHistory state={state} groups={groups} />
  </section>;
}

function GateAllocation({ state, date, setDate }: {
  state: AllocationReviewState; date: string; setDate: (date: string) => void;
}) {
  const groups = allocationGroups.filter(group => group.date === date && !!state.published[group.id]);
  const groupIds = new Set(groups.map(group => group.id));
  const arrivals = state.arrivals.filter(arrival => groupIds.has(arrival.groupId)).toReversed();

  return <section className={styles.workspace} aria-label="Gate published allocations">
    <Card title="Published allocations">
      <div className={styles.controls}><DateField date={date} setDate={setDate} /></div>
      {groups.length === 0 && <EmptyState title="No published allocations for this date" />}
    </Card>
    {groups.map(group => {
      const routes = getAllocationRoutes(state, group.id);
      const totals = getAllocationTotals(state, group);
      const available = routes.filter(route => route.available);
      const [next] = available;
      const plan = state.published[group.id];
      const previous = state.history.find(version => version.groupId === group.id && version.version === plan.version - 1);
      const instructionsChanged = previous && (previous.routes.length !== plan.routes.length || plan.routes.some(
        route => !previous.routes.some(old => old.locationId === route.locationId && old.gate === route.gate && old.instructions === route.instructions)
      ));
      return <Card title={group.material + " · " + group.reference} subtitle={group.supplier} key={group.id}
        action={<Badge>Version {plan.version} · {plan.distribution === "flexible" ? "Flexible" : "Sequential"}</Badge>}>
        <div className="stack">
          {instructionsChanged && <Notice title="Approved instructions updated" />}
          <dl className={styles.summary}>
            {[
              ["Expected", group.quantity], ["Allocated", totals.allocated], ["Arrived", totals.arrived],
              ["Remaining", totals.remaining], ["Unallocated", totals.unallocated],
            ].map(([label, quantity]) => <div key={label}>
              <dt>{label}</dt><dd>{formatAllocationQuantity(Number(quantity), group.unit)}</dd>
            </div>)}
          </dl>
          {available.length > 0 && <div role="group" aria-label={"Record arrival for " + group.reference} className={styles.actions}>
            {available.map(route => <Link key={route.locationId} className={"button " + (route === next ? "button-primary" : "button-secondary")}
              href={`/review?role=gate&view=work&group=${group.id}&location=${route.locationId}#manual-entry`}
              aria-label={`Record arrival for ${group.reference} at ${route.locationName}`}>
              {route === next ? "Record arrival · " : "Alternative · "}{route.locationName}
            </Link>)}
          </div>}
          <RecordTable name={group.reference + " destination sequence"} columns={[
            { title: "Sequence" }, { title: "Destination", className: styles.wide }, { title: "Gate" },
            { title: "Allocated", className: styles.quantity }, { title: "Arrived", className: styles.quantity },
            { title: "Remaining", className: styles.quantity }, { title: "Instructions for Traffic Marshal", className: styles.notes },
            { title: "Status" },
          ]} rows={routes.map(route => ({
            id: route.locationId,
            cells: [route.sequence, route.locationName, route.gate, formatAllocationQuantity(route.quantity, group.unit),
              formatAllocationQuantity(route.arrived, group.unit), formatAllocationQuantity(route.remaining, group.unit),
              route.instructions,
              <Badge key="status">{route.remaining === 0 ? "Complete" : route === next ? "Next available" : route.available ? "Alternative" : "Queued"}</Badge>,
            ],
          }))} />
        </div>
      </Card>;
    })}
    {arrivals.length > 0 && <Card title="Allocation arrivals">
      <RecordTable name="Allocation arrivals" columns={[
        { title: "Arrival" }, { title: "Registration" }, { title: "Order" }, { title: "Destination", className: styles.wide },
        { title: "Quantity", className: styles.quantity }, { title: "Evidence" }, { title: "Version" },
      ]} rows={arrivals.map(arrival => {
        const group = groups.find(item => item.id === arrival.groupId)!;
        return { id: arrival.reference, cells: [
          arrival.reference, arrival.registration, group.reference,
          allocationLocations.find(location => location.id === arrival.locationId)?.name,
          formatAllocationQuantity(arrival.milliQuantity / 1_000, group.unit),
          arrival.evidence === "photo" ? <Badge key="evidence">Photo confirmed</Badge> : <Badge key="evidence">Evidence exception</Badge>,
          arrival.allocationVersion,
        ] };
      })} />
    </Card>}
  </section>;
}

export function BulkAllocationReview({ workspace, initialGroupId }: { workspace: Workspace; initialGroupId?: string }) {
  const state = useAllocationReview();
  const [chosenDate, setChosenDate] = useState<string>();
  const date = chosenDate ?? allocationGroups.find(group => group.id === initialGroupId)?.date ?? state.viewDate ?? allocationDates[0].value;
  function setDate(value: string) {
    setChosenDate(value);
    saveAllocationDate(value);
  }
  return workspace === "site" ? <div className="stack"><SiteAllocation state={state} date={date} setDate={setDate} />
    <ReviewConfirmedWork role="site" /></div>
    : <GateAllocation state={state} date={date} setDate={setDate} />;
}
