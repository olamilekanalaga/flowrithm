"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "@/components/ui";

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 });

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
          <CartesianGrid vertical={false} stroke="#e4e4e4" />
          <XAxis dataKey="label" tickLine={false} tick={{ fontSize: 11 }} minTickGap={18} />
          <YAxis tickLine={false} width={46} tickFormatter={value => pounds.format(value)} tick={{ fontSize: 11 }} />
          <Tooltip formatter={value => [pounds.format(Number(value)), "Charge"]} />
          <Bar dataKey="amount" fill="#333333" maxBarSize={30} radius={3} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </Card>;
}
