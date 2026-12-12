"use client";

import { useMemo } from "react";
import { getAdminReviewSnapshot, ownerMetrics, useAdminReview, type AdminReviewState } from "./admin-review-data";
import {
  filteredEvents, getAiCommercialSnapshot, infrastructureSummary, sumAiUsage, useAiCommercial, type AiCommercialState,
} from "./ai-commercial-data";
import { oversightIncidents } from "./ai-oversight-data";
import { readAskDemo } from "./ask-engine";
import {
  allocationGroups, getAllocationTotals, getReviewAllocationSnapshot, useAllocationReview,
  type AllocationGroup, type AllocationReviewState,
} from "./bulk-allocation-data";
import {
  reviewCollectionWindows, reviewEquipmentLifecycle, reviewEquipmentRepairEvents, reviewInvoiceTiming, reviewOrderEntries,
} from "./daily-intelligence-supplements";
import { getReviewGateVisits, useReviewGateVisits, type ReviewGateVisit } from "./manual-gate-data";
import { getReviewVisitorSummaries, useReviewVisitorSummaries, type ReviewVisitorSummary } from "./review-visitor-data";
import { reviewHref, reviewRoles, type ReviewRole, type ReviewView } from "./review-navigation";

export const dailyIntelligenceDate = "2026-12-14";
export const dailyIntelligenceDates = [dailyIntelligenceDate, "2026-12-13", "2026-12-12", "2026-12-11"] as const;
const mainProject = { id: "alderbank-works", label: "Alderbank Works" };
const capstoneId = "capstone-vistry";
const allProjects = { id: "all", label: "All authorised projects" };
const dayStart = /^\d{4}-\d{2}-\d{2}$/;

export type DailyIntelligenceScope = "role" | "personal";
export type DailyIntelligenceEvidence = { id: string; reference: string; label: string; href: string; date?: string; projectName?: string };
export type DailyIntelligenceMetric = {
  id: string; label: string; value: number | null;
  unit: "count" | "minutes" | "currency-minor" | "percent" | "quantity" | "credits-minor";
  quantityUnit?: string; detail?: string;
};
export type DailyIntelligenceFinding = {
  id: string; title: string; detail: string; value?: number; tone: "neutral" | "warning" | "negative";
  evidence: DailyIntelligenceEvidence[]; limitation?: string;
};
export type DailyIntelligenceAction = { id: string; label: string; href: string; count: number; evidence: DailyIntelligenceEvidence[] };
export type DailyIntelligenceSuggestion = { id: string; prompt: string; context: string; count: number; evidence?: DailyIntelligenceEvidence[] };
export type DailyIntelligenceSources = {
  gateVisits: readonly ReviewGateVisit[]; visitorVisits: readonly ReviewVisitorSummary[]; allocation: AllocationReviewState; admin: AdminReviewState; commercial: AiCommercialState;
};
export type DailyIntelligenceReport = {
  key: string; version: string; date: string; role: ReviewRole; scope: DailyIntelligenceScope; title: string;
  projectId?: string; projectName?: string; metrics: DailyIntelligenceMetric[]; findings: DailyIntelligenceFinding[];
  actions: DailyIntelligenceAction[]; records: DailyIntelligenceEvidence[]; suggestions: DailyIntelligenceSuggestion[];
  hasData: boolean; interpretation: string[];
};
export type DailyIntelligenceInput = { role: ReviewRole; date?: string; scope?: DailyIntelligenceScope; projectId?: string };

type ReportBody = Pick<DailyIntelligenceReport, "metrics" | "findings" | "actions" | "records" | "suggestions" | "hasData">;
type Context = {
  role: ReviewRole; date: string; scope: DailyIntelligenceScope; project: string; actor: string;
  href: (view?: ReviewView) => string; sources: DailyIntelligenceSources;
};

export function useDailyIntelligenceSources(): DailyIntelligenceSources {
  const gateVisits = useReviewGateVisits();
  const visitorVisits = useReviewVisitorSummaries();
  const allocation = useAllocationReview();
  const admin = useAdminReview();
  const commercial = useAiCommercial();
  return useMemo(() => ({ gateVisits, visitorVisits, allocation, admin, commercial }), [gateVisits, visitorVisits, allocation, admin, commercial]);
}

export function getDailyIntelligenceSources(): DailyIntelligenceSources {
  return { gateVisits: getReviewGateVisits(), visitorVisits: getReviewVisitorSummaries(), allocation: getReviewAllocationSnapshot(), admin: getAdminReviewSnapshot(), commercial: getAiCommercialSnapshot() };
}

function reportingProjectId(id: string) {
  if (id === "alderbank") return mainProject.id;
  if (id === "capstone") return capstoneId;
  return id;
}
export function dailyIntelligenceProjects(sources: DailyIntelligenceSources, role: ReviewRole) {
  if (role === "owner") return [];
  if (role !== "company") return [mainProject];
  return [allProjects, ...sources.admin.projects.map(project => ({ id: reportingProjectId(project.id), label: project.name }))];
}

const londonDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const onDate = (stamp: string | null | undefined) => stamp && Number.isFinite(Date.parse(stamp)) ? londonDate.format(new Date(stamp)) : null;
const beforeOrOn = (stamp: string | null | undefined, date: string) => (onDate(stamp) ?? "9999-99-99") <= date;
const elapsedMinutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;
const asMinutes = (value: number) => Math.round(value * 10) / 10;
const amountMinor = (pounds: number) => Math.round(pounds * 100);
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const units = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const seenEvidence = (evidence: DailyIntelligenceEvidence[]) => [...new Map(evidence.map(row => [row.id, row])).values()];
const plural = (n: number, single: string, multiple = single + "s") => n + " " + (n === 1 ? single : multiple);

