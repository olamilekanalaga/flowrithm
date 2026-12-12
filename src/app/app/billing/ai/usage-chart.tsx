"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 });
const axisTick = { fontSize: 11, fill: "var(--muted)" };
const axisLine = { stroke: "var(--line)" };
const tooltipSurface = {
  backgroundColor: "var(--paper)", borderColor: "var(--brand-border)", color: "var(--ink)",
};

export function UsageChart({ title, rows }: { title: string; rows: { label: string; charge: string }[] }) {
  const data = rows.flatMap(row => {
    const amount = Number(row.charge) / 1_000_000;
    return Number.isFinite(amount) && amount >= 0 ? [{ label: row.label, amount }] : [];
  });
  if (!data.length) return null;
  return <Card title={title}>
    <div role="img" aria-label={title + " in GBP. Exact amounts are listed in the usage tables."}>
      <ResponsiveContainer height={190} width="100%" initialDimension={{ width: 320, height: 190 }}>
        <BarChart data={data} margin={{ top: 8, right: 5, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="label" tickLine={false} tick={axisTick} axisLine={axisLine} minTickGap={18} />
          <YAxis tickLine={false} width={46} tickFormatter={value => pounds.format(value)} tick={axisTick} axisLine={axisLine} />
          <Tooltip formatter={value => [pounds.format(Number(value)), "Charge"]} cursor={{ fill: "var(--brand-tint)" }}
            contentStyle={tooltipSurface} itemStyle={{ color: "var(--ink)" }} />
          <Bar dataKey="amount" fill="var(--brand-accent)" maxBarSize={30} radius={3} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </Card>;
}
