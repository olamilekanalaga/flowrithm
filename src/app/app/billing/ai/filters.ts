import { uuid } from "@/app/owner/_inputs";

const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", dateStyle: "short" });
const offset = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", timeZoneName: "shortOffset" });
const dayMs = 86_400_000;

export const periods = {
  today: "Today", yesterday: "Yesterday", week: "This week", month: "This month", custom: "Custom range",
} as const;

export const departments = {
  administration: { title: "Company administration", roles: ["company_admin"] },
  site: { title: "Site management", roles: ["site_manager", "supervisor"] },
  procurement: { title: "Procurement", roles: ["procurement"] },
  gate: { title: "Gate and logistics", roles: ["traffic_marshal"] },
  finance: { title: "Finance", roles: ["finance"] },
  commercial: { title: "Commercial", roles: ["commercial"] },
} as const;

export type WalletFilters = {
  company?: string | string[]; period?: string | string[]; from?: string | string[]; to?: string | string[];
  site?: string | string[]; department?: string | string[]; employee?: string | string[]; result?: string | string[];
};

function isoDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

function midnight(time: number) {
  const date = new Date(time);
  const zone = offset.formatToParts(date).find(part => part.type === "timeZoneName")?.value ?? "GMT";
  const match = /GMT([+-]\d+)/.exec(zone);
  return new Date(time - Number(match?.[1] ?? 0) * 3_600_000).toISOString();
}

export function walletFilters(query: WalletFilters, now = new Date()) {
  const currentDay = isoDay(calendar.format(now));
  if (currentDay === null) throw new Error("The UK working date is unavailable.");
  const key = typeof query.period === "string" && Object.hasOwn(periods, query.period) ? query.period as keyof typeof periods : "month";
  const startValue = typeof query.from === "string" ? isoDay(query.from) : null;
  const endValue = typeof query.to === "string" ? isoDay(query.to) : null;
  const validCustom = startValue !== null && endValue !== null && startValue <= endValue
    && endValue <= currentDay && endValue - startValue < 366 * dayMs;
  const period = key === "custom" && !validCustom ? "month" : key;
  const date = new Date(currentDay);
  const firstDay = period === "yesterday" ? currentDay - dayMs
    : period === "week" ? currentDay - ((date.getUTCDay() + 6) % 7) * dayMs
      : period === "month" ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
        : period === "custom" ? startValue! : currentDay;
  const lastDay = period === "yesterday" ? firstDay : period === "custom" ? endValue! : currentDay;
  return {
    period, invalidCustom: key !== period, from: new Date(firstDay).toISOString().slice(0, 10),
    to: new Date(lastDay).toISOString().slice(0, 10),
    start: midnight(firstDay), end: midnight(lastDay + dayMs),
    site: typeof query.site === "string" ? uuid(query.site) : null,
    employee: typeof query.employee === "string" ? uuid(query.employee) : null,
    department: typeof query.department === "string" && Object.hasOwn(departments, query.department)
      ? query.department as keyof typeof departments : null,
  };
}

export function roleDepartment(role: string) {
  return Object.values(departments).find(item => (item.roles as readonly string[]).includes(role))?.title ?? "Unassigned";
}