function metric(id: string, label: string, value: number | null, unit: DailyIntelligenceMetric["unit"] = "count", detail?: string, quantityUnit?: string): DailyIntelligenceMetric {
  return { id, label, value, unit, detail, quantityUnit };
}
function evidence(id: string, reference: string, label: string, href: string, date?: string, projectName?: string): DailyIntelligenceEvidence {
  return { id, reference, label, href, date, projectName };
}
function empty(): ReportBody {
  return { metrics: [], findings: [], actions: [], records: [], suggestions: [], hasData: false };
}
function finding(body: ReportBody, id: string, title: string, detail: string, records: DailyIntelligenceEvidence[],
  tone: DailyIntelligenceFinding["tone"] = "warning", value?: number, limitation?: string) {
  body.findings.push({ id, title, detail, value, tone, evidence: seenEvidence(records), limitation });
}
function action(body: ReportBody, id: string, label: string, records: DailyIntelligenceEvidence[], href?: string) {
  if (records.length) body.actions.push({ id, label, href: href ?? records[0].href, count: records.length, evidence: seenEvidence(records) });
}
function suggestion(body: ReportBody, id: string, prompt: string, context: string, count: number, records?: DailyIntelligenceEvidence[]) {
  if (count > 0) body.suggestions.push({ id, prompt, context, count, evidence: records ? seenEvidence(records) : undefined });
}

function visitRef(context: Context, row: ReviewGateVisit): DailyIntelligenceEvidence {
  const href = context.role === "gate" ? context.href() + "#" + row.reference : context.href();
  return evidence("visit-" + row.reference, row.reference, row.purpose + " · " + row.plate, href, onDate(row.arrivedAt) ?? undefined, mainProject.label);
}
function groupRef(context: Context, group: AllocationGroup) {
  const href = context.role === "gate" ? context.href("allocations") + "&group=" + group.id
    : context.role === "site" ? context.href() + "&group=" + group.id + "#" + group.reference : context.href();
  return evidence("group-" + group.id, group.reference, group.material, href, group.date, mainProject.label);
}
function equipmentRef(context: Context, asset: string, date?: string) {
  return evidence("equipment-" + asset, asset, "Equipment record", context.href(), date, mainProject.label);
}
function loadPlansAsOf(allocation: AllocationReviewState, date: string): AllocationReviewState {
  const published: AllocationReviewState["published"] = {};
  for (const row of allocation.history) {
    if (beforeOrOn(row.confirmedAt, date) && row.version > (published[row.groupId]?.version ?? 0)) published[row.groupId] = row;
  }
  return { ...allocation, published };
}
function duplicateCandidates(visits: ReviewGateVisit[]) {
  const recent = new Map<string, ReviewGateVisit>();
  const pairs: [ReviewGateVisit, ReviewGateVisit][] = [];
  for (const visit of visits.toSorted((a, b) => Date.parse(a.arrivedAt) - Date.parse(b.arrivedAt))) {
    const signature = [visit.plate.toUpperCase().replace(/[^A-Z0-9]/g, ""), visit.gate.trim().toLowerCase(), visit.activity].join(":");
    const previous = recent.get(signature);
    if (previous && elapsedMinutes(previous.arrivedAt, visit.arrivedAt) <= 5
      && (!previous.departedAt || previous.departedAt >= visit.arrivedAt)) pairs.push([previous, visit]);
    recent.set(signature, visit);
  }
  return pairs;
}

function gateData(context: Context) {
  const { date, actor, scope, sources } = context;
  const visits = sources.gateVisits.filter(visit => beforeOrOn(visit.arrivedAt, date));
  const personally = (value: string | undefined) => scope === "role" || value === actor;
  const arrivals = visits.filter(row => onDate(row.arrivedAt) === date && personally(row.arrivalActor));
  const departures = visits.filter(row => onDate(row.departedAt) === date && personally(row.departureActor));
  const pending = visits.filter(row => !beforeOrOn(row.departedAt, date) && personally(row.arrivalActor));
  const incomplete = visits.filter(row => Boolean(row.exception && personally(row.arrivalActor) || row.departureException && personally(row.departureActor))
    && (onDate(row.arrivedAt) === date || onDate(row.departedAt) === date || !beforeOrOn(row.departedAt, date)));
  const visitors = sources.visitorVisits.filter(row => onDate(row.registeredAt) === date && personally(row.recordedBy));
  const currentVisitors = sources.visitorVisits.filter(row => beforeOrOn(row.registeredAt, date) && !beforeOrOn(row.departedAt, date));
  const equipment = [...new Map([...arrivals, ...departures]
    .filter(row => row.activity === "equipment-delivery" || row.activity === "equipment-collection").map(row => [row.id, row])).values()];
  return { arrivals, departures, pending, incomplete, visitors, currentVisitors, equipment };
}

