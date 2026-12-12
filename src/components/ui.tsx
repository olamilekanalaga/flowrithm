"use client";

import { cloneElement, isValidElement, useId, useMemo, useState, type AriaAttributes, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Tone = "neutral" | "positive" | "warning" | "negative";

export function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props} />;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function PageTitle({ title, subtitle, eyebrow, action }: { title: string; subtitle?: ReactNode; eyebrow?: string; action?: ReactNode }) {
  return <section className="page-heading">
    <div className="min-w-0">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {subtitle && <p className="page-subtitle">{subtitle}</p>}
    </div>
    {action && <div className="heading-action">{action}</div>}
  </section>;
}

export function Card({ title, subtitle, action, children, className = "" }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>
    {(title || subtitle || action) && <div className="card-header">
      <div className="min-w-0">{title && <h2>{title}</h2>}{subtitle && <p className="subtle">{subtitle}</p>}</div>
      {action && <div className="card-action">{action}</div>}
    </div>}
    {children}
  </section>;
}

type Fact = { label: string; value: ReactNode; detail?: ReactNode };

export function Metrics({ items, label = "Metrics" }: { items: Fact[]; label?: string }) {
  return items.length > 0
    ? <FactTable items={items} label={label} fieldHeading="Metric" className="metrics-table" />
    : null;
}

export function MetricCards({ items, label = "Overview metrics" }: {
  items: readonly (Fact & { tone?: Tone })[];
  label?: string;
}) {
  if (!items.length) return null;
  return <section className="metric-cards" aria-label={label}>
    {items.map(({ label: title, value, detail, tone = "neutral" }) => <dl className={"card metric-card metric-card-" + tone} key={title}>
      <dt>{title}</dt>
      <dd>{value ?? "—"}</dd>
      {detail != null && <dd className="metric-card-detail">{detail}</dd>}
    </dl>)}
  </section>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  const id = useId();
  const labelId = id + "-label";
  const hintId = id + "-hint";
  const errorId = id + "-error";
  let control = children;
  if ((hint || error) && isValidElement<AriaAttributes>(children)
    && typeof children.type === "string" && ["input", "select", "textarea"].includes(children.type)) {
    control = cloneElement(children, {
      "aria-labelledby": children.props["aria-labelledby"] || (children.props["aria-label"] ? undefined : labelId),
      "aria-describedby": [children.props["aria-describedby"], hint && hintId, error && errorId].filter(Boolean).join(" "),
      "aria-invalid": error ? true : children.props["aria-invalid"],
    });
  }
  return <label className="field" data-invalid={error ? true : undefined}>
    <span id={labelId}>{label}</span>{control}
    {hint && <small id={hintId}>{hint}</small>}{error && <small id={errorId} className="field-error">{error}</small>}
  </label>;
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}

export function Notice({ title, children, tone = "neutral" }: { title: string; children?: ReactNode; tone?: Tone }) {
  return <div className={`notice notice-${tone}`} role={tone === "negative" ? "alert" : undefined}><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}

function FactTable({ items, label, fieldHeading, className = "" }: {
  items: Fact[]; label: string; fieldHeading: string; className?: string;
}) {
  const hasDetail = items.some(item => item.detail != null && item.detail !== false);
  return <div className={`table-scroll detail-table ${className}`} role="region" aria-label={`${label} table`} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr><th scope="col">{fieldHeading}</th><th scope="col">Value</th>{hasDetail && <th scope="col">Detail</th>}</tr></thead>
      <tbody>{items.map(({ label, value, detail }) => <tr key={label}>
        <th scope="row">{label}</th><td>{value ?? "—"}</td>{hasDetail && <td>{detail == null || detail === false ? "—" : detail}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function DetailList({ items, label = "Record details" }: { items: { label: string; value: ReactNode }[]; label?: string }) {
  return <FactTable items={items} label={label} fieldHeading="Field" />;
}

export type Column<T> = {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  minWidth?: CSSProperties["minWidth"];
  wrap?: "words" | "nowrap";
};

function columnStyle<T>({ minWidth, wrap }: Column<T>): CSSProperties {
  return {
    minWidth,
    whiteSpace: wrap === "words" ? "normal" : wrap,
    overflowWrap: wrap ? "normal" : undefined,
  };
}
function dataValue<T>(row: T, column: Column<T>) {
  return column.sortValue?.(row) ?? (row as Record<string, unknown>)[column.key];
}

function renderValue<T>(row: T, column: Column<T>) {
  if (column.render) return column.render(row);
  const value = (row as Record<string, unknown>)[column.key];
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return "—";
}

export function DataTable<T>({ columns, rows, rowKey, search = true, placeholder = "Search records", empty = "No matching records", label = "Records" }: {
  columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; search?: boolean; placeholder?: string; empty?: ReactNode; label?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; direction: "ascending" | "descending" }>();
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term ? rows.filter(row => columns.some(column => String(dataValue(row, column) ?? "").toLowerCase().includes(term)) || JSON.stringify(row).toLowerCase().includes(term)) : [...rows];
    const c = columns.find(column => column.key === sort?.key);
    if (c && sort) filtered.sort((a, b) => {
      const left = dataValue(a, c), right = dataValue(b, c);
      const diff = typeof left === "number" && typeof right === "number" ? left - right : String(left ?? "").localeCompare(String(right ?? ""), "en-GB", { numeric: true });
      return sort.direction === "ascending" ? diff : -diff;
    });
    return filtered;
  }, [columns, query, rows, sort]);
  return <div className="data-table">
    {search && <div className="table-tools">
      <label className="table-search"><span className="sr-only">Search records</span><input id={id} type="search" placeholder={placeholder} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <span className="subtle" aria-live="polite">{visible.length} {visible.length === 1 ? "record" : "records"}</span>
    </div>}
    <div className="table-scroll" role="region" aria-label={`${label} table`} tabIndex={0}>
      <table aria-label={label}>
        <thead><tr>{columns.map(c => <th key={c.key} scope="col" style={columnStyle(c)} aria-sort={sort?.key === c.key ? sort.direction : undefined}>
          {c.sortValue || !c.render ? <button className="sort-button" type="button" onClick={() => setSort({ key: c.key, direction: sort?.key === c.key && sort.direction === "ascending" ? "descending" : "ascending" })}>{c.label}{sort?.key === c.key && <span aria-hidden="true">{sort.direction === "ascending" ? " ↑" : " ↓"}</span>}</button> : c.label}
        </th>)}</tr></thead>
        <tbody>{visible.length ? visible.map(row => <tr key={rowKey(row)}>{columns.map(c => <td key={c.key} style={columnStyle(c)}>{renderValue(row, c)}</td>)}</tr>) :
          <tr><td className="table-empty" colSpan={columns.length}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  </div>;
}
