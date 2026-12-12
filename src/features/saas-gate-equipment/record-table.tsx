import type { ReactNode } from "react";

type RecordColumn = { label: string; minWidth?: string; nowrap?: boolean };
type RecordRow = { id: string; cells: readonly ReactNode[] };

// Forms and server-rendered records use the same scroll behaviour as DataTable
// without sending render callbacks from a Server Component.
export function GateRecordTable({ label, columns, rows, empty = "No matching records" }: {
  label: string; columns: readonly RecordColumn[]; rows: readonly RecordRow[]; empty?: string;
}) {
  return <div className="table-scroll" role="region" aria-label={label + " table"} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>{columns.map(column => <th key={column.label} scope="col" style={{ minWidth: column.minWidth }}>
        {column.label}
      </th>)}</tr></thead>
      <tbody>{rows.length ? rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td
        key={columns[index].label} style={{ minWidth: columns[index].minWidth, whiteSpace: columns[index].nowrap ? "nowrap" : undefined }}>
        {cell ?? "—"}
      </td>)}</tr>) : <tr><td className="table-empty" colSpan={columns.length}>{empty}</td></tr>}</tbody>
    </table>
  </div>;
}