function gateReport(context: Context) {
  const body = empty();
  const { date, scope, sources } = context;
  const { arrivals, departures, pending, incomplete, visitors, equipment } = gateData(context);
  const deliveries = arrivals.filter(visit => visit.activity === "material-delivery");
  const turnout = departures.map(row => ({ row, minutes: elapsedMinutes(row.arrivedAt, row.departedAt ?? "") }))
    .filter(row => Number.isFinite(row.minutes) && row.minutes >= 0);
  const over60 = turnout.filter(row => row.minutes > 60);
  const duplicates = duplicateCandidates(arrivals);
  const refs = (rows: ReviewGateVisit[]) => rows.map(row => visitRef(context, row));
  const groups = allocationGroups.filter(group => group.date === date);
  const allocation = loadPlansAsOf(sources.allocation, date);
  const arrivalsByAllocation = new Set(sources.gateVisits.filter(row => beforeOrOn(row.arrivedAt, date)).map(row => row.allocation?.reference));
  const confirmedForDate = { ...allocation, arrivals: allocation.arrivals.filter(row => arrivalsByAllocation.has(row.reference)) };
  const typeOne = groups.find(group => group.material === "MOT Type 1" && group.unit === "loads");
  const approvedTypeOne = typeOne ? getAllocationTotals(confirmedForDate, typeOne).remaining : 0;
  const openTitle = scope === "personal" ? "My recorded visits still on site" : "Vehicles currently on site";
  const personalWork = [...arrivals, ...departures, ...pending, ...incomplete];
  body.hasData = personalWork.length > 0 || visitors.length > 0 || (scope === "role" && groups.length > 0);
  body.metrics.push(
    metric("material-deliveries", "Deliveries recorded", deliveries.length),
    metric("arrivals", "Vehicle arrivals", arrivals.length),
    metric("departures", "Vehicle departures", departures.length),
    metric("onsite-vehicles", openTitle, pending.length, "count", "No departure recorded as of the selected date"),
    metric("visitors-registered", "Visitors registered", visitors.length),
    metric("equipment-movements", "Equipment movements", equipment.length, "count", "Distinct equipment delivery or collection visits"),
    metric("incomplete-visits", "Incomplete records", incomplete.length, "count", "Flagged evidence exceptions"),
    metric("outstanding-actions", "Outstanding gate follow-ups", new Set([...pending, ...incomplete].map(row => row.id)).size, "count", "Distinct open or evidence-flagged visits"),
    metric("average-turnaround", "Average turnaround", turnout.length ? asMinutes(turnout.reduce((sum, row) => sum + row.minutes, 0) / turnout.length) : null,
      "minutes", turnout.length ? plural(turnout.length, "completed visit") : "No matched arrival and departure records"),
  );
  const visitorRefs = visitors.map(row => evidence(row.id, row.id, "Visitor registration", context.href("overview") + "#visitor-report-sources", date, mainProject.label));
  body.records = seenEvidence([...refs(personalWork), ...visitorRefs]);
  if (pending.length) {
    const supporting = refs(pending);
    finding(body, "open-visits", openTitle, plural(pending.length, "visit") + " with no recorded departure as of the selected date.", supporting,
      "warning", pending.length, "Current physical presence still needs to be verified.");
    action(body, "check-visits", "Review open gate visits", supporting, context.href());
    suggestion(body, "gate-onsite-vehicles", "Which vehicles are on site?", plural(pending.length, "open vehicle visit"), pending.length, supporting);
  }
  if (incomplete.length) {
    const supporting = refs(incomplete);
    finding(body, "missing-gate-evidence", "Incomplete gate evidence", plural(incomplete.length, "visit") + " with an evidence exception.", supporting, "warning", incomplete.length);
    action(body, "follow-up-evidence", "Review incomplete gate records", supporting);
    suggestion(body, "gate-incomplete-visits", "Are any gate records incomplete?", plural(incomplete.length, "flagged gate record"), incomplete.length, supporting);
  }
  if (over60.length) {
    const longest = Math.max(...over60.map(row => row.minutes));
    finding(body, "long-turnaround", "Long vehicle turnaround", plural(over60.length, "completed visit") + " exceeded the 60-minute review threshold. Longest: "
      + asMinutes(longest) + " minutes.", refs(over60.map(row => row.row)), "warning", over60.length,
      "The threshold is a review rule. Arrival and departure times alone do not explain the delay.");
  }
  if (duplicates.length) {
    finding(body, "possible-duplicates", "Possible duplicate gate entries", plural(duplicates.length, "pair") + " shares registration, gate and activity within five minutes.",
      refs(duplicates.flat()), "warning", duplicates.length, "Check the underlying visits before concluding that either record is a duplicate.");
  }
  if (scope === "role" && typeOne && approvedTypeOne > 0) {
    suggestion(body, "gate-type-one-destination", "Where should the next Type 1 go?",
      units.format(approvedTypeOne) + " MOT Type 1 loads with approved routing remaining", approvedTypeOne, [groupRef(context, typeOne)]);
  }
  return body;
}

function equipmentAsOf(date: string) {
  const known = reviewEquipmentLifecycle.filter(row => beforeOrOn(row.startedAt, date));
  return {
    known,
    active: known.filter(row => !beforeOrOn(row.offHireAt, date) && !beforeOrOn(row.collectedAt, date)),
    pending: known.filter(row => beforeOrOn(row.offHireAt, date) && !beforeOrOn(row.collectedAt, date)),
  };
}

