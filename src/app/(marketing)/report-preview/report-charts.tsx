"use client";

import { type ReactNode, useId } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { ReportSnapshot } from "./report-data";
import styles from "./report-charts.module.css";

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format;
const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency", currency: "GBP", trailingZeroDisplay: "stripIfInteger",
}).format;
const compactPounds = new Intl.NumberFormat("en-GB", {
  style: "currency", currency: "GBP", notation: "compact", maximumFractionDigits: 1,
}).format;
const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 }).format;

const navy = "var(--brand-primary)";
const blue = "var(--brand-accent)";
const midBlue = "#5e81bc";
const paleBlue = "#b9cdef";
const invoiceColours = [blue, "#a76523", paleBlue, midBlue, "#8294af"];
const grid = "var(--line)";
const axisTick = { fontSize: 11, fill: "var(--muted)" };
const tooltipStyle = { border: "1px solid var(--control)", borderRadius: 10, color: "var(--ink)", fontSize: 12, padding: "8px 11px" };

type Week = ReportSnapshot["weeks"][number];
type SeriesItem = { label: string; colour: string; value: string; pattern?: "dashed" | "dotted" };
type DataRow = { key: string; cells: ReactNode[] };

function sumWeeks(weeks: readonly Week[], key: Exclude<keyof Week, "id" | "label">) {
  return weeks.reduce((total, week) => total + week[key], 0);
}

function Panel({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  const headingId = useId();
  return <section className={styles.panel} aria-labelledby={headingId}>
    <header className={styles.header}>
      <h2 id={headingId}>{title}</h2>
      <p>{detail}</p>
    </header>
    {children}
  </section>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className={styles.empty}>{children}</p>;
}

function DataTable({ label, columns, rows, totals }: {
  label: string; columns: string[]; rows: DataRow[]; totals?: ReactNode[];
}) {
  return <details className={styles.details}>
    <summary aria-label={`View ${label.toLowerCase()} data table`}>View data table</summary>
    <table>
      <caption className="sr-only">{label} data</caption>
      <thead><tr>{columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{rows.map(({ key, cells }) => <tr key={key}>
        <th scope="row">{cells[0]}</th>
        {cells.slice(1).map((value, index) => <td key={columns[index + 1]}>{value}</td>)}
      </tr>)}</tbody>
      {totals && <tfoot><tr><th scope="row">{totals[0]}</th>
        {totals.slice(1).map((value, index) => <td key={columns[index + 1]}>{value}</td>)}
      </tr></tfoot>}
    </table>
  </details>;
}

function SeriesLegend({ items, stacked = false }: { items: SeriesItem[]; stacked?: boolean }) {
  return <dl className={stacked ? styles.legendStack : styles.legend}>
    {items.map(({ label, colour, value, pattern }) => <div key={label}>
      <dt><span aria-hidden="true" data-pattern={pattern} className={styles.swatch} style={{ color: colour }} />{label}</dt>
      <dd>{value}</dd>
    </div>)}
  </dl>;
}

function WeeklyDeliveries({ weeks }: { weeks: ReportSnapshot["weeks"] }) {
  const scheduled = sumWeeks(weeks, "scheduledLoads");
  const arrivals = sumWeeks(weeks, "arrivals");
  return <Panel title="Planned vs arrived loads" detail="Load counts by order week">
    {scheduled || arrivals ? <>
      <SeriesLegend items={[
        { label: "Planned", colour: paleBlue, value: number(scheduled) },
        { label: "Arrived", colour: navy, value: number(arrivals) },
      ]} />
      <div className={styles.plot} aria-hidden="true">
        <ResponsiveContainer width="100%" minWidth={0} height="100%">
          <BarChart data={Array.from(weeks)} accessibilityLayer={false} barGap={4} margin={{ top: 6, right: 12, left: 0, bottom: 1 }}>
            <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} tickMargin={8} axisLine={{ stroke: grid }} minTickGap={10} />
            <YAxis allowDecimals={false} tickCount={5} width={29} tick={axisTick} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--brand-tint)" }} formatter={(value, name) => [number(Number(value)), name]} />
            <Bar dataKey="scheduledLoads" name="Planned" fill={paleBlue} maxBarSize={31} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="arrivals" name="Arrived" fill={navy} maxBarSize={31} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable label="Weekly deliveries" columns={["Week", "Planned", "Arrived", "On time"]}
        rows={weeks.map((week) => ({ key: week.id, cells: [week.label, number(week.scheduledLoads), number(week.arrivals), number(week.onTimeLoads)] }))}
        totals={["Total", number(scheduled), number(arrivals), number(sumWeeks(weeks, "onTimeLoads"))]} />
    </> : <Empty>No loads are available for these filters.</Empty>}
  </Panel>;
}

