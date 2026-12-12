import type { ReactNode } from "react";
import styles from "./review-tables.module.css";

type Fact = { label: string; value: ReactNode };

export function ReviewFactTable({ label, rows }: { label: string; rows: readonly Fact[] }) {
  if (!rows.length) return null;
  return <div className={styles.frame}>
    <table className={styles.facts} aria-label={label}>
      <thead><tr><th scope="col">Field</th><th scope="col">Value</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.value ?? "—"}</td></tr>)}</tbody>
    </table>
  </div>;
}

export function ReviewMatrix({ label, columns, rows, empty = "No records" }: {
  label: string;
  columns: readonly string[];
  rows: readonly (readonly ReactNode[])[];
  empty?: ReactNode;
}) {
  return <div className={styles.frame} role="region" aria-label={label + " scroll area"} tabIndex={0}>
    <table className={styles.matrix} aria-label={label}>
      <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>
        {row.map((cell, cellIndex) => <td key={columns[cellIndex]}>{cell}</td>)}
      </tr>) : <tr><td colSpan={columns.length}>{empty}</td></tr>}</tbody>
    </table>
  </div>;
}

export function ReviewConversationTable({ rows }: { rows: readonly { id: string; speaker: string; body: ReactNode }[] }) {
  return <div role="log" aria-label="Conversation" aria-live="polite" className={styles.frame}>
    <table className={styles.conversation} aria-label="Conversation transcript">
      <thead><tr><th scope="col">Speaker</th><th scope="col">Message</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}><th scope="row" aria-label={row.speaker}>
        <span className={styles.fullSpeaker}>{row.speaker}</span>
        <span className={styles.shortSpeaker} aria-hidden="true">{row.speaker === "Ask Flowgrithm" ? "Ask" : row.speaker}</span>
      </th><td>{row.body}</td></tr>)}</tbody>
    </table>
  </div>;
}
