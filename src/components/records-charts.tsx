"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, EmptyState } from "./ui";

type Point = { label: string; value: number };
type RecordsChartProps = {
  title: string;
  data: Point[];
  formatValue?: (value: number) => string;
  empty?: string;
};

const formatNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format;
const shades = ["#272727", "#656565", "#969696", "#b9b9b9", "#d6d6d6"];

function shortLabel(label: string) {
  return label.length > 16 ? label.slice(0, 15) + "…" : label;
}

export function RecordsBarChart({ title, subtitle, data, formatValue = formatNumber, empty = "No records to chart" }: RecordsChartProps & { subtitle?: string }) {
  const points = data.filter(({ value }) => Number.isFinite(value));
  return <Card title={title} subtitle={subtitle}>
    {points.some(({ value }) => value !== 0) ? <figure className="records-chart">
      <ResponsiveContainer width="100%" height={Math.max(156, 34 * points.length + 34)}>
        <BarChart data={points} layout="vertical" margin={{ top: 6, right: 12, left: 0, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke="#e1e1e1" strokeDasharray="3 4" />
          <XAxis type="number" tickFormatter={formatValue} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#606060" }} />
          <YAxis type="category" dataKey="label" width={105} tickFormatter={shortLabel} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#606060" }} />
          <Tooltip formatter={(value) => [formatValue(Number(value)), title]} cursor={{ fill: "#f2f2f2" }} />
          <Bar dataKey="value" fill={shades[0]} maxBarSize={18} radius={3} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {points.map(({ label, value }) => <div key={label}>{label} {formatValue(value)}</div>)}
      </figcaption>
    </figure> : <EmptyState title={empty} />}
  </Card>;
}

export function RecordsDonutChart({ title, data, formatValue = formatNumber, empty = "No records to chart" }: RecordsChartProps) {
  const points = data.filter(({ value }) => Number.isFinite(value) && value > 0)
    .map((point, index) => ({ ...point, color: shades[index % shades.length] }));
  return <Card title={title}>
    {points.length ? <figure className="records-chart records-donut">
      <ResponsiveContainer width="100%" height={144}>
        <PieChart>
          <Pie data={points} dataKey="value" nameKey="label" innerRadius="55%" outerRadius="85%" stroke="#fff" isAnimationActive={false}>
            {points.map(({ label, color }) => <Cell key={label} fill={color} />)}
          </Pie>
          <Tooltip formatter={(value) => formatValue(Number(value))} />
        </PieChart>
      </ResponsiveContainer>
      <figcaption><dl className="records-chart-legend">
        {points.map(({ label, value, color }) => <div className="records-chart-entry" key={label}>
          <dt><span className="records-chart-swatch" style={{ backgroundColor: color }} aria-hidden="true" />{label}</dt>
          <dd>{formatValue(value)}</dd>
        </div>)}
      </dl></figcaption>
    </figure> : <EmptyState title={empty} />}
  </Card>;
}
