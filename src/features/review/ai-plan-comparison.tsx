"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Card, Field } from "@/components/ui";
import { askFeatures, coreFeatures } from "@/features/commercial/plans";
import { reviewHref } from "./review-navigation";

export function AiPlanComparison() {
  const [plan, setPlan] = useState("core");
  return <div className="stack">
    <Field label="Compare plan">
      <select value={plan} onChange={event => setPlan(event.currentTarget.value)}>
        <option value="core">Flowgrithm Core</option>
        <option value="ask">Core + Ask Flowgrithm</option>
      </select>
    </Field>
    <div className="detail-grid">
      <Card title="Flowgrithm Core" action={plan === "core" ? <Badge>Selected</Badge> : undefined}>
        <ul className="list-disc space-y-2 pl-5">{coreFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
      </Card>
      <Card title="Ask Flowgrithm" action={<Badge>{plan === "ask" ? "Selected" : "Optional upgrade"}</Badge>}>
        <ul className="list-disc space-y-2 pl-5">{askFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>
      </Card>
    </div>
    <Card title={plan === "core" ? "Core plan summary" : "Core + Ask plan summary"}>
      <p>Company-paid, per active project. {plan === "core" ? "Includes all manual workflows." : "Includes Core with an optional, separately managed AI allowance."}</p>
      <p className="subtle">Review only. Rates are configured before sale.</p>
      <div className="actions"><Link className="button button-primary" href={reviewHref("company", "ai-usage")}>Manage project AI access</Link></div>
    </Card>
  </div>;
}
