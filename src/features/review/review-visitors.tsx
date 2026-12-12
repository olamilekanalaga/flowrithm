"use client";

import { useRef, useState, type FormEvent } from "react";
import { Badge, Button, Card, DataTable, Field, Notice, type Column } from "@/components/ui";
import {
  getReviewVisitorDetails, recordReviewVisitorArrival, recordReviewVisitorDeparture,
  useReviewVisitorSummaries, type ReviewVisitorSummary,
} from "./review-visitor-data";
import styles from "./ask-review.module.css";
import { ReviewFactTable } from "./review-tables";

export type VisitorDraft = { mode: "visitor-arrival" | "visitor-departure"; reference?: string };
const stamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const value = (data: FormData, key: string) => String(data.get(key) ?? "");

function VisitorForm({
  draft, actor, initialName, onSaved, onCancel,
}: {
  draft: VisitorDraft; actor: string; initialName?: string;
  onSaved: (visit: ReviewVisitorSummary) => void; onCancel?: () => void;
}) {
  const visits = useReviewVisitorSummaries();
  const [selected, setSelected] = useState(draft.reference ?? "");
  const [error, setError] = useState("");
  const submitted = useRef(false);
  const requestId = useRef<string | null>(null);
  const departing = draft.mode === "visitor-departure";
  const open = visits.filter(visit => !visit.departedAt);
  const selectedVisit = open.find(visit => visit.id === selected);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitted.current) return;
    submitted.current = true;
    setError("");
    const data = new FormData(event.currentTarget);
    requestId.current ??= crypto.randomUUID();
    const result = departing ? recordReviewVisitorDeparture(selected, actor) : recordReviewVisitorArrival({
      fullName: value(data, "visitorName"), organisation: value(data, "organisation"), purpose: value(data, "purpose"),
      personVisiting: value(data, "personVisiting"), vehicleRegistration: value(data, "visitorVehicle"),
    }, actor, requestId.current);
    if (!result.ok) {
      setError(result.error);
      submitted.current = false;
      return;
    }
    onSaved(result.visit);
  }

  return <form className="stack" onSubmit={submit}>
    {error && <Notice tone="negative" title="Visitor record could not be saved">{error}</Notice>}
    {departing ? <>
      <Field label="Open visitor registration">
        <select required value={selected} onChange={event => setSelected(event.currentTarget.value)}>
          <option value="">Choose visitor reference</option>
          {open.map(visit => <option key={visit.id} value={visit.id}>{visit.id} · {stamp.format(new Date(visit.registeredAt))}</option>)}
        </select>
      </Field>
      {selectedVisit && <ReviewFactTable label="Visitor departure details" rows={[
        { label: "Visitor reference", value: selectedVisit.id },
        { label: "Registered", value: stamp.format(new Date(selectedVisit.registeredAt)) },
        { label: "Recorded by", value: selectedVisit.recordedBy },
      ]} />}
    </> : <div className="form-grid">
      <Field label="Full name"><input name="visitorName" defaultValue={initialName} maxLength={120} required autoComplete="off" /></Field>
      <Field label="Visit purpose"><input name="purpose" maxLength={160} required autoComplete="off" /></Field>
      <Field label="Organisation (optional)"><input name="organisation" maxLength={120} autoComplete="off" /></Field>
      <Field label="Person visiting (optional)"><input name="personVisiting" maxLength={120} autoComplete="off" /></Field>
      <Field label="Visitor vehicle registration (optional)"><input name="visitorVehicle" maxLength={16} autoComplete="off" /></Field>
    </div>}
    <div className="actions">
      <Button type="submit" disabled={departing && !selectedVisit}>
        {departing ? "Confirm visitor departure" : "Confirm visitor arrival"}
      </Button>
      {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}
    </div>
  </form>;
}

export function AskVisitorDraft({ draft, actor, initialName, onSaved, onCancel }: {
  draft: VisitorDraft; actor: string; initialName?: string; onSaved: (message: string) => void; onCancel: () => void;
}) {
  const departing = draft.mode === "visitor-departure";
  return <section className={styles.draft}>
    <h3>{departing ? "Review visitor departure" : "Review visitor registration"}</h3>
    {!departing && <p className={styles.meta}>Use fictional visitor details. The conversation shows the visitor reference only.</p>}
    <VisitorForm draft={draft} actor={actor} initialName={initialName} onCancel={onCancel}
      onSaved={visit => onSaved((departing ? "Visitor departure recorded for " : "Visitor arrival recorded for ") + visit.id + ".")} />
  </section>;
}

