"use client";

import Link from "next/link";
import { canAccessRole, isRole } from "@/lib/navigation";
import { useDemoSession } from "@/lib/session";
import { useId, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Tone = "neutral" | "positive" | "warning" | "negative";

export function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props} />;
}

export function ActionLink({ href, children, variant = "primary", className = "" }: { href: string; children: ReactNode; variant?: Variant; className?: string }) {
  const { session } = useDemoSession();
  const role = href.match(/^\/demo\/([^/?#]+)/)?.[1];
  if (role && isRole(role) && !canAccessRole(session, role)) return null;
  return <Link href={href} className={`button button-${variant} ${className}`}>{children}</Link>;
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

export function Metrics({ items }: { items: { label: string; value: ReactNode; detail?: ReactNode }[] }) {
  return <div className="metrics" data-count={items.length}>
    {items.map(({ label, value, detail }) => <div className="metric" key={label}>
      <p>{label}</p><strong>{value}</strong>{detail && <p>{detail}</p>}
    </div>)}
  </div>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="field">
    <span>{label}</span>{children}
    {hint && <small>{hint}</small>}{error && <small className="field-error">{error}</small>}
  </label>;
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}

export function Notice({ title, children, tone = "neutral" }: { title: string; children?: ReactNode; tone?: Tone }) {
  return <div className={`notice notice-${tone}`} role={tone === "negative" ? "alert" : undefined}><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}

export function DetailList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return <dl className="details">{items.map(({ label, value }) => <div key={label} className="detail-line"><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>;
}

export type Column<T> = { key: string; label: string; render?: (row: T) => ReactNode; sortValue?: (row: T) => string | number };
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

export function DataTable<T>({ columns, rows, rowKey, search = true, placeholder = "Search records", empty = "No matching records" }: {
  columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; search?: boolean; placeholder?: string; empty?: ReactNode;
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
    {!visible.length ? <div className="empty-state">{empty}</div> : <>
      <div className="table-desktop"><table>
        <thead><tr>{columns.map(c => <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? sort.direction : undefined}>
          {c.sortValue || !c.render ? <button className="sort-button" type="button" onClick={() => setSort({ key: c.key, direction: sort?.key === c.key && sort.direction === "ascending" ? "descending" : "ascending" })}>{c.label}{sort?.key === c.key && <span aria-hidden="true">{sort.direction === "ascending" ? " ↑" : " ↓"}</span>}</button> : c.label}
        </th>)}</tr></thead>
        <tbody>{visible.map(row => <tr key={rowKey(row)}>{columns.map(c => <td key={c.key}>{renderValue(row, c)}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="table-mobile">
        {columns.some(column => column.sortValue || !column.render) && <label className="mobile-sort"><span className="sr-only">Sort records</span><select aria-label="Sort records" value={sort ? `${sort.key}:${sort.direction}` : ""} onChange={event => {
          const [key, direction] = event.target.value.split(":");
          setSort(key ? { key, direction: direction === "descending" ? "descending" : "ascending" } : undefined);
        }}><option value="">Sort records</option>{columns.filter(column => column.sortValue || !column.render).flatMap(c => [
          <option key={c.key + ":asc"} value={c.key + ":ascending"}>{c.label} ↑</option>,
          <option key={c.key + ":desc"} value={c.key + ":descending"}>{c.label} ↓</option>
        ])}</select></label>}
        {visible.map(row => <div className="record-card" key={rowKey(row)}>
          {columns[0] && <strong>{renderValue(row, columns[0])}</strong>}
          <DetailList items={columns.slice(1).map(c => ({ label: c.label, value: renderValue(row, c) }))} />
        </div>)}
      </div>
    </>}
  </div>;
}
