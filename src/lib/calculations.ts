export const purposeLabels = {
  'material-delivery': 'Material delivery',
  'material-collection': 'Material collection',
  'plant-delivery': 'Plant delivery',
  'plant-collection': 'Plant collection',
  service: 'Service vehicle',
};

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function gbp(value: number): string {
  return currency.format(value);
}

export function formatDate(value: string): string {
  const calendarDate = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0];
  const parsed = new Date(calendarDate ? calendarDate + 'T00:00:00Z' : value);
  return Number.isNaN(parsed.getTime()) ? '—' : date.format(parsed);
}

export function turnaroundMinutes(visit: { arrived_at: string; departed_at: string | null }) {
  if (!visit.departed_at) return null;
  const difference = Date.parse(visit.departed_at) - Date.parse(visit.arrived_at);
  return Number.isFinite(difference) && difference >= 0 ? Math.round(difference / 60_000) : null;
}
