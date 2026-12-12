"use client";

import { useState } from "react";
import {
  allocationGroups, allocationLocations, formatAllocationQuantity, getAllocationTotals, parseAllocationQuantity,
  stageAllocationProposal, useAllocationReview,
} from "./bulk-allocation-data";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import styles from "./ask-review.module.css";

type Line = { id: number; groupId: string; locationId: string; quantity: string };
const draftDay = "2026-12-14";

export function AskAllocationProposal({ prompt, onStage }: { prompt: string; onStage: () => void }) {
  const state = useAllocationReview();
  const value = prompt.toLowerCase();
  const requestedDate = /tomorrow|15 dec|2026-12-15/.test(value) ? "2026-12-15" : draftDay;
  const reference = value.match(/\bpo-\d+\b/)?.[0]?.toUpperCase();
  const groups = allocationGroups.filter(group => group.date === requestedDate);
  const named = groups.find(group => reference ? group.reference === reference
    : /6f5|aggregate/.test(value) ? group.material.toLowerCase().includes("6f5")
      : /type\s*1|type one/.test(value) ? group.material === "MOT Type 1"
        : /sand/.test(value) ? /sand/i.test(group.material) : /dumper/.test(value) ? /dumper/i.test(group.material) : false);
  const remaining = named ? getAllocationTotals(state, named).unallocated : 0;
  const preset = named?.id === "aggregate-a" && remaining === 25
    ? [{ id: 1, groupId: named.id, locationId: "north-stock", quantity: "10" },
      { id: 2, groupId: named.id, locationId: "plot-45", quantity: "15" }]
    : [{ id: 1, groupId: named?.id ?? "", locationId: "", quantity: "" }];
  const [lines, setLines] = useState<Line[]>(preset);
  const [error, setError] = useState("");
  const [staged, setStaged] = useState(false);

  function change(id: number, detail: Partial<Line>) {
    setLines(current => current.map(row => row.id === id ? { ...row, ...detail } : row));
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const proposed: { groupId: string; locationId: string; quantity: number }[] = [];
    const destinationKeys = new Set<string>();
    const byGroup = new Map<string, number>();
    for (const line of lines) {
      const quantity = parseAllocationQuantity(line.quantity);
      if (!quantity || !groups.some(group => group.id === line.groupId)
        || !allocationLocations.some(location => location.id === line.locationId)) {
        setError("Choose an activity, destination and a positive quantity for every line.");
        return;
      }
      const key = line.groupId + "/" + line.locationId;
      if (destinationKeys.has(key)) {
        setError("Use each destination once for the same activity.");
        return;
      }
      destinationKeys.add(key);
      proposed.push({ groupId: line.groupId, locationId: line.locationId, quantity: quantity / 1000 });
      byGroup.set(line.groupId, (byGroup.get(line.groupId) ?? 0) + quantity);
    }
    for (const group of groups) {
      if ((byGroup.get(group.id) ?? 0) > Math.round(getAllocationTotals(state, group).unallocated * 1000)) {
        setError(group.reference + " exceeds the quantity remaining to allocate.");
        return;
      }
    }
    stageAllocationProposal({ title: "Ask Flowgrithm · Allocation proposal", lines: proposed });
    setStaged(true);
    onStage();
  }

  if (staged) return <p className={styles.status} role="status">Proposal staged for Site Management.</p>;
  return <form className={styles.draft} onSubmit={submit}>
    <h3>Review allocation proposal</h3>
    <ReviewFactTable label="Allocation scope" rows={[{ label: "Scheduled date", value: requestedDate }]} />
    {error && <p className={styles.error} role="alert">{error}</p>}
    <ReviewMatrix label="Proposed allocations" columns={["Activity", "Destination", "Proposed quantity", "Unallocated", "Action"]}
      rows={lines.map(line => {
        const group = groups.find(candidate => candidate.id === line.groupId);
        return [
          <select aria-label="Activity" value={line.groupId} key="activity" onChange={event => change(line.id, { groupId: event.target.value })} required>
            <option value="">Select activity</option>
            {groups.map(row => <option value={row.id} key={row.id}>{row.reference} · {row.material}</option>)}
          </select>,
          <select aria-label="Destination" value={line.locationId} key="destination" onChange={event => change(line.id, { locationId: event.target.value })} required>
            <option value="">Select destination</option>
            {allocationLocations.map(location => <option value={location.id} key={location.id}>{location.name}</option>)}
          </select>,
          <input aria-label={"Proposed quantity" + (group ? " (" + group.unit + ")" : "")} inputMode="decimal" value={line.quantity} key="quantity"
            onChange={event => change(line.id, { quantity: event.target.value })} required />,
          group ? formatAllocationQuantity(getAllocationTotals(state, group).unallocated, group.unit) : "—",
          lines.length > 1 ? <button className={styles.secondary} type="button" key="remove"
            onClick={() => setLines(current => current.filter(row => row.id !== line.id))}>Remove line</button> : "—",
        ];
      })} />
    <div className={styles.buttons}>
      <button className={styles.secondary} type="button" disabled={lines.length >= 12}
        onClick={() => setLines(current => [...current, { id: Math.max(...current.map(line => line.id)) + 1, groupId: named?.id ?? "", locationId: "", quantity: "" }])}>
        Add line
      </button>
      <button className={styles.primary} type="submit">Confirm proposal</button>
    </div>
  </form>;
}
