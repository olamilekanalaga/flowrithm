export type ProjectRate = { amount_minor: number; currency: string };

export function formatRate({ amount_minor, currency }: ProjectRate) {
  const formatter = new Intl.NumberFormat("en-GB", { style: "currency", currency });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount_minor / 10 ** digits);
}