function WeeklyValues({ weeks }: { weeks: ReportSnapshot["weeks"] }) {
  const ordered = sumWeeks(weeks, "orderedValue");
  const accepted = sumWeeks(weeks, "acceptedValue");
  const invoiced = sumWeeks(weeks, "invoicedValue");
  return <Panel title="Order, receipt and invoice values" detail="Grouped by order week · excluding VAT">
    {weeks.some(({ orderedValue, acceptedValue, invoicedValue }) => orderedValue || acceptedValue || invoicedValue) ? <>
      <SeriesLegend items={[
        { label: "Ordered", colour: navy, value: pounds(ordered) },
        { label: "Accepted", colour: midBlue, value: pounds(accepted), pattern: "dashed" },
        { label: "Invoiced", colour: blue, value: pounds(invoiced), pattern: "dotted" },
      ]} />
      <div className={styles.plot} aria-hidden="true">
        <ResponsiveContainer width="100%" minWidth={0} height="100%">
          <LineChart data={Array.from(weeks)} accessibilityLayer={false} margin={{ top: 8, right: 12, left: 0, bottom: 1 }}>
            <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 3" />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} tickMargin={8} axisLine={{ stroke: grid }} minTickGap={10} />
            <YAxis width={55} tickFormatter={compactPounds} tickCount={5} tick={axisTick} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: "var(--brand-border)", strokeDasharray: "4 3" }} formatter={(value, name) => [pounds(Number(value)), name]} />
            <Line dataKey="orderedValue" name="Ordered" type="linear" stroke={navy} strokeWidth={2.5} dot={{ r: 2 }} isAnimationActive={false} />
            <Line dataKey="acceptedValue" name="Accepted" type="linear" stroke={midBlue} strokeWidth={2.5} strokeDasharray="7 4" dot={{ r: 2 }} isAnimationActive={false} />
            <Line dataKey="invoicedValue" name="Invoiced" type="linear" stroke={blue} strokeWidth={2.5} strokeDasharray="2 4" dot={{ r: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <DataTable label="Order, receipt and invoice values" columns={["Week", "Ordered", "Accepted", "Invoiced"]}
        rows={weeks.map((week) => ({ key: week.id, cells: [week.label, pounds(week.orderedValue), pounds(week.acceptedValue), pounds(week.invoicedValue)] }))}
        totals={["Total", pounds(ordered), pounds(accepted), pounds(invoiced)]} />
    </> : <Empty>No weekly values are available for these filters.</Empty>}
  </Panel>;
}

function InvoiceStatus({ records }: { records: ReportSnapshot["invoiceStatus"] }) {
  const statuses = records.map((record, index) => ({ ...record, colour: invoiceColours[index % invoiceColours.length] }));
  const slices = statuses.filter(({ value }) => value > 0);
  const total = slices.reduce((count, { value }) => count + value, 0);
  return <Panel title="Invoice status" detail="Purchase orders by invoice status">
    {total > 0 ? <>
      <div className={styles.donutLayout}>
        <div className={styles.donut} aria-hidden="true">
          <ResponsiveContainer width="100%" minWidth={0} height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie data={slices} nameKey="label" dataKey="value" innerRadius="66%" outerRadius="92%" paddingAngle={2} stroke="var(--paper)" isAnimationActive={false}>
                {slices.map(({ label, colour }) => <Cell key={label} fill={colour} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className={styles.donutTotal}><strong>{number(total)}</strong><span>{total === 1 ? "order" : "orders"}</span></div>
        </div>
        <SeriesLegend stacked items={statuses.map(({ label, colour, value }) => ({ label, colour, value: number(value) }))} />
      </div>
      <DataTable label="Invoice status" columns={["Status", "Orders", "Share"]}
        rows={statuses.map(({ label, value }) => ({ key: label, cells: [label, number(value), percent(value / total)] }))}
        totals={["Total", number(total), percent(1)]} />
    </> : <Empty>No orders are available for these filters.</Empty>}
  </Panel>;
}

function SupplierPerformance({ suppliers }: { suppliers: ReportSnapshot["suppliers"] }) {
  const ranked = suppliers.map((supplier) => ({ ...supplier, share: supplier.arrivals ? supplier.onTimeLoads / supplier.arrivals : null }))
    .sort((left, right) => (right.share ?? -1) - (left.share ?? -1) || right.arrivals - left.arrivals || left.name.localeCompare(right.name));

  return <Panel title="Supplier performance" detail="Ranked by the share of arrivals that were on time">
    {ranked.length ? <>
      <ol className={styles.supplierList}>
        {ranked.map(({ id, name, share, arrivals, onTimeLoads }) => <li key={id}>
          <div className={styles.supplierResult}><strong>{name}</strong><b>{share === null ? "—" : percent(share)}</b></div>
          <div className={styles.track} aria-hidden="true"><div style={{ width: percent(Math.max(0, Math.min(1, share ?? 0))) }} /></div>
          <p>{arrivals ? `${number(onTimeLoads)} of ${number(arrivals)} arrivals on time` : "No arrivals recorded"}</p>
        </li>)}
      </ol>
      <DataTable label="Supplier performance" columns={["Supplier", "Planned", "Arrived", "On time", "Late", "Shortfall (t)"]}
        rows={ranked.map(({ id, name, scheduledLoads, arrivals, onTimeLoads, lateLoads, shortfallTonnes }) => ({
          key: id, cells: [name, number(scheduledLoads), number(arrivals), number(onTimeLoads), number(lateLoads), number(shortfallTonnes)],
        }))} />
    </> : <Empty>No suppliers are available for these filters.</Empty>}
  </Panel>;
}

export function ReportCharts({ report }: { report: ReportSnapshot }) {
  return <div className={styles.chartGrid}>
    <WeeklyDeliveries weeks={report.weeks} />
    <WeeklyValues weeks={report.weeks} />
    <InvoiceStatus records={report.invoiceStatus} />
    <SupplierPerformance suppliers={report.suppliers} />
  </div>;
}