function siteReport(context: Context) {
  const body = empty();
  const { date, scope, sources, actor } = context;
  const personal = scope === "personal";
  const groups = allocationGroups.filter(group => group.date === date);
  const publications = sources.allocation.history.filter(row => onDate(row.confirmedAt) === date && (!personal || row.confirmedBy === actor));
  const publishedRefs = seenEvidence(publications.flatMap(row => {
    const group = allocationGroups.find(candidate => candidate.id === row.groupId);
    return group ? [groupRef(context, group)] : [];
  }));
  body.hasData = publications.length > 0;
  body.metrics.push(metric("routing-publications", "Routing versions published", publications.length));
  body.records.push(...publishedRefs);
  if (personal) {
    if (publishedRefs.length) finding(body, "routing-published", "Routing published", plural(publications.length, "confirmed routing version") + " recorded.",
      publishedRefs, "neutral", publications.length);
    return body;
  }

  const allocation = loadPlansAsOf(sources.allocation, date);
  const missing = groups.filter(group => getAllocationTotals(allocation, group).allocated === 0);
  const partial = groups.filter(group => {
    const totals = getAllocationTotals(allocation, group);
    return totals.allocated > 0 && totals.unallocated > 0;
  });
  const gate = gateData(context);
  const equipment = equipmentAsOf(date);
  const knownRepairs = reviewEquipmentRepairEvents.filter(repair => repair.date <= date);
  const repeatRepairs = [...Map.groupBy(knownRepairs, repair => repair.asset)].filter(([, rows]) => rows.length > 1 && rows.some(row => row.date === date));
  body.hasData ||= groups.length > 0 || gate.arrivals.length > 0 || gate.departures.length > 0 || gate.pending.length > 0 || equipment.known.length > 0;
  body.metrics.push(
    metric("expected-activities", "Expected activity groups", groups.length),
    metric("actual-arrivals", "Actual arrivals", gate.arrivals.length),
    metric("departures", "Departures", gate.departures.length),
    metric("missing-routing", "Activities missing instructions", missing.length),
    metric("partial-routing", "Partial location allocations", partial.length),
    metric("onsite-vehicles", "Vehicles on site", gate.pending.length),
    metric("onsite-visitors", "Visitors on site", gate.currentVisitors.length),
    metric("equipment-pending", "Equipment awaiting collection", equipment.pending.length),
    metric("gate-exceptions", "Gate evidence exceptions", gate.incomplete.length),
  );
  for (const [unit, rows] of Map.groupBy(groups, row => row.unit)) {
    body.metrics.push(metric("expected-" + unit, "Expected " + unit, rows.reduce((sum, row) => sum + row.quantity, 0), "quantity", "Scheduled group quantities", unit));
  }
  body.records.push(...groups.map(group => groupRef(context, group)), ...gate.arrivals.map(row => visitRef(context, row)),
    ...equipment.pending.map(row => equipmentRef(context, row.asset, onDate(row.offHireAt) ?? undefined)));
  if (missing.length) {
    const supporting = missing.map(group => groupRef(context, group));
    finding(body, "routing-gaps", "Scheduled groups without published instructions", plural(missing.length, "activity group") + " without approved location or marshal instructions.",
      supporting, "warning", missing.length);
    action(body, "publish-locations", "Review and publish routing", supporting, context.href());
    suggestion(body, "site-location-gap", "How many activities still need a location?", plural(missing.length + partial.length, "activity group") + " with location or allocation outstanding", missing.length + partial.length,
      [...supporting, ...partial.map(group => groupRef(context, group))]);
  } else if (partial.length) {
    suggestion(body, "site-location-gap", "How many activities still need a location?", plural(partial.length, "partially allocated group"), partial.length, partial.map(group => groupRef(context, group)));
  }
  if (partial.length) {
    const supporting = partial.map(group => groupRef(context, group));
    finding(body, "partial-routing", "Partial location allocations", plural(partial.length, "activity group") + " with remaining quantity without an approved location.",
      supporting, "warning", partial.length, "Quantities are kept in each scheduled unit.");
    action(body, "finish-routing", "Review remaining allocation", supporting);
  }
  if (gate.pending.length) suggestion(body, "site-onsite-vehicles", "Which vehicles are on site?", plural(gate.pending.length, "open vehicle visit"), gate.pending.length, gate.pending.map(row => visitRef(context, row)));
  if (gate.incomplete.length) {
    const supporting = gate.incomplete.map(row => visitRef(context, row));
    finding(body, "site-gate-evidence", "Gate evidence exceptions", plural(gate.incomplete.length, "visit") + " flagged for evidence review.",
      supporting, "warning", gate.incomplete.length);
    action(body, "site-evidence-follow-up", "Review evidence exceptions", supporting);
  }
  if (equipment.pending.length) {
    const supporting = equipment.pending.map(row => equipmentRef(context, row.asset, onDate(row.offHireAt) ?? undefined));
    finding(body, "site-collections", "Equipment awaiting collection", plural(equipment.pending.length, "off-hired asset") + " without confirmed collection.",
      supporting, "warning", equipment.pending.length, "Hire status and physical collection are separate records.");
    action(body, "review-equipment", "Review equipment collections", supporting);
    suggestion(body, "site-collections", "Which assets are off-hired and awaiting collection?", plural(equipment.pending.length, "off-hired asset") + " awaiting collection", equipment.pending.length, supporting);
  }
  for (const [asset, rows] of repeatRepairs) {
    finding(body, "repeated-repairs-" + asset, "Repeated recorded repairs", asset + " has " + plural(rows.length, "dated repair record") + ".",
      rows.map(row => evidence(row.id, asset, "Equipment repair", context.href(), row.date, mainProject.label)), "warning", rows.length,
      "The records establish event frequency. Repair cause and cost are unconfirmed.");
  }
  return body;
}

function asMoney(value: string) {
  const match = value.match(/^([+-]?)£([\d,]+)(?:\.(\d\d))?$/);
  return match ? (match[1] === "-" ? -1 : 1) * (Number(match[2].replaceAll(",", "")) * 100 + Number(match[3] ?? 0)) : null;
}
function asQuantity(value: string) {
  const match = value.match(/^(\d[\d,]*(?:\.\d+)?) t$/);
  return match ? Number(match[1].replaceAll(",", "")) : null;
}
function reconciliation(context: Context) {
  const row = readAskDemo.finance()[0];
  if (!row) return null;
  const [order, receipt, invoice, orderedQty, receivedQty, invoicedQty, unitRate, ordered, received, invoiced] = row;
  const date = reviewInvoiceTiming.primary.date;
  const cash = [asMoney(ordered), asMoney(received), asMoney(invoiced)];
  const purchaseHref = context.role === "procurement" ? context.href() + "#accepted-order-records" : context.href();
  const financeHref = context.role === "finance" ? context.href() + "#three-way-match" : context.href();
  return {
    order, receipt, invoice, date, orderedQty: asQuantity(orderedQty), receivedQty: asQuantity(receivedQty), invoicedQty: asQuantity(invoicedQty),
    ordered: cash[0], received: cash[1], invoiced: cash[2], unitRate: asMoney(unitRate.replace(/\/t$/, "")),
    paid: reviewInvoiceTiming.primary.paymentMinor,
    records: [
      evidence("order-" + order, order, orderedQty + " purchase order", context.role === "finance" ? financeHref : purchaseHref, date, mainProject.label),
      evidence("receipt-" + receipt, receipt, receivedQty + " accepted goods receipts", context.role === "finance" ? financeHref : purchaseHref, date, mainProject.label),
      evidence("invoice-" + invoice, invoice, "Supplier invoice for " + invoicedQty, financeHref, date, mainProject.label),
    ],
  };
}

