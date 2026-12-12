import { redactAiCredentials } from "../../lib/saas/ai-runtime.ts";
import type { AskReply, AskVisit } from "./ask-engine";
import { reviewEquipmentLifecycle } from "./daily-intelligence-supplements.ts";
import { reviewHref } from "./review-navigation.ts";

const today = "2026-12-14";
const dateNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const datePattern = new RegExp("\\b(\\d{1,2})\\s+(" + dateNames.map(name => name.slice(0, 3) + "(?:" + name.slice(3) + ")?").join("|") + ")(?:\\s+(20\\d{2}))?\\b", "g");
const calendar = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/London" });

export function plateInPrompt(prompt: string) {
  return prompt.match(/\b([a-z]{2}\d{2})[ -]*([a-z]{3})\b/i)?.slice(1).join(" ").toUpperCase();
}

export function matchPlate(left: string, right: string) {
  return left.toUpperCase().replace(/[ -]/g, "") === right.toUpperCase().replace(/[ -]/g, "");
}

export function equipmentInPrompt(prompt: string) {
  return prompt.match(/\b(?:pl|cp|el|asset|eq)-[a-z0-9]+\b/i)?.[0].toUpperCase();
}

function validDate(y: number, m: number, d: number) {
  const iso = new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
  return iso === [y, String(m).padStart(2, "0"), String(d).padStart(2, "0")].join("-") ? iso : "";
}

function promptDateRange(prompt: string) {
  const iso = [...prompt.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)]
    .map(row => validDate(Number(row[1]), Number(row[2]), Number(row[3])));
  const numeric = [...prompt.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/g)]
    .map(row => validDate(Number(row[3] ?? "2026"), Number(row[2]), Number(row[1])));
  const words = [...prompt.matchAll(datePattern)]
    .map(row => validDate(Number(row[3] ?? "2026"), dateNames.findIndex(name => name.startsWith(row[2])) + 1, Number(row[1])));
  const dates = [...iso, ...numeric, ...words];
  if (dates.some(date => !date) || dates.length > 2 || dates.length === 2 && dates[0] > dates[1]) return null;
  if (dates.length === 2) return { from: dates[0], to: dates[1], label: dates.join(" to ") };
  if (dates[0]) {
    if (/\b(?:from|since|after)\b/.test(prompt)) return { from: dates[0], to: today, label: dates[0] + " to " + today };
    return { from: dates[0], to: dates[0], label: dates[0] };
  }
  if (/\byesterday\b/.test(prompt)) return { from: "2026-12-13", to: "2026-12-13", label: "13 December 2026" };
  if (/\blast week\b/.test(prompt)) return { from: "2026-12-07", to: "2026-12-13", label: "7–13 December 2026" };
  if (/\b(?:today|this week)\b/.test(prompt)) return { from: today, to: today, label: "14 December 2026" };
  if (/\blast month\b/.test(prompt)) return { from: "2026-11-01", to: "2026-11-30", label: "November 2026" };
  if (/\bthis month\b/.test(prompt)) return { from: "2026-12-01", to: today, label: "1–14 December 2026" };
  return { from: "", to: "", label: "" };
}

const dateOf = (timestamp?: string) => timestamp?.slice(0, 10) ?? "";
const recordLink = (visit: AskVisit) => ({
  label: visit.purpose + " · " + visit.plate,
  href: reviewHref("gate", "work") + "#" + visit.reference,
});

function eventLabel(raw: string | undefined, fallback: string | undefined, date?: string) {
  if (raw && Number.isFinite(Date.parse(raw))) {
    const point = new Date(raw);
    return calendar.format(point) + " · " + clock.format(point);
  }
  return fallback ? [date, fallback].filter(Boolean).join(" · ") : "—";
}

function turnaround(visit: AskVisit) {
  if (!visit.arrivedAt || !visit.departedAt) return "—";
  const minutes = Math.floor((Date.parse(visit.departedAt) - Date.parse(visit.arrivedAt)) / 60_000);
  return Number.isFinite(minutes) && minutes >= 0 ? minutes + " min" : "—";
}

function evidenceLabel(visit: AskVisit) {
  if (visit.exception || visit.departureException) return "Exception recorded";
  if (visit.photoCount) return visit.photoCount + (visit.photoCount === 1 ? " arrival photo" : " arrival photos");
  return "No arrival photo available";
}

export function answerGateHistory(prompt: string, visits: AskVisit[]): AskReply {
  const period = promptDateRange(prompt);
  if (!period) return { text: "Enter a valid date or date range for the Gate history." };
  const reference = prompt.match(/\bg-[\da-z-]+\b/i)?.[0].toUpperCase();
  const plate = plateInPrompt(prompt);
  const gate = prompt.match(/\bgate\s+(\d+)\b/)?.[1];
  const departureOnly = /\bdepart(?:ed|ures?|ure time)|\b(?:leaving|left|gate out)\b/.test(prompt);
  const matches = visits.filter(visit => {
    const arrival = dateOf(visit.arrivedAt) || visit.date || "";
    const departure = dateOf(visit.departedAt) || (visit.departure ? arrival : "");
    const term = departureOnly ? departure : arrival;
    const actualGate = departureOnly ? visit.exitGate : visit.gate;
    return (!reference || visit.reference === reference)
      && (!plate || matchPlate(visit.plate, plate)) && (!departureOnly || !!departure)
      && (!gate || actualGate?.toLowerCase() === "gate " + gate)
      && (!period.from || term >= period.from && term <= period.to);
  }).sort((a, b) => (b.arrivedAt ?? b.date ?? "").localeCompare(a.arrivedAt ?? a.date ?? ""));
  if (!matches.length) return { text: "No matching recorded Gate visits were found for that request.", range: period.label || undefined };
  const rows = matches.slice(0, 25);
  return {
    text: matches.length > rows.length ? "Showing the latest 25 of " + matches.length + " matching Gate visits."
      : matches.length + (matches.length === 1 ? " Gate visit matches your request." : " Gate visits match your request."),
    range: period.label || undefined,
    tables: [{
      title: "Gate visit history", columns: ["Registration", "Activity", "Entry gate", "Arrival", "Exit gate", "Departure", "Turnaround", "Evidence", "Visit reference"],
      rows: rows.map(visit => [visit.plate, visit.purpose, visit.gate || "—",
        eventLabel(visit.arrivedAt, visit.arrival, visit.date), visit.exitGate || "—",
        eventLabel(visit.departedAt, visit.departure, visit.date), turnaround(visit), evidenceLabel(visit), visit.reference]),
    }],
    sourceLinks: rows.map(recordLink),
  };
}

