"use client";

import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, Rectangle,
  ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type BarShapeProps,
} from "recharts";
import { Card, EmptyState } from "./ui";

type Point = { label: string; value: number };
type RecordsChartProps = {
  title: string;
  data: Point[];
  formatValue?: (value: number) => string;
  format?: "number" | "gbp" | "percent";
  empty?: string;
};
type RecordsBarChartProps = RecordsChartProps & { subtitle?: string; allowPie?: boolean };
type ChartView = "bar" | "comparison" | "pie";
type ViewData = { points: Point[]; formatValue: (value: number) => string };

const formatNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format;
const formats = {
  number: formatNumber,
  gbp: new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format,
  percent: (value: number) => formatNumber(value) + "%",
};
const barColour = "var(--brand-accent)";
const formatCompact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format;
const pieColours = ["var(--brand-accent)", "var(--brand-primary)", "#357f89", "#76659a", "#5a7897"];
const tooltipSurface = {
  backgroundColor: "var(--paper)", borderColor: "var(--brand-border)", color: "var(--ink)",
};

function shorten(label: string, limit: number) {
  return label.length > limit ? `${label.slice(0, limit - 1).trimEnd()}…` : label;
}

function ChartValues({ title, points, formatValue }: ViewData & { title: string }) {
  return <table className="w-full text-left text-xs">
    <caption className="sr-only">{title} data</caption>
    <thead>
      <tr className="border-b border-[var(--line)] text-[color:var(--muted)]">
        <th scope="col" className="py-1.5 font-medium">Category</th>
        <th scope="col" className="py-1.5 text-right font-medium">Value</th>
      </tr>
    </thead>
    <tbody>
      {points.map(({ label, value }, index) => <tr key={`${label}:${index}`} className="border-b border-[var(--line)] last:border-0">
        <th scope="row" className="wrap-break-word py-1.5 pr-3 font-normal">{label}</th>
        <td className="py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatValue(value)}</td>
      </tr>)}
    </tbody>
  </table>;
}

function BarChartView({ title, points, formatValue }: ViewData & { title: string }) {
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const width = measuredWidth || 320;
  const compact = width < 390;
  const fontSize = compact ? 10 : 11;
  const columnAxisWidth = compact ? 43 : 61;
  const plotWidth = width - columnAxisWidth - 18;
  const slot = plotWidth / Math.max(1, points.length);
  const limit = Math.max(3, Math.floor((slot - 5) / (fontSize * .57)));
  const shortValue = (value: number, maxLength: number) => {
    const exact = formatValue(value);
    return exact.length <= maxLength ? exact : exact.replace(/\d[\d,.]*/, formatCompact(Math.abs(value)));
  };
  const horizontal = points.length > 12 || slot < 23 || (points.length > 1 && points.some(({ value }) => shortValue(value, limit).length > limit));
  const horizontalAxisWidth = compact ? 82 : 128;
  const textLimit = horizontal ? (compact ? 13 : 20) : Math.min(limit, 25);
  const valueLimit = horizontal ? (compact ? 7 : 10) : limit;
  const category = (label: string) => shorten(label, textLimit);
  const displayValue = (value: number) => shortValue(value, valueLimit);
  const tickValue = (value: number) => shortValue(value, compact ? 7 : 9);
  const longestValue = points.reduce((longest, { value }) => Math.max(longest, displayValue(value).length), 0);
  const valueSpace = Math.min(69, Math.ceil(longestValue * fontSize * .63) + 9);
  const min = points.reduce((lowest, { value }) => Math.min(lowest, value), 0);
  const max = points.reduce((highest, { value }) => Math.max(highest, value), 0);
  const domain: [number, number | "auto"] = [min < 0 && !horizontal ? min - (max - min) * .13 : min, min === max ? 1 : "auto"];
  const showFullData = points.some(({ label, value }) => category(label) !== label || displayValue(value) !== formatValue(value));
  const axisTick = { fontSize, fill: "var(--muted)" };
  const labelProps = { fill: "var(--ink)", fontSize, fontWeight: 600 };
  const axisLine = { stroke: "var(--line)" };
  const roundedBar = ({ x, y, width, height, fill }: BarShapeProps) => (
    <Rectangle x={x} y={y} width={width} height={height} fill={fill} radius={horizontal ? [0, 5, 5, 0] : [6, 6, 0, 0]} />
  );
  return <figure className="records-chart m-0">
      <ResponsiveContainer width="100%" minWidth={0} height={horizontal ? Math.max(180, 33 * points.length + 40) : 224}
        onResize={(nextWidth) => setMeasuredWidth(Math.round(nextWidth))}>
        <BarChart data={points} layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: horizontal ? 8 : 22, right: 10, left: 0, bottom: 3 }}>
          <CartesianGrid horizontal={!horizontal} vertical={horizontal} stroke="var(--line)" strokeDasharray="3 4" />
          {horizontal ? <>
            <XAxis type="number" domain={domain} padding={{ left: min < 0 ? valueSpace : 0, right: valueSpace }}
              tickFormatter={tickValue} tickLine={false} axisLine={axisLine} tick={axisTick} tickCount={4} height={24} />
            <YAxis type="category" dataKey="label" width={horizontalAxisWidth} tickFormatter={category}
              tickLine={false} axisLine={false} tick={axisTick} interval={0} />
            {min < 0 && <ReferenceLine x={0} stroke="var(--muted)" />}
          </> : <>
            <XAxis type="category" dataKey="label" tickFormatter={category} tickLine={false}
              axisLine={axisLine} tick={axisTick} interval={0} height={29} tickMargin={8} />
            <YAxis type="number" domain={domain} width={columnAxisWidth} tickFormatter={tickValue}
              tickLine={false} axisLine={false} tick={axisTick} tickCount={compact ? 4 : 5} />
            {min < 0 && <ReferenceLine y={0} stroke="var(--muted)" />}
          </>}
          <Tooltip formatter={(value) => [formatValue(Number(value)), title]} cursor={{ fill: "var(--brand-tint)" }}
            contentStyle={tooltipSurface} itemStyle={{ color: "var(--ink)" }} />
          <Bar dataKey="value" fill={barColour} maxBarSize={horizontal ? 18 : 52} shape={roundedBar} isAnimationActive={false}>
            <LabelList dataKey="value" content={({ value, viewBox }) => {
              if (typeof value !== "number" || !viewBox || !("width" in viewBox)) return <g />;
              const { x = 0, y = 0, width = 0, height = 0 } = viewBox;
              return horizontal
                ? <text {...labelProps} x={x + width + (value < 0 ? -5 : 5)} y={y + height / 2}
                  dominantBaseline="central" textAnchor={value < 0 ? "end" : "start"}>{displayValue(value)}</text>
                : <text {...labelProps} x={x + width / 2} y={y + (value < 0 ? 13 : -7)} textAnchor="middle">{displayValue(value)}</text>;
            }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <figcaption className={showFullData ? "mt-1" : "sr-only"}>
        {showFullData ? <details>
          <summary className="cursor-pointer py-2 text-xs text-[color:var(--muted)]">Show full chart data</summary>
          <ChartValues title={title} points={points} formatValue={formatValue} />
        </details> : <ChartValues title={title} points={points} formatValue={formatValue} />}
      </figcaption>
  </figure>;
}