function supplierCollections(context: Context) {
  return reviewCollectionWindows.flatMap(window => {
    const visit = context.sources.gateVisits.find(row => row.id === window.visit && beforeOrOn(row.departedAt, context.date));
    if (!visit?.departedAt) return [];
    const interval = elapsedMinutes(window.offHire, visit.departedAt);
    const delay = elapsedMinutes(window.due, visit.departedAt);
    if (interval < 0 || !Number.isFinite(interval) || !Number.isFinite(delay)) return [];
    return [{ ...window, visit, interval, delay }];
  });
}

function procurementReport(context: Context) {
  const body = empty();
  const { date, actor, scope } = context;
  const personal = scope === "personal";
  const created = reviewOrderEntries.filter(row => row.date === date && (!personal || row.actor === actor));
  const createdRefs = created.map(order => {
    const group = allocationGroups.find(activity => activity.reference === order.reference);
    const label = group ? group.material + " · " + group.supplier : "Purchase order entered";
    return evidence("order-" + order.reference, order.reference, label, context.href(), order.date, mainProject.label);
  });
  body.metrics.push(metric("orders-created", "Orders created", created.length));
  body.records.push(...createdRefs);
  body.hasData = created.length > 0;
  if (personal) return body;

  const posted = reconciliation(context);
  const matching = posted && posted.date <= date ? posted : null;
  const outstanding = matching?.orderedQty != null && matching.receivedQty != null ? Math.max(0, matching.orderedQty - matching.receivedQty) : null;
  const groups = allocationGroups.filter(group => group.date <= date && !matching?.records.some(row => row.reference === group.reference));
  const equipment = equipmentAsOf(date);
  const collections = supplierCollections(context);
  const late = collections.filter(row => row.delay > 0);
  body.hasData ||= matching !== null || groups.length > 0 || collections.length > 0 || equipment.known.length > 0;
  body.metrics.push(
    metric("ordered-quantity", "Ordered quantity · matched records", matching?.orderedQty ?? null, "quantity", matching?.order, "tonnes"),
    metric("approved-quantity", "Accepted quantity · matched records", matching?.receivedQty ?? null, "quantity", matching?.receipt, "tonnes"),
    metric("outstanding-quantity", "Outstanding · matched records", outstanding, "quantity", matching?.order, "tonnes"),
    metric("unknown-delivery-balances", "Schedules without a verified receipt balance", groups.length, "count", "Gate arrivals do not establish an accepted quantity"),
    metric("active-hire", "Active hire agreements", new Set(equipment.active.map(row => row.hire)).size),
    metric("equipment-pending", "Equipment awaiting collection", equipment.pending.length),
    metric("collection-interval", "Average off-hire to collection", collections.length ? asMinutes(collections.reduce((sum, row) => sum + row.interval, 0) / collections.length) : null,
      "minutes", collections.length ? plural(collections.length, "recorded supplier collection") : "No matched timestamps"),
    metric("supplier-collection-delays", "Late supplier collections", late.length, "count", "Measured against recorded collection windows"),
    metric("order-discrepancies", "Order discrepancies", outstanding === null ? null : Number(outstanding > 0), "count", "Matched records only"),
  );
  body.records.push(...(matching?.records.slice(0, 2) ?? []), ...groups.map(group => groupRef(context, group)),
    ...equipment.pending.map(row => equipmentRef(context, row.asset)),
    ...collections.map(row => visitRef(context, row.visit)));
  if (matching && outstanding) {
    const supporting = matching.records.slice(0, 2);
    finding(body, "quantity-discrepancy", "Ordered quantity exceeds accepted quantity", units.format(outstanding) + " tonnes remain outstanding on " + matching.order + ".",
      supporting, "warning", 1, "Balances for the remaining schedules require approved receipt records.");
    action(body, "check-order-balance", "Review order and receipt balance", supporting);
    suggestion(body, "procurement-delivery-balance", "What remains outstanding on purchase orders?", units.format(outstanding) + " tonnes outstanding on " + matching.order, outstanding, supporting);
  }
  if (late.length) {
    const supporting = late.map(row => visitRef(context, row.visit));
    const maxDelay = Math.max(...late.map(row => row.delay));
    finding(body, "supplier-lateness", late.length > 1 ? "Repeated late collections" : "Late supplier collection",
      plural(late.length, "recorded collection") + " exceeded its agreed window. Largest delay: " + asMinutes(maxDelay) + " minutes.",
      supporting, "warning", late.length, "The observed timing uses matched timestamps. The cause of the delay remains unverified.");
    action(body, "review-supplier-windows", "Review recorded collection windows", supporting);
    suggestion(body, "procurement-supplier-punctuality", "Which suppliers were late?", plural(late.length, "collection") + " after the recorded window", late.length, supporting);
  }
  if (equipment.pending.length) {
    const supporting = equipment.pending.map(row => equipmentRef(context, row.asset));
    action(body, "procurement-collection-follow-up", "Review equipment awaiting collection", supporting);
    suggestion(body, "procurement-collections", "Which assets are off-hired and awaiting collection?", plural(equipment.pending.length, "asset") + " awaiting collection", equipment.pending.length, supporting);
  }
  return body;
}

