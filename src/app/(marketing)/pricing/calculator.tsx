"use client";

import { useId, useState } from "react";
import marketing from "../marketing.module.css";
import styles from "../website-forms.module.css";
import { formatRate, type ProjectRate } from "./rates";

export function PricingCalculator({ coreRate, aiPackage }: { coreRate: ProjectRate; aiPackage: ProjectRate }) {
  const [sites, setSites] = useState("1");
  const [includeAsk, setIncludeAsk] = useState(true);
  const id = useId();
  const count = Number(sites);
  const monthly = count * coreRate.amount_minor;
  const first = monthly + (includeAsk ? aiPackage.amount_minor : 0);
  const validMonthly = Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(monthly);
  const validTotal = validMonthly && Number.isSafeInteger(first) && (!includeAsk || coreRate.currency === aiPackage.currency);

  return <div className={marketing.card}>
    <h2>Initial cost calculator</h2>
    <div className={styles.calculatorRow}>
      <div className={marketing.formField}>
        <label htmlFor={id + "-sites"}>Active sites</label>
        <input id={id + "-sites"} type="number" min={1} step={1} inputMode="numeric"
          value={sites} onChange={event => setSites(event.target.value)} />
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={includeAsk} onChange={event => setIncludeAsk(event.target.checked)} />
        Include one Ask AI package
      </label>
    </div>
    <div className={styles.calculatorTotal} aria-live="polite">
      <span>Initial total</span>
      <strong>{validTotal ? formatRate({ ...coreRate, amount_minor: first }) : "—"}</strong>
      <span>Monthly Core {validMonthly ? formatRate({ ...coreRate, amount_minor: monthly }) : "—"}</span>
      {includeAsk && <span>One-time Ask AI package {formatRate(aiPackage)}</span>}
    </div>
  </div>;
}
