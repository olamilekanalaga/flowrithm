export type ReportCellValue = string | number | boolean | null;

export type ReportSourceReference = {
  id: string;
  label: string;
  kind: string;
  href: string;
};

export type ReportColumn = {
  key: string;
  label: string;
  format: "text" | "number" | "quantity-thousandths" | "money-minor" | "link";
};

export type ReportTable = {
  id: string;
  title: string;
  kind: "metrics" | "findings" | "references" | "suggestions" | "records";
  group?: string;
  columns: readonly ReportColumn[];
  rows: {
    id: string;
    cells: Record<string, ReportCellValue>;
    references?: ReportSourceReference[];
  }[];
};

const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const currencyCodes = new Set(Intl.supportedValuesOf("currency"));
const minorUnit = /^([A-Z]{3})(?:_minor| minor units)$/;

function bigintValue(value: ReportCellValue): bigint | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value);
  return typeof value === "string" && /^-?\d+$/.test(value) ? BigInt(value) : null;
}

function scaledValue(value: bigint, decimals: number) {
  const magnitude = value < BigInt(0) ? -value : value;
  const scale = BigInt(10 ** decimals);
  return {
    negative: value < BigInt(0),
    whole: magnitude / scale,
    fraction: String(magnitude % scale).padStart(decimals, "0"),
  };
}

function amount(value: ReportCellValue, currency: string) {
  const integer = bigintValue(value);
  if (integer === null || !currencyCodes.has(currency)) return "Unavailable";
  const formatter = new Intl.NumberFormat("en-GB", { style: "currency", currency });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const { negative, whole, fraction } = scaledValue(integer, decimals);
  // Synthesise the integer and fraction separately to preserve large values.
  const formatted = formatter.formatToParts(whole)
    .map(part => part.type === "fraction" ? fraction : part.value).join("");
  return negative ? "-" + formatted : formatted;
}

export function formatReportCell(value: ReportCellValue, column: ReportColumn, unit?: string): string {
  if (value === null) return "Unavailable";
  const currency = unit && minorUnit.exec(unit)?.[1];
  if (column.format === "money-minor" || currency) return amount(value, currency || unit || "GBP");
  if (column.format === "quantity-thousandths") {
    const integer = bigintValue(value);
    if (integer === null) return "Unavailable";
    const { negative, whole, fraction } = scaledValue(integer, 3);
    const trimmedFraction = fraction.replace(/0+$/, "");
    return (negative ? "-" : "") + number.format(whole) + (trimmedFraction ? "." + trimmedFraction : "");
  }
  if (typeof value !== "number") return String(value);
  if (!Number.isFinite(value)) return "Unavailable";
  if (unit && currencyCodes.has(unit)) {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: unit, maximumFractionDigits: 6 }).format(value);
  }
  return number.format(value);
}

/** Keep precise values in the report table and pass only chartable values to the numeric axis. */
export function reportChartValue(value: ReportCellValue | bigint | undefined, divisor = 1): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value / divisor : null;
  }
  const integer = typeof value === "bigint" ? value : bigintValue(value ?? null);
  return integer !== null && integer <= BigInt(Number.MAX_SAFE_INTEGER) && integer >= BigInt(Number.MIN_SAFE_INTEGER)
    ? Number(integer) / divisor
    : null;
}