function financeReport(context: Context) {
  const body = empty();
  const { date, scope, actor } = context;
  const posted = reconciliation(context);
  const row = posted && posted.date === date && (scope === "role" || reviewInvoiceTiming.primary.recordedBy === actor) ? posted : null;
  if (scope === "personal") {
    body.metrics.push(metric("reconciliation-recorded", "Reconciliation records worked", row ? 1 : 0));
    body.records.push(...(row?.records ?? []));
    body.hasData = row !== null;
    if (row && row.paid === null) {
      body.metrics.push(metric("personal-unconfirmed-payment", "Payment status unconfirmed", 1));
      action(body, "review-my-invoice", "Review my invoice reconciliation", [row.records[2]]);
    }
    return body;
  }
  const repairs = reviewEquipmentRepairEvents.filter(record => record.date === date);
  const equipment = equipmentAsOf(date);
  const variance = row?.invoiced != null && row.received != null ? row.invoiced - row.received : null;
  const liabilities = row?.invoiced != null && row.paid != null ? Math.max(0, row.invoiced - row.paid) : null;
  const repairCost = repairs.length && repairs.every(repair => repair.invoiceMinor !== null)
    ? repairs.reduce((sum, repair) => sum + (repair.invoiceMinor ?? 0), 0) : null;
  body.hasData = row !== null || repairs.length > 0 || equipment.known.length > 0;
  body.metrics.push(
    metric("ordered-value", "Ordered value", row?.ordered ?? null, "currency-minor", "Excluding VAT"),
    metric("received-value", "Accepted receipt value", row?.received ?? null, "currency-minor", "Excluding VAT"),
    metric("invoiced-value", "Invoiced value", row?.invoiced ?? null, "currency-minor", "Excluding VAT"),
    metric("hire-liabilities", "Estimated hire liabilities", null, "currency-minor", "Applicable hire terms are missing"),
    metric("paid-value", "Paid amount", row?.paid ?? null, "currency-minor", row && row.paid === null ? "Payment status unconfirmed" : undefined),
    metric("outstanding-liabilities", "Outstanding liabilities", liabilities, "currency-minor", "Requires invoice and verified payment balance"),
    metric("repair-expenditure", "Repair expenditure", repairCost, "currency-minor", "No authorised repair invoice amount"),
    metric("invoice-discrepancies", "Invoice discrepancies", variance === null ? null : Number(variance !== 0)),
    metric("reconciliation-records", "Reconciliation records", row ? 1 : 0),
  );
  body.records.push(...(row?.records ?? []), ...repairs.map(repair => evidence(repair.id, repair.asset, "Repair amount unavailable", context.href(), repair.date, mainProject.label)));
  if (row && variance !== null && variance !== 0) {
    const qtyDifference = row.invoicedQty != null && row.receivedQty != null ? row.invoicedQty - row.receivedQty : null;
    const quantityAtRecordedRate = qtyDifference !== null && row.unitRate !== null && Math.round(qtyDifference * row.unitRate) === variance;
    const quantityDetail = qtyDifference === null ? "" : " and " + units.format(qtyDifference) + " tonnes"
      + (quantityAtRecordedRate && row.unitRate !== null ? " at " + money.format(row.unitRate / 100) + "/t" : "");
    finding(body, "invoice-discrepancy", "Invoice and approved receipt differ", row.invoice + " differs from accepted receipts by " + money.format(variance / 100)
      + quantityDetail + ".", row.records, "negative", 1,
      "Payment and financial loss remain unconfirmed. Review the source records.");
    action(body, "review-invoice-match", "Open invoice reconciliation", [row.records[2]]);
    suggestion(body, "finance-reconcile-now", "Which invoice has a discrepancy?", row.invoice + " differs from approved receipts by " + money.format(Math.abs(variance) / 100), 1, row.records);
  }
  if (row && row.paid === null) {
    finding(body, "payment-unconfirmed", "Payment status unconfirmed", "No verified payment amount is linked to " + row.invoice + ".",
      [row.records[2]], "warning", 1);
    action(body, "verify-payment", "Review invoice payment status", [row.records[2]]);
    suggestion(body, "finance-unpaid-invoices", "What supplier payments are recorded?", "Payment not recorded for " + row.invoice, 1, [row.records[2]]);
  }
  const pending = equipment.pending.map(asset => equipmentRef(context, asset.asset));
  body.records.push(...pending);
  return body;
}

