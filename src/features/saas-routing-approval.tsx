"use client";

import { useState } from "react";
import { Button, Field, Notice } from "@/components/ui";

export type RoutingDraft = {
  gate: string;
  unloading_location: string;
  marshal_instructions: string;
  site_contact: string;
};

export type PriorRouting = RoutingDraft & { id: string; label: string };

type RoutingFormProps = {
  action: (form: FormData) => void | Promise<void>;
  loadId: string;
  initial: RoutingDraft;
  version: number;
  suggestions: PriorRouting[];
  published: boolean;
};

export function RoutingApprovalForm({ action, loadId, initial, version, suggestions, published }: RoutingFormProps) {
  const [draft, setDraft] = useState(initial);
  const [reviewedVersion, setReviewedVersion] = useState(version);
  const [confirmed, setConfirmed] = useState(false);
  const [used, setUsed] = useState<string | null>(null);
  const routingChanged = version !== reviewedVersion;

  function edit(field: keyof RoutingDraft, value: string) {
    setConfirmed(false);
    setDraft(previous => ({ ...previous, [field]: value }));
  }

  function applySuggestion(suggestion: PriorRouting) {
    setDraft({
      gate: suggestion.gate,
      unloading_location: suggestion.unloading_location,
      marshal_instructions: suggestion.marshal_instructions,
      site_contact: suggestion.site_contact,
    });
    setConfirmed(false);
    setUsed(suggestion.label);
  }

  return <div className="stack">
    {routingChanged && <Notice title="A newer routing version was published" tone="warning">
      <p>Your draft is unchanged. Review the current version before publishing.</p>
      <Button variant="secondary" onClick={() => {
        setDraft(initial);
        setReviewedVersion(version);
        setConfirmed(false);
        setUsed(null);
      }}>Load latest routing</Button>
    </Notice>}
    {suggestions.length > 0 && <div className="stack">
      <h3>Previously approved routing</h3>
      {suggestions.map(suggestion => <div className="stack" key={suggestion.id}>
        <strong>{suggestion.unloading_location}</strong>
        <p>{suggestion.marshal_instructions}</p>
        <p className="subtle">{suggestion.label}</p>
        <div className="actions"><Button variant="secondary" onClick={() => applySuggestion(suggestion)}
          aria-label={"Use draft from " + suggestion.label}>Use draft</Button></div>
      </div>)}
      {used && <p role="status" className="subtle">Draft from {used} copied for review.</p>}
    </div>}
    <form action={action} className="stack">
      <input type="hidden" name="load_id" value={loadId} />
      <input type="hidden" name="expected_routing_version" value={reviewedVersion} />
      <div className="form-grid">
        <Field label="Entry gate"><input name="gate" value={draft.gate} required maxLength={150}
          onChange={event => edit("gate", event.currentTarget.value)} /></Field>
        <Field label="Unloading or work location"><input name="unloading_location" value={draft.unloading_location} required maxLength={250}
          onChange={event => edit("unloading_location", event.currentTarget.value)}
          onKeyDown={event => {
            const preferred = suggestions[0];
            if (event.key === " " && !event.nativeEvent.isComposing && !event.currentTarget.value.trim() && preferred) {
              event.preventDefault();
              applySuggestion(preferred);
            }
          }} /></Field>
        <Field label="Instructions for Traffic Marshal"><textarea name="marshal_instructions" value={draft.marshal_instructions} required maxLength={2000} rows={4}
          onChange={event => edit("marshal_instructions", event.currentTarget.value)} /></Field>
        <Field label="Site contact"><input name="site_contact" value={draft.site_contact} maxLength={150}
          onChange={event => edit("site_contact", event.currentTarget.value)} /></Field>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="confirmed" value="true" required checked={confirmed}
          onChange={event => setConfirmed(event.currentTarget.checked)} />
        <span>I confirm this location and these instructions apply to this scheduled activity.</span>
      </label>
      <div className="actions"><Button type="submit" disabled={!confirmed || routingChanged}>{published ? "Publish revised instructions" : "Approve and publish routing"}</Button></div>
    </form>
  </div>;
}