export function ManualVisitorReview({ actor }: { actor: string }) {
  const visits = useReviewVisitorSummaries();
  const [draft, setDraft] = useState<VisitorDraft>();
  const [detailId, showDetails] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const selected = visits.find(visit => visit.id === detailId);
  const visitor = selected ? getReviewVisitorDetails(selected.id) : undefined;
  const columns: Column<ReviewVisitorSummary>[] = [
    { key: "id", label: "Reference", minWidth: 135, wrap: "nowrap", sortValue: visit => visit.id,
      render: visit => <Button variant="ghost" onClick={() => showDetails(visit.id)}>{visit.id}</Button> },
    { key: "name", label: "Visitor", minWidth: 155, wrap: "words",
      sortValue: visit => getReviewVisitorDetails(visit.id)?.fullName ?? "",
      render: visit => getReviewVisitorDetails(visit.id)?.fullName ?? "—" },
    { key: "registeredAt", label: "Registered", minWidth: 176, wrap: "nowrap", sortValue: visit => visit.registeredAt,
      render: visit => stamp.format(new Date(visit.registeredAt)) },
    { key: "departedAt", label: "Departed", minWidth: 176, wrap: "nowrap", sortValue: visit => visit.departedAt ?? "",
      render: visit => visit.departedAt ? stamp.format(new Date(visit.departedAt)) : "—" },
    { key: "status", label: "Status", minWidth: 108, wrap: "nowrap", sortValue: visit => visit.departedAt ? "Departed" : "On site",
      render: visit => <Badge tone={visit.departedAt ? "neutral" : "positive"}>{visit.departedAt ? "Departed" : "On site"}</Badge> },
    { key: "action", label: "Action", minWidth: 132, wrap: "nowrap",
      render: visit => visit.departedAt ? <Button variant="ghost" onClick={() => showDetails(visit.id)}>View record</Button>
        : <Button variant="secondary" onClick={() => setDraft({ mode: "visitor-departure", reference: visit.id })}>Check out</Button> },
  ];
  return <div className="stack" id="visitor-report-sources">
    <Card title="Visitor register" action={<Button variant="secondary" onClick={() => setDraft({ mode: "visitor-arrival" })}>Register visitor</Button>}>
      {feedback && <p role="status">{feedback}</p>}
      <DataTable label="Visitor register" rows={[...visits]} columns={columns} rowKey={visit => visit.id}
        placeholder="Search visitor records" empty="No visitors match your search" />
    </Card>
    {draft && <Card title={draft.mode === "visitor-arrival" ? "Register a visitor" : "Confirm visitor check-out"}>
      <VisitorForm key={draft.mode + draft.reference} draft={draft} actor={actor} onCancel={() => setDraft(undefined)}
        onSaved={visit => {
          setDraft(undefined);
          setFeedback(visit.id + (visit.departedAt ? " checked out." : " registered."));
        }} />
    </Card>}
    {selected && <Card title={selected.id} action={<Button variant="ghost" onClick={() => showDetails(undefined)}>Close record</Button>}>
      <ReviewFactTable label="Visitor record details" rows={[
        { label: "Reference", value: selected.id },
        { label: "Visitor name", value: visitor?.fullName },
        { label: "Organisation", value: visitor?.organisation || undefined },
        { label: "Visit purpose", value: visitor?.purpose },
        { label: "Person visiting", value: visitor?.personVisiting || undefined },
        { label: "Visitor vehicle registration", value: visitor?.vehicleRegistration || undefined },
        { label: "Registered", value: stamp.format(new Date(selected.registeredAt)) },
        { label: "Registered by", value: selected.recordedBy },
        { label: "Departed", value: selected.departedAt ? stamp.format(new Date(selected.departedAt)) : undefined },
        { label: "Departure recorded by", value: selected.departedBy },
      ]} />
    </Card>}
  </div>;
}
