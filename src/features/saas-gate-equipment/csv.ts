type Cell = string | number | boolean | null | undefined;

function csvCell(value: Cell) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[\u0000-\u0020]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function recordCsv(name: string, headings: string[], rows: Cell[][]) {
  const body = [headings, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  return new Response(body, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="' + name + '.csv"',
    "Cache-Control": "private, no-store",
  } });
}
