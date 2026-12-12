import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui";
import { oversightNumber } from "./ai-oversight-data";
import { ReviewMatrix } from "./review-tables";
import styles from "./ai-oversight.module.css";

export function OversightTable({ name, columns, rows, empty = "No records match these filters" }: {
  name: string; columns: { label: string; style?: "wide" | "nowrap" }[];
  rows: { key: string; cells: ReactNode[] }[]; empty?: string;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return <div className={"table-scroll " + styles.table} role="region" aria-label={name} tabIndex={0}>
    <table>
      <caption className="sr-only">{name}</caption>
      <thead><tr>{columns.map(column =>
        <th key={column.label} scope="col" className={column.style ? styles[column.style] : undefined}>{column.label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, index) => {
        const column = columns[index];
        const className = column.style ? styles[column.style] : undefined;
        return index === 0 ? <th key={column.label} scope="row" className={className}>{cell}</th>
          : <td key={column.label} className={className}>{cell}</td>;
      })}</tr>)}</tbody>
    </table>
  </div>;
}

export function RankedCounts({ name, column, rows }: {
  name: string; column: string; rows: { label: string; count: number }[];
}) {
  return <ReviewMatrix label={name} columns={[column, "Questions"]} empty="No activity in this scope"
    rows={rows.map(row => [row.label, oversightNumber.format(row.count)])} />;
}
