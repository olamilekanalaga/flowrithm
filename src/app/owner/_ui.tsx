import Link from "next/link";
import type { ReactNode } from "react";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/London",
});

export function dateLabel(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

export function moneyLabel(amountMinor: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(amountMinor / 100);
  } catch {
    return "—";
  }
}

export function titleLabel(value: string | null | undefined) {
  if (!value) return "—";
  const label = value.replace(/[_-]+/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const positiveStatuses = new Set(["active", "approved", "matched", "paid", "settled", "succeeded", "trialing", "verified"]);
const warningStatuses = new Set(["action_required", "cancelling", "incomplete", "part_paid", "pending", "pending_review"]);
const negativeStatuses = new Set(["expired", "failed", "past_due", "rejected", "revoked", "suspended", "uncollectible"]);

export function Status({ value }: { value: string }) {
  const status = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const tone = positiveStatuses.has(status) ? "positive"
    : negativeStatuses.has(status) ? "negative"
      : warningStatuses.has(status) ? "warning" : "neutral";
  return <span className={`badge badge-${tone}`}>{titleLabel(value)}</span>;
}

export function Records({ caption, columns, rows, empty = "No records" }: {
  caption: string;
  columns: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty?: string;
}) {
  return (
    <div className="table-scroll" role="region" aria-label={caption} tabIndex={0}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map(({ id, cells }) => (
            <tr key={id}>{cells.map((value, i) => <td key={columns[i]}>{value}</td>)}</tr>
          )) : <tr><td className="table-empty" colSpan={columns.length}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function Details({ caption, items }: {
  caption: string;
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <div className="table-scroll detail-table">
      <table>
        <caption className="sr-only">{caption}</caption>
        <tbody>{items.map(({ label, value }) => (
          <tr key={label}><th scope="row">{label}</th><td>{value ?? "—"}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function Panel({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return <section className="card" id={id}><h2>{title}</h2>{children}</section>;
}

export function LinkButton({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return <Link href={href} className={`button button-${primary ? "primary" : "secondary"}`}>{children}</Link>;
}

export function Warning({ message = "These records could not be loaded." }: { message?: string }) {
  return <p className="notice notice-negative" role="alert">{message}</p>;
}

export function Feedback({ value, messages }: {
  value: string | string[] | undefined;
  messages: Record<string, { text: string; error?: boolean }>;
}) {
  if (typeof value !== "string" || !Object.hasOwn(messages, value)) return null;
  const item = messages[value];
  return item.error
    ? <Warning message={item.text} />
    : <p className="notice notice-positive" role="status">{item.text}</p>;
}
