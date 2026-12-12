"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, Notice } from "@/components/ui";
import { ReviewConfirmedWork } from "./ask-work-draft";
import { ReviewFactTable } from "./review-tables";
import {
  allocationDates, allocationGroups, allocationLocations, formatAllocationQuantity,
  getAllocationDraft, getAllocationReviewReminders, getAllocationRoutes, getAllocationTotals, getDraftDistribution, importAllocationProposal,
  parseAllocationQuantity, publishAllocations, saveAllocationDate, saveAllocationDrafts, saveDraftDistribution, useAllocationReview,
  type AllocationDistribution, type AllocationDraft, type AllocationGroup, type AllocationReviewState,
} from "./bulk-allocation-data";
import styles from "./bulk-allocation.module.css";

type Workspace = "site" | "gate";
type Mode = "all" | "split";
const allocationStatusTones = { Unallocated: "warning", Partial: "warning", Allocated: "positive" } as const;
const destinationStatusTones = { Complete: "positive", "Next available": "positive", Alternative: "neutral", Queued: "neutral" } as const;
const groupTitle = (group: AllocationGroup) => `${group.material} · ${group.supplier}`;

function RecordTable({ name, columns, rows, rowHeading = 0 }: {
  name: string; columns: { title: string; className?: string }[]; rows: { id: string; anchor?: string; cells: ReactNode[] }[]; rowHeading?: number;
}) {
  return <div className={"table-scroll " + styles.records} role="region" aria-label={name} tabIndex={0}>
    <table>
      <caption className="sr-only">{name}</caption>
      <thead><tr>{columns.map(column => <th key={column.title} scope="col" className={column.className}>{column.title}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr id={row.anchor} key={row.id}>{row.cells.map((cell, index) => index === rowHeading
        ? <th scope="row" key={columns[index].title} className={columns[index].className}>{cell}</th>
        : <td key={columns[index].title} className={columns[index].className}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function DateField({ date, setDate }: { date: string; setDate: (date: string) => void }) {
  return <select aria-label="Expected date" value={date} onChange={event => setDate(event.target.value)}>
    {allocationDates.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>;
}

function LocationSelect({ value, onChange, taken = [] }: { value: string; onChange: (id: string) => void; taken?: string[] }) {
  return <select aria-label="Destination" value={value} onChange={event => onChange(event.target.value)}>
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
    <summary>{groupTitle(group)} · {formatAllocationQuantity(group.quantity, group.unit)}</summary>
    <div className={styles.detailsBody + " stack"}>
      <div aria-live="polite"><ReviewFactTable label={group.material + " draft summary"} rows={[
        { label: "Drafted quantity", value: pretty(draftTotal) },
        { label: unassigned < 0 ? "Quantity over expected" : "Unallocated quantity", value: pretty(Math.abs(unassigned)) },
        { label: "Order reference", value: group.reference },
      ]} /></div>
      {draft.map((row, index) => <fieldset key={index} className={styles.route}>
        <legend>Destination {index + 1}</legend>
        <ReviewFactTable label={group.material + " destination " + (index + 1)} rows={[
          { label: "Destination", value: <LocationSelect value={row.locationId} taken={taken} onChange={locationId => replace(index, { ...row, locationId })} /> },
          { label: "Quantity (" + group.unit + ")", value: <input aria-label={"Quantity (" + group.unit + ")"}
            inputMode={group.unit === "loads" ? "numeric" : "decimal"} maxLength={11} value={row.quantity}
            onChange={event => replace(index, { ...row, quantity: event.target.value })} /> },
          { label: "Entry gate", value: <input aria-label="Entry gate" maxLength={80} value={row.gate}
            onChange={event => replace(index, { ...row, gate: event.target.value })} /> },
          { label: "Instructions for Traffic Marshal", value: <textarea aria-label="Instructions for Traffic Marshal" rows={2} maxLength={400}
            value={row.instructions} onChange={event => replace(index, { ...row, instructions: event.target.value })} /> },
          { label: "Actions", value: <div className={styles.actions}>
            <Button variant="ghost" disabled={index === 0} onClick={() => move(index, -1)} aria-label={"Move destination " + (index + 1) + " earlier"}>Move up</Button>
            <Button variant="ghost" disabled={index === draft.length - 1} onClick={() => move(index, 1)} aria-label={"Move destination " + (index + 1) + " later"}>Move down</Button>
            <Button variant="ghost" onClick={() => onChange(draft.filter((_, position) => position !== index))}
              aria-label={"Remove destination " + (index + 1)}>Remove</Button>
          </div> },
        ]} />
      </fieldset>)}
      <ReviewFactTable label={group.material + " destination actions"} rows={[
        ...(available ? [{ label: "Destination", value: <Button variant="secondary" onClick={() => onChange([
          ...draft, { locationId: available.id, quantity: "", gate: "Gate 1", instructions: "" },
        ])}>Add destination</Button> }] : []),
        ...(group.id === "aggregate-a" && !draft.length ? [{ label: "Example split", value: <Button variant="secondary" onClick={() => onChange([
          { locationId: "north-stock", quantity: "10", gate: "Gate 1", instructions: "Direct the vehicle to the north stockpile." },
          { locationId: "plot-45", quantity: "15", gate: "Gate 1", instructions: "Direct the vehicle to Plot 45 in Zone B." },
        ])}>Use 10 and 15 example split</Button> }] : []),
      ]} />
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
          <summary>{groupTitle(group)} · Version {plan.version} · {state.published[plan.groupId]?.version === plan.version ? "Current" : "Superseded"}</summary>
          <div className={styles.detailsBody}>
            <ReviewFactTable label={group.material + " version " + plan.version + " summary"} rows={[
              { label: "Confirmed by", value: plan.confirmedBy },
              { label: "Published", value: historyTime.format(new Date(plan.confirmedAt)) },
              { label: "Distribution", value: plan.distribution === "flexible" ? "Flexible" : "Sequential" },
              { label: "Order reference", value: group.reference },
            ]} />
            <RecordTable name={group.material + " version " + plan.version} columns={[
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
    <ReviewFactTable label="Site allocation summary" rows={[
      { label: "Expected groups", value: groups.length },
      { label: "Fully allocated", value: groups.length - count("unallocated") - count("partial") },
      { label: "Partial groups", value: count("partial") },
      { label: "Awaiting allocation", value: count("unallocated") },
    ]} />
    {state.proposal && <Card title="Ask Site proposal">
      <ReviewFactTable label="Proposed allocations" rows={[
        { label: "Proposal", value: state.proposal.title },
        { label: "Suggested destination allocations", value: state.proposal.lines.length },
        { label: "Action", value: <Button onClick={importProposal}>Import draft</Button> },
      ]} />
    </Card>}
    <Card title="Delivery groups">
      <ReviewFactTable label="Delivery group controls" rows={[
        { label: "Expected date", value: <DateField date={date} setDate={changeDate} /> },
        { label: "Supplier", value: <select aria-label="Supplier" value={supplier} onChange={event => { setSupplier(event.target.value); updateSelection([]); }}>
            <option value="">All suppliers</option>
            {suppliers.map(value => <option key={value} value={value}>{value}</option>)}
          </select> },
        { label: "Selection", value: <div className={styles.actions}><label className={styles.check}>
          <input type="checkbox" checked={allSelected} disabled={visible.length === 0}
            ref={element => { if (element) element.indeterminate = chosen.length > 0 && !allSelected; }}
            onChange={event => updateSelection(event.target.checked ? visible.map(group => group.id) : [])} />
          Select all groups
        </label>
        <Badge>{chosen.length} selected</Badge></div> },
      ]} />
      {visible.length === 0 ? <EmptyState title="No delivery groups for this filter" /> : <RecordTable name="Delivery groups" rowHeading={1} columns={[
        { title: "Select" }, { title: "Ordered item", className: styles.wide }, { title: "Supplier", className: styles.wide },
        { title: "Expected", className: styles.quantity }, { title: "Allocated", className: styles.quantity },
        { title: "Unallocated", className: styles.quantity }, { title: "Status" }, { title: "Order reference", className: styles.reference },
      ]} rows={visible.map(group => {
        const totals = getAllocationTotals(state, group);
        const status = totals.allocated === 0 ? "Unallocated" : totals.unallocated > 0 ? "Partial" : "Allocated";
        return { id: group.id, anchor: group.reference, cells: [
          <input key="select" type="checkbox" aria-label={`Select ${group.material} from ${group.supplier} (${group.reference})`} checked={selected.includes(group.id)}
            onChange={event => updateSelection(event.target.checked ? [...selected, group.id] : selected.filter(id => id !== group.id))} />,
          group.material, group.supplier, formatAllocationQuantity(group.quantity, group.unit),
          formatAllocationQuantity(totals.allocated, group.unit), formatAllocationQuantity(totals.unallocated, group.unit),
          <Badge key="status" tone={allocationStatusTones[status]}>{status}</Badge>,
          group.reference,
        ] };
      })} />}
    </Card>
    {reminders.some(reminder => reminder.kind === "excess" || reminder.kind === "changed") &&
      <ReviewFactTable label="Draft reminders" rows={reminders.filter(reminder => reminder.kind === "excess" || reminder.kind === "changed")
        .map(reminder => ({ label: reminder.label, value: reminder.count }))} />}
    {chosen.length > 0 && <Card title="Allocate destinations"><div className="stack">
      <ReviewFactTable label="Allocation controls" rows={[
        { label: "Allocation method", value: <div role="group" aria-label="Allocation method" className={styles.actions}>
          <Button variant="secondary" aria-pressed={mode === "all"} onClick={() => setMode("all")}>Assign all</Button>
          <Button variant="secondary" aria-pressed={mode === "split"} onClick={() => setMode("split")}>Split quantities</Button>
        </div> },
      ]} />
      {mode === "all" ? <ReviewFactTable label="Shared destination" rows={[
        { label: "Destination", value: <LocationSelect value={location} onChange={setLocation} /> },
        { label: "Entry gate", value: <input aria-label="Entry gate" maxLength={80} value={gate} onChange={event => setGate(event.target.value)} /> },
        { label: "Instructions for Traffic Marshal", value: <textarea aria-label="Instructions for Traffic Marshal" rows={2}
          maxLength={400} value={instructions} onChange={event => setInstructions(event.target.value)} /> },
        { label: "Action", value: <Button disabled={!location} onClick={assignAll}>Apply to selected groups</Button> },
      ]} /> : <form className="stack" onSubmit={publish}>
        <ReviewFactTable label="Distribution controls" rows={[
          { label: "Distribution sequence", value: <div className={styles.actions} role="group" aria-label="Distribution sequence">
            <Button variant="secondary" aria-pressed={chosen.every(group => getDraftDistribution(state, group.id) === "sequential")}
              onClick={() => updateDistribution("sequential")}>Sequential</Button>
            <Button variant="secondary" aria-pressed={chosen.every(group => getDraftDistribution(state, group.id) === "flexible")}
              onClick={() => updateDistribution("flexible")}>Flexible</Button>
          </div> },
          { label: "Sequential", value: "One destination at a time" },
          { label: "Flexible", value: "Any destination with a remaining allocation" },
        ]} />
        {chosen.map((group, index) => <DraftGroup key={group.id} group={group} open={index === 0}
          draft={getAllocationDraft(state, group.id)} onChange={draft => saveDrafts({ [group.id]: draft })} />)}
        <ReviewFactTable label="Publication controls" rows={[
          { label: "Confirmation", value: <label className={styles.check}>
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            Confirm gate and unloading instructions
          </label> },
          { label: "Action", value: <Button type="submit" disabled={!confirmed}>Publish allocations</Button> },
        ]} />
      </form>}
      {result && (result.error ? <Notice tone="negative" title={result.message} />
        : <ReviewFactTable label="Allocation result" rows={[
          { label: "Status", value: <span role="status">{result.message}</span> },
          ...(result.published ? [{ label: "Gate workspace", value: <Link href={`/review?role=gate&view=allocations&group=${chosen[0].id}`}>View Gate allocations</Link> }] : []),
        ]} />)}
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
      <ReviewFactTable label="Published allocation filters" rows={[
        { label: "Expected date", value: <DateField date={date} setDate={setDate} /> },
      ]} />
      {groups.length === 0 && <EmptyState title="No published allocations for this date" />}
    </Card>
    {groups.map(group => {
      const routes = getAllocationRoutes(state, group.id);
      const totals = getAllocationTotals(state, group);
      const next = routes.find(route => route.available);
      const plan = state.published[group.id];
      const previous = state.history.find(version => version.groupId === group.id && version.version === plan.version - 1);
      const instructionsChanged = previous && (previous.routes.length !== plan.routes.length || plan.routes.some(
        route => !previous.routes.some(old => old.locationId === route.locationId && old.gate === route.gate && old.instructions === route.instructions)
      ));
      return <div id={group.reference} key={group.id}><Card title={group.material} subtitle={group.supplier}>
        <div className="stack">
          {instructionsChanged && <Notice title="Approved instructions updated" />}
          <ReviewFactTable label={group.material + " allocation summary"} rows={[
            { label: "Published version", value: "Version " + plan.version + " · " + (plan.distribution === "flexible" ? "Flexible" : "Sequential") },
            { label: "Expected", value: formatAllocationQuantity(group.quantity, group.unit) },
            { label: "Allocated", value: formatAllocationQuantity(totals.allocated, group.unit) },
            { label: "Arrived", value: formatAllocationQuantity(totals.arrived, group.unit) },
            { label: "Remaining", value: formatAllocationQuantity(totals.remaining, group.unit) },
            { label: "Unallocated", value: formatAllocationQuantity(totals.unallocated, group.unit) },
            { label: "Order reference", value: group.reference },
          ]} />
          <RecordTable name={group.material + " destination sequence"} rowHeading={1} columns={[
            { title: "Sequence" }, { title: "Destination", className: styles.wide }, { title: "Arrival action" }, { title: "Gate" },
            { title: "Allocated", className: styles.quantity }, { title: "Arrived", className: styles.quantity },
            { title: "Remaining", className: styles.quantity }, { title: "Instructions for Traffic Marshal", className: styles.notes },
            { title: "Status" },
          ]} rows={routes.map(route => {
            const status = route.remaining === 0 ? "Complete" : route === next ? "Next available" : route.available ? "Alternative" : "Queued";
            return { id: route.locationId, cells: [
              route.sequence, route.locationName, route.available ? <Link key="arrival" className={"button " + (route === next ? "button-primary" : "button-secondary")}
                href={`/review?role=gate&view=work&group=${group.id}&location=${route.locationId}#manual-entry`}
                aria-label={`Record arrival for ${group.material} at ${route.locationName}`}>Record arrival</Link> : "—",
              route.gate, formatAllocationQuantity(route.quantity, group.unit), formatAllocationQuantity(route.arrived, group.unit),
              formatAllocationQuantity(route.remaining, group.unit), route.instructions,
              <Badge key="status" tone={destinationStatusTones[status]}>{status}</Badge>,
            ] };
          })} />
        </div>
      </Card></div>;
    })}
    {arrivals.length > 0 && <Card title="Allocation arrivals">
      <RecordTable name="Allocation arrivals" columns={[
        { title: "Ordered item", className: styles.wide }, { title: "Supplier", className: styles.wide }, { title: "Registration" },
        { title: "Destination", className: styles.wide }, { title: "Quantity", className: styles.quantity },
        { title: "Evidence" }, { title: "Version" }, { title: "Arrival reference", className: styles.reference },
        { title: "Order reference", className: styles.reference },
      ]} rows={arrivals.map(arrival => {
        const group = groups.find(item => item.id === arrival.groupId)!;
        return { id: arrival.reference, cells: [
          group.material, group.supplier, arrival.registration,
          allocationLocations.find(location => location.id === arrival.locationId)?.name,
          formatAllocationQuantity(arrival.milliQuantity / 1_000, group.unit),
          arrival.evidence === "photo" ? <Badge key="evidence" tone="positive">Photo confirmed</Badge>
            : <Badge key="evidence" tone="warning">Evidence exception</Badge>,
          arrival.allocationVersion, arrival.reference, group.reference,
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
