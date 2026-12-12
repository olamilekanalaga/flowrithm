"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, Field } from "@/components/ui";
import { askFeatures, coreFeatures } from "@/features/commercial/plans";
import { reviewHref } from "./review-navigation";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";

export function AiPlanComparison() {
  const [plan, setPlan] = useState("core");
  return <div className="stack">
    <Field label="Compare plan">
      <select value={plan} onChange={event => setPlan(event.currentTarget.value)}>
        <option value="core">Flowgrithm Core</option>
        <option value="ask">Core + Ask Flowgrithm</option>
      </select>
    </Field>
    <Card title="Features by plan">
      <ReviewMatrix label="Plan comparison" columns={["Feature", "Flowgrithm Core", "Core + Ask Flowgrithm"]} rows={[
        ...coreFeatures.map(feature => [feature, "Included", "Included"]),
        ...askFeatures.map(feature => [feature, "—", "Optional allowance"]),
      ]} />
    </Card>
    <Card title={plan === "core" ? "Core plan summary" : "Core + Ask plan summary"}>
      <ReviewFactTable label="Selected plan" rows={[
        { label: "Billing", value: "Company-paid, per active project" },
        { label: "Included", value: plan === "core" ? "Manual workflows" : "Core workflows and separately managed AI allowance" },
        { label: "Pricing", value: "Review only · Rates configured before sale" },
      ]} />
      <div className="actions"><Link className="button button-primary" href={reviewHref("company", "ai-usage")}>Manage project AI access</Link></div>
    </Card>
  </div>;
}