function companyReport(context: Context) {
  const body = empty();
  const { date, scope, sources, actor, project } = context;
  const includesPrimary = project === allProjects.id || project === mainProject.id;
  const includesCapstone = project === allProjects.id || project === capstoneId;
  const adminEvents = sources.admin.events.filter(row => row.actor === actor && (row.reviewDate ?? onDate(row.at)) === date
    && (project === allProjects.id || (row.project && reportingProjectId(row.project) === project)));
  const adminRecords = adminEvents.map(row => evidence(row.id, row.resultRef ?? row.id, "Company administration action",
    context.href(), date));
  body.metrics.push(metric("company-admin-actions", "Administration actions recorded", adminEvents.length));
  body.records.push(...adminRecords);
  body.hasData = adminEvents.length > 0;
  if (scope === "personal") {
    if (adminEvents.length) finding(body, "company-own-activity", "Company administration recorded", plural(adminEvents.length, "authorised action") + " recorded.",
      adminRecords, "neutral", adminEvents.length);
    return body;
  }
  const posted = includesPrimary ? reconciliation(context) : null;
  const primary = posted?.date === date ? posted : null;
  const capstone = includesCapstone && date === reviewInvoiceTiming.capstone.date
    && sources.admin.projects.some(row => reportingProjectId(row.id) === capstoneId) ? reviewInvoiceTiming.capstone.invoicedMinor : null;
  const capstoneRef = evidence("company-project-capstone", "Capstone Vistry", "Recorded invoice total", context.href(), date, "Capstone Vistry");
  const recordedInvoice = capstone !== null || primary?.invoiced != null ? (capstone ?? 0) + (primary?.invoiced ?? 0) : null;
  const knownVariance = primary?.invoiced != null && primary.received != null ? primary.invoiced - primary.received : null;
  const gate = includesPrimary ? gateData(context) : null;
  const equipment = includesPrimary ? equipmentAsOf(date) : null;
  const delayed = includesPrimary ? supplierCollections(context).filter(row => row.delay > 0) : [];
  const projectsWithInvoicedValues = Number(primary?.invoiced != null) + Number(capstone !== null);
  const knownOperations = Boolean(gate && (gate.arrivals.length || gate.departures.length || gate.pending.length));
  body.hasData ||= knownOperations || delayed.length > 0 || recordedInvoice !== null || Boolean(equipment?.known.length);
  body.metrics.push(
    metric("company-project-count", "Authorised registered projects", date === dailyIntelligenceDate
      ? (project === allProjects.id ? sources.admin.projects.length : 1) : null, "count", "Current company register"),
    metric("projects-with-invoices", "Projects with recorded invoice values", projectsWithInvoicedValues),
    metric("company-invoice-value", "Recorded project expenditure · invoices", recordedInvoice, "currency-minor", "Excluding VAT; recorded invoice value"),
    metric("company-accepted-value", "Approved receipt value", primary?.received ?? null, "currency-minor", "Available source: Alderbank Works"),
    metric("company-verified-paid", "Verified payments", primary?.paid ?? null, "currency-minor", "Verified amounts are unavailable"),
    metric("company-hire-expenditure", "Equipment hire expenditure", null, "currency-minor", "Applicable hire rates are unavailable"),
    metric("recorded-arrivals", "Recorded project arrivals", knownOperations ? gate?.arrivals.length ?? 0 : null, "count", "Available Gate source: Alderbank Works"),
    metric("company-supplier-delays", "Recorded late supplier collections", delayed.length || (includesPrimary ? 0 : null), "count", "Matched collection events"),
    metric("company-operational-exceptions", "Recorded operational exceptions", knownOperations ? gate?.incomplete.length ?? 0 : null, "count", "Gate evidence exceptions"),
    metric("company-open-financial-variances", "Verified financial discrepancies", knownVariance === null ? null : Number(knownVariance !== 0)),
  );
  body.records.push(...(primary?.records ?? []), ...(capstone === null ? [] : [capstoneRef]), ...delayed.map(row => visitRef(context, row.visit)));
  if (primary && knownVariance !== null && knownVariance !== 0) {
    finding(body, "company-financial-variances", "Verified project invoice discrepancy",
      "Alderbank Works has a " + money.format(Math.abs(knownVariance) / 100) + " variance on " + primary.invoice + ".", primary.records, "negative", 1,
      "Only projects with matching invoice and approved receipt records are included in the discrepancy count.");
    action(body, "company-review-finance", "Review recorded project discrepancies", primary.records);
    suggestion(body, "company-project-variances", "Show project expenditure and invoice discrepancies", "One verified invoice discrepancy on Alderbank Works", 1,
      primary.records);
  }
  if (capstone !== null) {
    finding(body, "company-comparison-coverage", "Capstone invoice value recorded",
      money.format(capstone / 100) + " recorded at Capstone Vistry. Approved receipt and payment values are unavailable.",
      [capstoneRef], "neutral", undefined, "The project cannot be included in a verified receipt-to-invoice comparison.");
  }
  if (delayed.length) {
    const supporting = delayed.map(row => visitRef(context, row.visit));
    finding(body, "company-supplier-collections", "Late collections recorded", plural(delayed.length, "collection") + " exceeded the agreed window at Alderbank Works.",
      supporting, "warning", delayed.length, "Only recorded windows and Gate OUT timestamps are compared.");
    action(body, "company-review-collections", "Review supplier collection evidence", supporting);
    suggestion(body, "company-supplier-collections", "Which supplier collections were late?", plural(delayed.length, "late collection") + " recorded at Alderbank Works",
      delayed.length, supporting);
  }
  return body;
}