function PieChartView({ points, formatValue }: ViewData) {
  const legend = points
    .map((point, index) => ({ ...point, color: pieColours[index % pieColours.length] }));
  const slices = legend.filter(({ value }) => value > 0);
  return <figure className={`records-chart${slices.length ? " records-donut" : ""}`}>
      {slices.length > 0 && <ResponsiveContainer width="100%" height={144}>
        <PieChart>
          <Pie data={slices} dataKey="value" nameKey="label" outerRadius="85%" stroke="var(--paper)" isAnimationActive={false}>
            {slices.map(({ label, color }, index) => <Cell key={`${label}:${index}`} fill={color} />)}
          </Pie>
          <Tooltip formatter={(value) => formatValue(Number(value))} contentStyle={tooltipSurface} itemStyle={{ color: "var(--ink)" }} />
        </PieChart>
      </ResponsiveContainer>}
      <figcaption><dl className="records-chart-legend">
        {legend.map(({ label, value, color }, index) => <div className="records-chart-entry" key={`${label}:${index}`}>
          <dt><span className="records-chart-swatch" style={{ backgroundColor: color }} aria-hidden="true" />{label}</dt>
          <dd>{formatValue(value)}</dd>
        </div>)}
      </dl></figcaption>
  </figure>;
}

function ComparisonChartView({ points, formatValue }: ViewData) {
  const min = points.reduce((lowest, { value }) => Math.min(lowest, value), 0);
  const max = points.reduce((highest, { value }) => Math.max(highest, value), 0);
  const span = max - min || 1;
  const zero = (-min / span) * 100;
  return <ul className="records-chart m-0 grid list-none gap-4" aria-label="Comparison tracks">
    {points.map(({ label, value }, index) => (
      <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-2" key={`${label}:${index}`}>
        <span className="min-w-0 wrap-break-word text-sm">{label}</span>
        <strong className="text-right text-sm font-semibold tabular-nums">{formatValue(value)}</strong>
        <div aria-hidden="true" className="relative col-span-2 h-2.5 overflow-hidden rounded-full bg-[var(--brand-tint)]">
          <span className="absolute inset-y-0 rounded-full"
            style={{
              backgroundColor: value < 0 ? "var(--brand-primary)" : barColour,
              left: `${value < 0 ? ((value - min) / span) * 100 : zero}%`,
              width: `${(Math.abs(value) / span) * 100}%`,
            }} />
          {min < 0 && max > 0 && <span className="absolute inset-y-0 w-px bg-[var(--muted)]" style={{ left: `${zero}%` }} />}
        </div>
      </li>
    ))}
  </ul>;
}

function RecordsChart({ title, subtitle, data, format = "number", formatValue = formats[format], empty = "No records to chart", allowPie, defaultView }: RecordsBarChartProps & { defaultView: ChartView }) {
  const [selection, setSelection] = useState(defaultView);
  const points = data.filter(({ value }) => Number.isFinite(value));
  const pieAvailable = allowPie && points.every(({ value }) => value >= 0) && points.some(({ value }) => value > 0);
  const view = selection === "pie" && !pieAvailable ? "bar" : selection;
  return <Card title={title} subtitle={subtitle} action={points.length > 0 &&
    <select className="min-w-36" aria-label={`Chart view for ${title}`} value={view}
      onChange={(event) => setSelection(event.target.value as ChartView)}>
      <option value="bar">Bar chart</option>
      <option value="comparison">Comparison tracks</option>
      {pieAvailable && <option value="pie">Pie chart</option>}
    </select>
  }>
    {!points.length ? <EmptyState title={empty} />
      : view === "comparison" ? <ComparisonChartView points={points} formatValue={formatValue} />
      : view === "pie" ? <PieChartView points={points} formatValue={formatValue} />
      : <BarChartView title={title} points={points} formatValue={formatValue} />}
  </Card>;
}

export function RecordsBarChart(props: RecordsBarChartProps) {
  return <RecordsChart {...props} defaultView="bar" />;
}

export function RecordsDonutChart(props: RecordsChartProps) {
  return <RecordsChart {...props} allowPie defaultView="pie" />;
}