export function answerGateExceptions(visits: AskVisit[]): AskReply {
  const flagged = visits.filter(visit => visit.exception || visit.departureException);
  if (!flagged.length) return { text: "No evidence exceptions appear in the saved review visits." };
  const rows = flagged.slice(0, 25);
  return {
    text: "These Gate visits have an evidence exception.",
    tables: [{
      title: "Gate evidence exceptions", columns: ["Registration", "Activity", "Arrival evidence exception", "Departure evidence exception", "Visit reference"],
      rows: rows.map(visit => [visit.plate, visit.purpose,
        redactAiCredentials(visit.exception ?? "—"), redactAiCredentials(visit.departureException ?? "—"), visit.reference]),
    }],
    sourceLinks: rows.map(recordLink),
  };
}

type Equipment = { id: string; label: string; physical: string; collection: string; reference?: string };
const equipmentNames: Record<string, string> = { "PL-014": "Roller", "CP-011": "Compacting plate" };

export function answerOperationalEquipment(prompt: string, visits: AskVisit[], gate: boolean): AskReply {
  const asset = equipmentInPrompt(prompt);
  const collectionOnly = /waiting|awaiting|pending/.test(prompt) && /collection|pick.up/.test(prompt);
  const closedOnly = /collected|collection history/.test(prompt);
  const presentOnly = /on.site|on site|physically present/.test(prompt);
  const period = promptDateRange(prompt);
  if (!period) return { text: "Enter a valid date or date range for the equipment records." };
  const equipment = new Map<string, Equipment>(reviewEquipmentLifecycle.filter(row => !period.to || dateOf(row.startedAt) <= period.to)
    .map(row => [row.asset, { id: row.asset, label: equipmentNames[row.asset], physical: "On site",
      collection: row.offHireAt && (!period.to || dateOf(row.offHireAt) <= period.to) ? "Awaiting collection" : "Collection unconfirmed" }]));
  const relevant = visits.filter(visit => !period.to || (dateOf(visit.arrivedAt) || visit.date || "") <= period.to);
  for (const visit of relevant.slice().sort((a, b) => (a.arrivedAt ?? "").localeCompare(b.arrivedAt ?? ""))) {
    const arrivedId = visit.assetId?.toUpperCase();
    const collectedId = visit.departureAssetId?.toUpperCase() ?? arrivedId;
    const departed = visit.departure && (!period.to || dateOf(visit.departedAt) <= period.to);
    const id = visit.activity === "equipment-collection" && departed ? collectedId : arrivedId;
    if (!id || visit.activity !== "equipment-collection" && visit.activity !== "equipment-delivery") continue;
    const known = equipment.get(id);
    equipment.set(id, {
      id, label: known?.label ?? visit.purpose, reference: visit.reference,
      physical: visit.activity === "equipment-collection" && departed
        ? visit.departureException ? "Collection unverified" : "Collected" : "On site",
      collection: visit.activity === "equipment-collection"
        ? departed ? visit.departureException ? "Departed with evidence exception" : "Departure recorded" : "Collection visit open"
        : known?.collection ?? "Collection unconfirmed",
    });
    if (departed && arrivedId && arrivedId !== id && !equipment.has(arrivedId)) {
      equipment.set(arrivedId, { id: arrivedId, label: visit.purpose, physical: "Collection unconfirmed", collection: "Different identifier recorded on departure", reference: visit.reference });
    }
  }
  const rows = [...equipment.values()].filter(row => (!asset || row.id === asset)
    && (!collectionOnly || row.collection === "Awaiting collection" || row.collection === "Collection visit open")
    && (!closedOnly || row.physical === "Collected") && (!presentOnly || row.physical === "On site"));
  if (!rows.length) return { text: "No matching equipment records are available in this review.", range: period.label || undefined };
  return {
    text: "Equipment status comes from the recorded arrival, collection and departure.",
    range: period.label || undefined,
    tables: [{ title: "Equipment activity", columns: ["Equipment", "Physical status", "Collection status", "Equipment ID", "Gate visit"],
      rows: rows.map(row => [row.label, row.physical, row.collection, row.id, row.reference ?? "—"]) }],
    ...(gate ? { sourceLinks: relevant.filter(visit => rows.some(row => row.reference === visit.reference)).map(recordLink) }
      : { sources: rows.map(row => row.id), sourceLabels: Object.fromEntries(rows.map(row => [row.id, row.label])) }),
  };
}
