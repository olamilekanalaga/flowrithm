"use client";

import { useActionState, useState } from "react";
import { createInvitation, type InvitationResult } from "../../actions";

const initial: InvitationResult = {};

export function InvitationForm({ projectId, roles }: { projectId: string; roles: ReadonlyArray<readonly [string, string]> }) {
  const [result, action, pending] = useActionState(createInvitation.bind(null, projectId), initial);
  const [copied, setCopied] = useState<string | null>(null);
  const copiedCurrent = Boolean(result.url && copied === result.url);

  async function copyInvitation() {
    if (!result.url || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(result.url);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="stack">
      <form className="stack" action={action}>
        <div className="form-grid">
          <label className="field">Employee email (optional)<input type="email" name="email" maxLength={254} /></label>
          <div className="field">
            <label htmlFor="invitation-assigned-role">Assigned role</label>
            <select id="invitation-assigned-role" name="role" defaultValue="" required>
              <option value="" disabled>Choose a role</option>
              {roles.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </div>
          <label className="field">Valid for (days)<input name="days" type="number" min={1} max={30} defaultValue={7} required /></label>
        </div>
        <div className="actions"><button className="button button-primary" disabled={pending}>{pending ? "Creating invitation…" : "Create invitation"}</button></div>
      </form>
      {result.error && <p className="notice notice-negative" role="alert">{result.error}</p>}
      {result.url && (
        <div className="stack">
          <p className="notice notice-positive" role="status">Single-use invitation created. Copy the link before leaving this page.</p>
          <label className="field">Invitation link<input value={result.url} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
          <div className="actions"><button type="button" className="button button-secondary" onClick={copyInvitation}>{copiedCurrent ? "Copied" : "Copy invitation link"}</button></div>
        </div>
      )}
    </div>
  );
}
