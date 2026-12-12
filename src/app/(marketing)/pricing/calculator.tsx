"use client";

import { useId, useState } from "react";
import marketing from "../marketing.module.css";
import styles from "../website-forms.module.css";
import { formatRate, type ProjectRate } from "./rates";

const illustrativeRates = [10, 25, 50, 100].map(amount => ({
  id: "illustrative-" + amount,
  amount_minor: amount * 100,
  currency: "GBP",
  title: "Illustrative " + formatRate({ amount_minor: amount * 100, currency: "GBP" }),
}));

export function PricingCalculator({ publishedRate }: { publishedRate: ProjectRate | null }) {
  const [projects, setProjects] = useState("1");
  const [rateId, setRateId] = useState(publishedRate ? "published" : "illustrative-10");
  const id = useId();
  const rates = publishedRate
    ? [{ ...publishedRate, id: "published", title: "Published " + formatRate(publishedRate) }, ...illustrativeRates]
    : illustrativeRates;
  const selected = rates.find(rate => rate.id === rateId) ?? rates[0];
  const count = Number(projects);
  const calculated = count * selected.amount_minor;
  const estimate = Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(calculated)
    ? formatRate({ amount_minor: calculated, currency: selected.currency })
    : null;
  const annual = estimate && Number.isSafeInteger(calculated * 12)
    ? formatRate({ amount_minor: calculated * 12, currency: selected.currency })
    : null;

  return <div className={marketing.card}>
    <h2>Monthly cost calculator</h2>
    <p className={marketing.lede}>Estimate the monthly cost for your active project workspaces.</p>
    <div className={styles.calculatorRow}>
      <div className={marketing.formField}>
        <label htmlFor={id + "-projects"}>Active projects</label>
        <input id={id + "-projects"} type="number" min={1} step={1} inputMode="numeric"
          value={projects} onChange={event => setProjects(event.target.value)} />
      </div>
      <div className={marketing.formField}>
        <label htmlFor={id + "-rate"}>Monthly rate per project</label>
        <select id={id + "-rate"} value={rateId} onChange={event => setRateId(event.target.value)}>
          {rates.map(rate => <option key={rate.id} value={rate.id}>{rate.title}</option>)}
        </select>
      </div>
    </div>
    <div className={styles.calculatorTotal} aria-live="polite">
      <span>Estimated monthly total</span>
      <strong>{estimate ?? "—"}</strong>
      <span>Annual equivalent {annual ?? "—"}</span>
      <p className={styles.formPrivacy}>{estimate
        ? selected.id === "published" ? "Based on the published rate and your project count." : "Illustrative rate for planning purposes only."
        : "Enter a whole number of active projects."}</p>
    </div>
  </div>;
}
