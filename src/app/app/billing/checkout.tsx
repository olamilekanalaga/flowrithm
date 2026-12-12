"use client";

import { useRef, useState } from "react";
import { Field } from "@/components/ui";

function useTestCheckout() {
  const attempt = useRef<{ selection: string; requestId: string } | null>(null);
  const starting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open(path: string, params: Record<string, unknown>) {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setError("");
    const selection = JSON.stringify(params);
    if (attempt.current?.selection !== selection) attempt.current = { selection, requestId: crypto.randomUUID() };
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...params, requestId: attempt.current.requestId }),
      });
      const result: { url?: unknown } = await response.json();
      if (!response.ok || typeof result.url !== "string") throw new Error("Checkout unavailable");
      const href = new URL(result.url);
      if (href.origin !== "https://checkout.stripe.com" || href.username || href.password) throw new Error("Unexpected checkout destination");
      window.location.assign(href.href);
    } catch {
      setError("Stripe test checkout could not be opened. Try again.");
      setBusy(false);
      starting.current = false;
    }
  }

  return { open, busy, error };
}

export function TestCheckout({ kind, companyId, projectId, enabled, children }: {
  kind: "core" | "ai_package"; companyId: string; projectId?: string; enabled: boolean; children: string;
}) {
  const checkout = useTestCheckout();
  return <span className="stack">
    <button type="button" className="button button-secondary" disabled={!enabled || checkout.busy}
      onClick={() => void checkout.open("/api/billing/stripe/checkout", { kind, companyId, projectId })}>
      {checkout.busy ? "Opening test checkout…" : children}
    </button>
    {checkout.error && <span role="alert">{checkout.error}</span>}
  </span>;
}

const spendingPresets = [25, 50, 100, 250];

function capInPence(input: string) {
  const parts = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(input);
  if (!parts) return null;
  const pence = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  return pence >= 100 && pence <= 100_000 ? pence : null;
}

export function TestPaygSetup({ companyId, enabled }: { companyId: string; enabled: boolean }) {
  const checkout = useTestCheckout();
  const [preset, setPreset] = useState("25");
  const [custom, setCustom] = useState("");
  const [consent, setConsent] = useState(false);
  const limitMinor = capInPence(preset === "custom" ? custom : preset);

  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    if (enabled && consent && limitMinor !== null) void checkout.open("/api/billing/stripe/payg", {
      companyId, consent: true, limitMinor, periodDays: 30,
    });
  }}>
    <Field label="30-day spending cap">
      <select value={preset} onChange={event => { setPreset(event.target.value); setConsent(false); }}>
        {spendingPresets.map(amount => <option key={amount} value={amount}>£{amount}</option>)}
        <option value="custom">Custom amount</option>
      </select>
    </Field>
    {preset === "custom" && <Field label="Custom spending cap (£)">
      <input value={custom} type="number" min="1" max="1000" step="0.01" required
        onChange={event => { setCustom(event.target.value); setConsent(false); }} />
    </Field>}
    <label className="flex items-start gap-2">
      <input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} />
      <span>I approve this spending cap for a 30-day period starting after payment-method verification.</span>
    </label>
    <div className="actions">
      <button type="submit" className="button button-secondary" disabled={!enabled || !consent || limitMinor === null || checkout.busy}>
        {checkout.busy ? "Opening Stripe…" : "Verify payment method in test mode"}
      </button>
    </div>
    {!enabled && <p className="subtle">Stripe test setup is currently unavailable.</p>}
    {checkout.error && <p role="alert">{checkout.error}</p>}
  </form>;
}