function ownerReport(context: Context) {
  const body = empty();
  const { date, sources } = context;
  const snapshotAvailable = date === dailyIntelligenceDate;
  const site = snapshotAvailable ? ownerMetrics(sources.admin) : null;
  const currentRows = filteredEvents(sources.commercial, { start: date, end: date });
  const usage = sumAiUsage(currentRows);
  const customersUsingAI = new Set(currentRows.filter(row => row.company !== "platform" && row.messages > 0).map(row => row.company + ":" + row.user)).size;
  const incidents = oversightIncidents.filter(row => onDate(row.at) === date);
  const notifications = snapshotAvailable ? infrastructureSummary(sources.commercial) : null;
  const projects = "/review?role=owner&view=work";
  const subscriptions = "/review?role=owner&view=subscriptions";
  const incidentRefs = incidents.map(row => evidence(row.id, row.id, "Platform security event", context.href("security"), date));
  const pendingCompanies = snapshotAvailable ? sources.admin.companies.filter(row => row.status === "Pending") : [];
  const paymentIssues = snapshotAvailable ? sources.admin.subscriptions.filter(row => row.state === "Payment failed") : [];
  const companyRefs = pendingCompanies.map(row => evidence(row.id, row.id, row.name + " · Registration awaiting review", projects, date));
  const paymentRefs = paymentIssues.map(row => evidence(row.id, row.id, row.project + " · Subscription payment failed", subscriptions, date));
  const infrastructureRefs = (notifications?.notifications ?? []).map(id =>
    evidence("provider-" + id, id === "credit-expiry" ? "Promotional credit expiry" : id, "Infrastructure alert", context.href("ai-infrastructure"), date));
  const ownerActions = sources.admin.events.filter(row => row.actor === context.actor && (row.reviewDate ?? onDate(row.at)) === date);
  body.hasData = snapshotAvailable || currentRows.length > 0 || incidents.length > 0 || ownerActions.length > 0;
  body.metrics.push(
    metric("registered-companies", "Registered companies", site?.registered ?? null, "count", snapshotAvailable ? "Current platform register" : "No historical subscription snapshot"),
    metric("active-subscriptions", "Active project subscriptions", site?.active ?? null, "count", "Includes subscriptions in their final active period"),
    metric("subscription-mrr", "Monthly recurring revenue", site ? amountMinor(site.mrr) : null, "currency-minor", "Active subscription value"),
    metric("owner-employee-messages", "AI messages", currentRows.length ? usage.messages : null),
    metric("owner-provider-requests", "Provider API requests", currentRows.length ? usage.requests : null),
    metric("owner-api-consumption", "Estimated AI infrastructure consumption", currentRows.length ? Math.round(usage.estimated / 10_000) : null,
      "currency-minor", "Modelled usage cost for the selected day"),
    metric("owner-product-usage", "Active AI users", currentRows.length ? customersUsingAI : null, "count", "Distinct fictional customer users with recorded messages"),
    metric("owner-security-events", "Platform security events", incidents.length),
    metric("owner-provider-errors", "Provider errors", notifications?.errors ?? null, "count", "Current provider simulation"),
    metric("owner-rate-limits", "Provider rate-limit events", notifications?.rateLimits ?? null, "count", "Current provider simulation"),
    metric("owner-unavailable-costs", "Other infrastructure costs", null, "currency-minor", "Separate costs unavailable in the review ledger"),
  );
  body.records.push(...companyRefs, ...paymentRefs, ...incidentRefs, ...infrastructureRefs, ...ownerActions.map(row =>
    evidence(row.id, row.resultRef ?? row.id, "Platform administration action", projects, date)));
  if (companyRefs.length) {
    finding(body, "owner-registration-review", "Company registrations to review", plural(companyRefs.length, "registration") + " awaiting review.", companyRefs, "warning", companyRefs.length);
    action(body, "owner-registration-follow-up", "Review pending companies", companyRefs, projects);
    suggestion(body, "owner-pending-registrations", "Which companies are awaiting verification?", plural(companyRefs.length, "company registration") + " awaiting review",
      companyRefs.length, companyRefs);
  }
  if (paymentRefs.length) {
    finding(body, "owner-payment-failures", "Subscription payment failures", plural(paymentRefs.length, "project subscription") + " has a recorded payment failure.",
      paymentRefs, "warning", paymentRefs.length);
    action(body, "owner-payment-follow-up", "Review failed subscription payments", paymentRefs, subscriptions);
    suggestion(body, "owner-payment-failures", "Which subscriptions had a failed payment?", plural(paymentRefs.length, "failed subscription payment"),
      paymentRefs.length, paymentRefs);
  }
  if (incidentRefs.length) {
    finding(body, "owner-security-events", "Platform security events recorded", plural(incidentRefs.length, "incident") + " logged on the selected date.",
      incidentRefs, "warning", incidentRefs.length, "This report uses platform incident references and event counts.");
    action(body, "owner-review-security-events", "Open Security & Diagnostics", incidentRefs, context.href("security"));
  }
  if (infrastructureRefs.length) {
    action(body, "owner-open-infrastructure", "Review AI infrastructure alerts", infrastructureRefs, context.href("ai-infrastructure"));
    suggestion(body, "owner-provider-alerts", "What AI infrastructure alerts are active?", plural(infrastructureRefs.length, "infrastructure alert"),
      infrastructureRefs.length, infrastructureRefs);
  }
  return body;
}

const reports: Record<ReviewRole, (context: Context) => ReportBody> = {
  gate: gateReport, site: siteReport, procurement: procurementReport, finance: financeReport, company: companyReport, owner: ownerReport,
};
const reportTitles: Record<ReviewRole, string> = {
  gate: "Traffic Marshal daily report", site: "Site Management daily report", procurement: "Procurement daily report",
  finance: "Finance daily report", company: "Company Management daily report", owner: "Platform Owner daily report",
};

export function buildDailyIntelligenceReport(sources: DailyIntelligenceSources, { role, date = dailyIntelligenceDate, scope = "role", projectId }: DailyIntelligenceInput): DailyIntelligenceReport {
  const options = dailyIntelligenceProjects(sources, role);
  const requested = projectId ? reportingProjectId(projectId) : options[0]?.id;
  const authorizedProject = options.find(project => project.id === requested);
  const authorized = role === "owner" || Boolean(authorizedProject);
  const validDay = dayStart.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  const effectiveScope = role === "owner" ? "role" : scope;
  const context: Context = {
    role, date, scope: effectiveScope, project: authorizedProject?.id ?? "", actor: reviewRoles[role].actor,
    href: (view = "work") => reviewHref(role, view), sources,
  };
  const body = authorized && validDay ? reports[role](context) : empty();
  const records = seenEvidence([...body.records, ...body.findings.flatMap(row => row.evidence), ...body.actions.flatMap(row => row.evidence)]);
  const title = effectiveScope === "personal" ? "My Activity" : reportTitles[role];
  const key = [role, effectiveScope, authorizedProject?.id ?? (role === "owner" ? "platform" : "unavailable"), date].join(":");
  const fingerprint = JSON.stringify([key, body.metrics, body.findings, body.actions, records, body.suggestions]);
  let hash = 2166136261;
  for (let index = 0; index < fingerprint.length; index++) hash = Math.imul(hash ^ fingerprint.charCodeAt(index), 16777619);
  const interpretation = body.findings.slice(0, 2).map(row => row.detail);
  return {
    ...body, key, version: (hash >>> 0).toString(36), date, role, scope: effectiveScope, title,
    projectId: authorizedProject?.id, projectName: authorizedProject?.label, records, interpretation,
  };
}
