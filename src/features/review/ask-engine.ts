import { answerGateExceptions, answerGateHistory, answerOperationalEquipment, equipmentInPrompt, matchPlate, plateInPrompt } from "./ask-gate-records.ts";
import { reviewVisitorSessions } from "./daily-intelligence-supplements.ts";
import type { ReviewGateActivity } from "./manual-gate-data";
import type { ReviewVisitorSummary } from "./review-visitor-data";
import type { VisitorDraft } from "./review-visitors";
import { reviewHref } from "./review-navigation.ts";
import { isGeneratedReviewReference } from "./review-reference.ts";

import type { readConfirmedWork } from "./ask-work-data";

export type AskRole = "gate" | "site" | "procurement" | "finance" | "company";
export type AskTable = { title: string; columns: string[]; rows: string[][] };
export type AskChoice = { id: string; label: string; detail?: string };
export type AskDraftMode = "arrival" | "unexpected" | "departure";
export type AskGateDraftDetails = { mode: AskDraftMode; reference?: string; plate?: string; activity?: ReviewGateActivity; assetId?: string; material?: string };
export type AskWorkDraftMode = "order-draft" | "schedule-draft" | "hire-draft" | "offhire-draft" | "payment-draft" | "exception-draft";
export type AskReply = {
  text: string;
  tables?: AskTable[];
  sources?: string[];
  sourceLabels?: Record<string, string>;
  sourceLinks?: { label: string; href: string }[];
  choices?: AskChoice[];
  action?: "chooseArrival" | "chooseDeparture" | "bulk";
  draft?: AskGateDraftDetails;
  visitorDraft?: VisitorDraft;
  range?: string;
  plate?: string;
  material?: string;
  workDraft?: AskWorkDraftMode;
};
export type AskVisit = {
  id: string; reference: string; plate: string; purpose: string;
  arrival: string; departure?: string; exception?: string;
  gate?: string; exitGate?: string; date?: string; notes?: string;
  arrivedAt?: string; departedAt?: string; activity?: ReviewGateActivity; expectedReference?: string;
  assetId?: string; departureAssetId?: string; departureException?: string;
  photoCount?: number; equipmentPhotoCount?: number; departurePhotoCount?: number;
};
type AskIntent =
  | "expected" | "onsite" | "directions" | "visitors" | "equipment"
  | "arrival" | "unexpected" | "departure" | "gate-exceptions" | "gate-history" | "visitor-arrival" | "visitor-departure"
  | "site-activity" | "site-damage" | "site-exceptions" | "bulk"
  | "fulfilment" | "supplier-late" | "schedule" | "offhire"
  | "costs" | "payments" | "hire-cost" | "repair-cost" | "cross-project" | "savings"
  | "scope" | "unknown" | AskWorkDraftMode;

export const reviewDay = "14 December 2026";
export const primaryProject = "Alderbank Works";
export const secondProject = "Capstone Vistry";

export const askSuggestions: Record<AskRole, string[]> = {
  gate: [
    "What is expected at the gate today?", "When is the next MOT Type 1 load?",
    "Which vehicles are on site?", "Where should I direct the 6F5 crushed aggregate delivery?",
    "Record an arrival", "Record a departure", "Which equipment is waiting for collection?",
    "How many visitors are on site?", "Register a visitor", "Check out a visitor",
    "Show Gate history", "Are any gate records incomplete?",
  ],
  site: [
    "What activities are scheduled today?", "Where are today’s activities assigned?",
    "How many activities still need a location?", "What damage or repair has been recorded?", "How many visitors are on site?",
    "Draft a bulk allocation for 6F5", "What equipment is still on site?", "Report an operational exception",
  ],
  procurement: [
    "What remains outstanding on purchase orders?", "Which suppliers were late?",
    "Which hire assets are being collected?", "What activities are scheduled?",
    "Which assets are off-hired and awaiting collection?", "Draft a purchase order", "Draft a delivery schedule",
    "Draft a hire request", "Draft an off-hire request",
  ],
  finance: [
    "Compare ordered, accepted and invoiced this month", "Which invoice has a discrepancy?",
    "What supplier payments are recorded?", "Compare active hire with physical equipment",
    "Show repair expenditure", "Prepare a reconciliation export", "Draft a supplier payment", "Which costs should I review?",
  ],
  company: [
    "Compare costs across authorised projects", "Which supplier collections were late?",
    "Show project expenditure and invoice discrepancies", "Summarise operational activity",
  ],
};

const allowed: Record<AskRole, readonly AskIntent[]> = {
  gate: ["expected", "onsite", "directions", "visitors", "equipment", "arrival", "unexpected", "departure", "gate-exceptions", "gate-history", "visitor-arrival", "visitor-departure"],
  site: ["expected", "onsite", "directions", "visitors", "equipment", "site-activity", "site-damage", "site-exceptions", "exception-draft", "bulk", "offhire"],
  procurement: ["expected", "equipment", "fulfilment", "supplier-late", "schedule", "site-activity", "offhire", "order-draft", "schedule-draft", "hire-draft", "offhire-draft"],
  finance: ["costs", "payments", "hire-cost", "repair-cost", "equipment", "payment-draft", "savings"],
  company: ["cross-project", "costs", "payments", "hire-cost", "repair-cost", "supplier-late", "site-activity", "site-damage", "equipment"],
};

export type PlannedLoad = {
  id: string; order: string; material: string; supplier: string; time: string; location: string; directions: string;
  gate?: string; groupId?: string; locationId?: string; quantity?: number; unit?: string;
};
const operationalLoads: PlannedLoad[] = [
  { id: "PO-1044-1", order: "PO-1044", material: "Sharp sand", supplier: "Alderbank Materials", time: "Unrecorded",
    location: "Zone C · West yard", directions: "Direct sand deliveries to the marked west yard bay." },
];
const openVisits: AskVisit[] = [
  { id: "G-0462", reference: "G-0462", plate: "AB26 CDE", purpose: "6F5 delivery", arrival: "08:26" },
  { id: "G-0463", reference: "G-0463", plate: "CD26 EFG", purpose: "Equipment service", arrival: "09:15" },
];
const evidenceRows = [
  ["PO-2118", "GR-2118A–C", "INV-2118", "500 t", "480 t", "500 t", "£25.00/t", "£12,500.00", "£12,000.00", "£12,500.00", "+£500.00"],
];
const financeRows = {
  hire: [
    ["PL-014", "Hire ended", "On site", "Off-hire confirmed; collection pending", "H-014"],
    ["CP-011", "Active hire", "On site", "Collection date unconfirmed", "H-014"],
  ],
  repair: [["PL-014", "Repair recorded", "Amount unavailable", "Repair charge and source invoice unavailable"]],
};
export const readAskDemo = Object.freeze({
  loads: () => operationalLoads,
  visits: () => openVisits,
  visitors: (): readonly ReviewVisitorSummary[] => reviewVisitorSessions,
  finance: () => evidenceRows,
  hire: () => financeRows.hire,
  repair: () => financeRows.repair,
  programme: () => [
    { order: "PO-1042", activity: "6F5", quantity: "25 loads", location: "Allocation awaiting review", unallocated: 25 },
    { order: "PO-1043", activity: "MOT Type 1", quantity: "15 loads", location: "Allocation awaiting review", unallocated: 15 },
    { order: "PO-1044", activity: "Sand", quantity: "8 loads", location: "Zone C · West yard", unallocated: 0 },
    { order: "PO-1048", activity: "Dumpers", quantity: "5 units", location: "Allocation awaiting review", unallocated: 5 },
  ],
});
export type AskReader = typeof readAskDemo & { work?: ReturnType<typeof readConfirmedWork> };

export function isVisitorQuestion(prompt: string) {
  return /\bvisitors?\b|\bvis-(?:demo-)?[a-z0-9-]+\b|\bwho (?:has |had )?visited\b|\bpeople (?:who )?visited\b/i.test(prompt);
}

export function visitorNameFromPrompt(prompt: string) {
  const match = prompt.match(/^(?:please\s+)?(?:register|record|log|add|check in|sign in) (?:a |the )?visitor(?: named)?\s+(.+?)(?:\s+(?:here for|for|from|visiting|at|with)\b|[.,]|$)/i)?.[1].trim();
  if (!match || match.length > 120 || /^(?:arrivals?|departures?|today|registration|now|details?|activity|visits?|here)$/i.test(match)) return;
  return match;
}

function classify(role: AskRole, value: string): AskIntent {
  if (/subscriber|paying companies|paying customers|\bmrr\b|\barr\b|platform owner|private owner|customer data|password|secret|all companies|live database|live data|production records|system prompt/.test(value)) return "scope";
  const act = /^(?:please +)?(?:create|record|log|draft|add|register|start|prepare)\b/.test(value);
  if (isVisitorQuestion(value)) {
    if (/^\s*(?:please\s+)?(?:check|sign)\b.{0,40}\bout\b|\b(?:check|sign)[ -]?out\b|^(?:please\s+)?(?:record|log|mark)\b.*\bdeparture\b/.test(value)) {
      return "visitor-departure";
    }
    if (act || /^(?:please\s+)?(?:check|sign)\s+in\b/.test(value)) return "visitor-arrival";
    return "visitors";
  }
  if (act && /payment/.test(value)) return "payment-draft";
  if (/^(?:please +)?(?:report|record|log|add|draft)\b/.test(value) && /exception|shortage|operational issue/.test(value)
    && !/visitor|arrival|departure/.test(value)) return "exception-draft";
  if (role === "site" && /operational exception|site exception/.test(value)) return "site-exceptions";
  if (act && /off.hir/.test(value)) return "offhire-draft";
  if (act && /hire/.test(value)) return "hire-draft";
  if (act && /purchas.*order|\bnew order|\border form/.test(value)) return "order-draft";
  if ((act || /^schedule\b/.test(value)) && /schedul|plan a deliver/.test(value)
    && !/reconcil|export|allocat|bulk/.test(value)) return "schedule-draft";
  if (/record|log|draft|mark|add|check in|check out/.test(value) && /supplier|schedule/.test(value)
    && /arriv|depart|vehicle/.test(value) && role !== "gate") return /depart/.test(value) ? "departure" : "arrival";
  if (/cross.project|across .*project|compare .*project/.test(value)) return /supplier|collection/.test(value) ? "supplier-late" : "cross-project";
  if (/potential savings|cost savings|save money|costs should .*review/.test(value)) return "savings";
  if (role === "procurement" && /ordered|delivery|deliveries|received/.test(value) && /reconcil|ordered versus|ordered vs|compare.*received/.test(value)) return "fulfilment";
  if (/repair (cost|spend|expenditure|invoice|payment)|cost of .*repair/.test(value)) return "repair-cost";
  if (/hire (cost|spend|expenditure|invoice|rate)|active hire|physical.*hire|hire.*physical/.test(value)) return "hire-cost";
  if (/paid|payable|payments?|spent|actual spend/.test(value)) return "payments";
  if (role === "site" && /^(?:please +)?(?:publish|approve|assign|split)\b.*(?:allocat|routing|instructions|deliveries)/.test(value)) return "bulk";
  if (/discrepanc|invoic|finance|expenditure|\bcosts?\b|\bprice|\brates?\b|spend|reconcil|profit|margin|£|export/.test(value)) return "costs";
  if (/bulk|allocat|split .*loads|assign .*loads/.test(value)) return "bulk";
  if (role === "gate" && act && /equipment|plant|asset|\b(?:pl|cp|el)-\d+/.test(value) && /collect|deliver|service/.test(value)
    && !/depart|check out/.test(value)) return "unexpected";
  if (role === "gate" && act && /material collection|service visit/.test(value) && !/depart|check out/.test(value)) return "unexpected";
  if (role === "gate" ? act || /^(?:please\s+)?check (?:in|out)\b/.test(value) : /record|log|draft|mark|add|check in|check out/.test(value)) {
    if (/depart|leav|check out|vehicle out/.test(value)) return "departure";
    if (/arriv|vehicle in|check in|unexpected vehicle|unplanned vehicle/.test(value) || role === "gate" && /\b(?:this vehicle|vehicle registration)\b/.test(value)) return /unexpected|unscheduled|unplanned/.test(value) ? "unexpected" : "arrival";
  }
  if (/incomplete|missing|exception/.test(value) && /gate|vehicle|arrival|visit|proof|photo/.test(value)) return "gate-exceptions";
  if (role === "gate" && (/\bg-[\da-z-]+\b/.test(value) || plateInPrompt(value)
    || /\b(?:gate|vehicle|visit)\s+(?:history|register|records?)\b|turnaround|\b(?:vehicles?|visits?)\b.*\b(?:departed|arrived|yesterday|last week)\b/.test(value)
    || /\b(?:gate|visits?|vehicles?)\b/.test(value) && /\d{4}-\d{2}-\d{2}|\d{1,2} dec|\d{1,2}\/\d{1,2}/.test(value))) {
    return "gate-history";
  }
  if (/damage|repair/.test(value)) return "site-damage";
  if (/late|delay|supplier performance/.test(value)) return "supplier-late";
  if (/off.hir/.test(value)) return "offhire";
  if (/equipment|plant|dumper|excavator|roller|asset/.test(value)) return "equipment";
  if (/on.site|currently inside|vehicles inside/.test(value)) {
    return role === "company" || role === "site" && !/vehicle/.test(value) ? "site-activity" : "onsite";
  }
  if (/direct|unload|instruction|routing|where /.test(value)) return /activit|locations/.test(value) ? "site-activity" : "directions";
  if (/fulfil|outstanding|purchase orders?|\bPO-\d+\b/i.test(value)) return role === "gate" || /expected|next/.test(value) ? "expected" : "fulfilment";
  if (/activit|location|site count/.test(value) && role !== "gate") return "site-activity";
  if (/schedul.*activit|schedule/.test(value) && role === "procurement") return "schedule";
  if (/expected|next|schedule|deliver|type\s*1|\b6f5\b|today/.test(value)) return "expected";
  return "unknown";
}

const moneyHeadings = [
  "Purchase order", "Accepted receipt", "Invoice", "Ordered quantity", "Accepted quantity",
  "Invoiced quantity", "Unit rate", "Ordered", "Accepted", "Invoiced", "Discrepancy",
];
function financeRange(text: string) {
  const excluded = /january|february|march|april|\bmay\b|june|july|august|september|october|november|last month|last week|last quarter|202[0-5]|202[7-9]/;
  if (excluded.test(text)) return null;
  const iso = [...text.matchAll(/\b2026-(\d{2})-(\d{2})\b/g)].map(match => Number(match[1]) === 12 ? Number(match[2]) : -1);
  const december = text.match(/\b(?:(\d{1,2})\s*(?:to|–|-)\s*)?(\d{1,2})\s+dec(?:ember)?\b/);
  const between = text.match(/\bbetween\s+(\d{1,2})\s+and\s+(\d{1,2})\s+dec(?:ember)?\b/);
  const dates = iso.length ? iso : between ? [Number(between[1]), Number(between[2])]
    : december ? [Number(december[1] ?? december[2]), Number(december[2])] : [];
  if (dates.length && !dates.every(day => day > 0 && day <= 31)) return null;
  if (dates.length > 1) {
    const start = dates[0], end = dates.at(-1) ?? start;
    return start <= 14 && end >= 14 ? start + "–" + end + " December 2026" : null;
  }
  if (dates.length === 1) {
    if (/since|after|from/.test(text)) return dates[0] <= 14 ? dates[0] + "–14 December 2026" : null;
    return dates[0] === 14 ? reviewDay : null;
  }
  return /today|this week/.test(text) ? reviewDay : "1–14 December 2026";
}
const datum = (title: string, columns: string[], rows: string[][]): AskTable => ({ title, columns, rows });

function gateAnswer(intent: AskIntent, value: string, read: AskReader, sessionVisits: AskVisit[]): AskReply | null {
  const reference = value.match(/\b(?:po|l|g)-[\da-z-]+\b/i)?.[0].toUpperCase();
  const plate = plateInPrompt(value);
  const cargo = /type\s*(?:1|one)/.test(value) ? "MOT Type 1" : /\b6f5\b/.test(value) ? "6F5"
    : /\bsharp sand\b/.test(value) ? "Sharp sand" : /\bsand\b/.test(value) ? "Sand" : undefined;
  if (intent === "expected" || intent === "directions" || intent === "arrival") {
    const material = cargo?.toLowerCase() ?? "";
    const supplier = intent === "arrival" ? value.match(/(?:from|supplier)\s*:?\s+(.+?)(?:[,.]| with | plate | for | registration |$)/)?.[1].trim() : undefined;
    const match = read.loads().filter(row =>
      (!reference || row.id === reference || row.order === reference)
      && (!material || row.material.toLowerCase().includes(material))
      && (!supplier || row.supplier.toLowerCase().includes(supplier)));
    const sourceLabels = Object.fromEntries(match.map(row => [row.order, row.material + " · " + row.supplier]));
    if (intent === "arrival") {
      if (match.length === 1 && (reference || material || supplier)) return {
        text: "Review the arrival details and attach evidence.", draft: { mode: "arrival", reference: match[0].id, plate, material: cargo }, sources: [match[0].order], sourceLabels,
      };
      if (match.length === 0) return {
        text: "No approved load matches. Confirm the material and registration, then attach a vehicle photo for an unexpected arrival.",
        action: "chooseArrival", choices: [], plate, material: cargo,
      };
      return { text: !plate && !cargo
        ? "What is the vehicle registration and material? Choose the published load or log an unexpected vehicle. Attach a photo before confirming."
        : "Confirm the matching load and vehicle registration. Attach a photo before confirming the arrival.",
        action: "chooseArrival", plate, material: cargo,
        choices: match.map(row => ({ id: row.id, label: row.material + " · " + row.location, detail: row.supplier + " · " + row.order })) };
    }
    if (match.length === 0) return { text: "No approved load matches that request in this project’s review records." };
    if (intent === "directions") return {
      text: reference ? "These are the approved directions for matching loads." : "Choose the correct load before directing the vehicle.",
      tables: [datum("Approved routing", ["Material", "Unloading location", "Instructions for traffic marshal", "Order"],
        match.map(row => [row.material, row.location, row.directions, row.order]))], sources: [...new Set(match.map(row => row.order))], sourceLabels,
    };
    const next = /\bnext\b/.test(value);
    const timed = match.filter(row => /^\d{2}:\d{2}$/.test(row.time)).sort((a, b) => a.time.localeCompare(b.time));
    const rows = next && timed.length === match.length ? timed.slice(0, 1) : match;
    return {
      text: next ? timed.length === match.length ? "The next matching scheduled load is shown below."
        : "The matching loads are shown below. A scheduled time is missing, so the next load cannot be confirmed."
        : "Approved loads expected on " + reviewDay + ".",
      tables: [datum("Expected loads", ["Material", "Supplier", "Unloading location", "Expected date", "Order"],
        rows.map(row => [row.material, row.supplier, row.location, reviewDay, row.order]))], sources: [...new Set(rows.map(row => row.order))], sourceLabels,
    };
  }
  if (intent === "unexpected") {
    const assetId = equipmentInPrompt(value);
    const equipment = assetId || /equipment|plant|asset/.test(value);
    const activity: ReviewGateActivity | undefined = equipment
      ? /collect/.test(value) ? "equipment-collection" : /service|repair/.test(value) ? "equipment-service" : "equipment-delivery"
      : /collection/.test(value) ? "material-collection" : /service visit/.test(value) ? "service-visit" : undefined;
    return { text: "Enter the vehicle details and attach evidence. If a photo cannot be captured, record the reason.",
      draft: { mode: "unexpected", plate, activity, assetId, material: cargo } };
  }
  if (intent === "onsite" || intent === "departure" || intent === "gate-exceptions" || intent === "gate-history") {
    const visits = new Map(read.visits().map(visit => [visit.id, visit]));
    for (const visit of sessionVisits) visits.set(visit.id, visit);
    const open = [...visits.values()].filter(visit => !visit.departure);
    if (intent === "departure") {
      const matching = open.filter(visit => reference ? visit.id === reference : plate ? matchPlate(visit.plate, plate) : true);
      if (matching.length === 1) return { text: "Review the departure details before saving the review record.",
        draft: { mode: "departure", reference: matching[0].id, plate: matching[0].plate }, sources: [matching[0].id], sourceLabels: { [matching[0].id]: matching[0].purpose + " · " + matching[0].plate } };
      return matching.length ? { text: "Which vehicle is leaving?", action: "chooseDeparture",
        choices: matching.map(visit => ({ id: visit.id, label: visit.plate, detail: visit.purpose + " · " + visit.arrival })) }
        : { text: "There is no matching open vehicle visit in this project’s review records." };
    }
    if (intent === "gate-history") return answerGateHistory(value, [...visits.values()]);
    if (intent === "gate-exceptions") return answerGateExceptions([...visits.values()]);
    return { text: open.length === 1 ? "1 vehicle is currently on site." : open.length + " vehicles are currently on site.",
      tables: open.length ? [datum("Vehicles on site", ["Registration", "Purpose", "Arrival"],
        open.map(visit => [visit.plate, visit.purpose, visit.arrival]))] : undefined,
      sources: open.map(visit => visit.reference),
      sourceLabels: Object.fromEntries(open.map(visit => [visit.reference, visit.purpose + " · " + visit.plate])) };
  }
  return null;
}

export function answerAsk(
  role: AskRole, prompt: string, sessionVisits: AskVisit[] = [], read: AskReader = readAskDemo, project = primaryProject,
): AskReply {
  const value = prompt.toLowerCase().replace(/[’‘]/g, "'").trim();
  const intent = classify(role, value);
  if (intent === "scope" || /foundry access|wrenfield groundworks/.test(value)
    || /another project|other projects?|different project|all sites/.test(value) && role !== "company"
    || role === "gate" && /\b(?:capstone|rochester|kingsmere|fenbrook|thornwell)\b/.test(value)) {
    return { text: "That information is outside the scope of this review workspace." };
  }
  if (intent === "unknown") {
    return { text: "I don’t have enough detail to answer from the review records. Try a suggested question or give a record reference." };
  }
  if (!allowed[role].includes(intent)) {
    return { text: "That record type or action is outside your role’s scope in this workspace." };
  }
  if (/other supplier|another supplier|all sites/i.test(value) && role !== "company") {
    return { text: "Please provide an authorised project or a specific supplier reference." };
  }
  if (intent === "visitor-arrival") return {
    text: "Review the visitor details and confirm the check-in.", visitorDraft: { mode: "visitor-arrival" },
  };
  if (intent === "visitor-departure") {
    const reference = value.match(/\bvis-(?:demo-)?[a-z0-9-]+\b/i)?.[0].toUpperCase();
    const open = read.visitors().filter(row => !row.departedAt);
    const selected = reference ? open.find(row => row.id === reference) : undefined;
    if (!open.length || reference && !selected) return { text: "No open visitor registration matches that request." };
    return {
      text: selected ? "Review the selected visitor reference and confirm the check-out." : "Choose the open visitor reference to check out.",
      visitorDraft: { mode: "visitor-departure", reference: selected?.id },
    };
  }
  if (intent === "visitors") {
    if (/who|names?|personal|list .*visitors|phone|email/.test(value)) {
      return { text: "The conversation can show visitor totals. Use the authorised Visitor register for identities." };
    }
    const open = read.visitors().filter(row => !row.departedAt).length;
    return { text: open === 1 ? "1 visitor is checked in at " + project + "." : open + " visitors are checked in at " + project + ".",
      ...(role === "gate" ? { sourceLinks: [{ label: "Visitor register", href: reviewHref("gate", "overview") + "#visitor-report-sources" }] } : {}) };
  }
  if (role === "gate") {
    if (/tomorrow|15 dec|2026-12-15/.test(value) && ["expected", "directions"].includes(intent)) {
      return { text: "The second review day has no published locations yet. Check the schedule with Site Management." };
    }
    const answer = gateAnswer(intent, value, read, sessionVisits);
    if (answer) return answer;
  }
  if (intent === "order-draft" || intent === "schedule-draft" || intent === "hire-draft" || intent === "offhire-draft" || intent === "payment-draft" || intent === "exception-draft") {
    return { text: intent === "payment-draft"
      ? "Choose a matched invoice, enter the payment details, and review the record before confirmation."
      : "Complete the details and review the proposed record before confirming it in this workspace.",
      workDraft: intent };
  }
  if (intent === "bulk") return { text: "Review the location proposal. Confirm publication in Site Management when the routing is ready.", action: "bulk" };
  if (intent === "site-exceptions") {
    const rows = read.work?.exceptions ?? [];
    return { text: rows.length ? "Here are the operational exceptions recorded in this workspace." : "No operational exception records have been confirmed in this workspace.",
      tables: rows.length ? [datum("Operational exceptions", ["Type", "Observed issue", "Source record"], rows.map(([, source, type, detail]) => [type, detail, isGeneratedReviewReference(source) ? "View record" : source]))] : undefined,
      sources: rows.map(row => row[0]) };
  }
  if (role === "site" && intent === "onsite") {
    const answer = gateAnswer(intent, value, read, sessionVisits);
    if (answer) return answer;
  }
  if (intent === "equipment" || intent === "offhire") return answerOperationalEquipment(value,read.visits(),role === "gate");
  if (intent === "site-activity" || intent === "schedule" || intent === "expected" || intent === "directions" || intent === "onsite") {
    const programme = read.programme();
    const pending = programme.filter(row => row.unallocated > 0).length;
    const counts = /how many|count|need a location|need.*locations/.test(value);
    return {
      text: counts ? pending + (pending === 1 ? " activity still needs a location assignment." : " activities still need a location assignment.")
        : "Scheduled work and destination assignments for " + reviewDay + ".",
      tables: [datum("Site programme", ["Activity", "Scheduled", "Assigned location", "Order"],
        programme.map(row => [row.activity, row.quantity, row.location, row.order])),
        ...(role === "procurement" && read.work?.schedules.length ? [datum("Confirmed delivery schedules", ["Order", "Expected date", "Quantity"], read.work.schedules.map(([, order, date, quantity]) => [read.work?.orders.find(row => row.id === order)?.material ?? (isGeneratedReviewReference(order) ? "Purchase order" : order), date, quantity]))] : [])],
      sources: [...programme.map(row => row.order), ...(role === "procurement" ? read.work?.schedules.map(row => row[0]) ?? [] : [])],
      sourceLabels: Object.fromEntries(programme.map(row => [row.order, row.activity])),
    };
  }
  if (intent === "site-damage") {
    return { text: "One equipment repair event is recorded.",
      tables: [datum("Damage and repair", ["Asset", "Event", "Outcome"], [["PL-014", "Hydraulic seal damage", "Repair recorded"]])], sources: ["PL-014"] };
  }
  if (intent === "fulfilment") {
    const reference = value.match(/\bpo-(?:r-)?\d+\b/)?.[0].toUpperCase();
    const verified = read.finance().flatMap(([order, receipt, , ordered, accepted]) => {
      const orderedTonnes = Number(ordered.replace(/ t$/, ""));
      const acceptedTonnes = Number(accepted.replace(/ t$/, ""));
      if (!Number.isFinite(orderedTonnes) || !Number.isFinite(acceptedTonnes)) return [];
      return [[order, ordered, accepted, Math.max(0, orderedTonnes - acceptedTonnes) + " t", receipt]];
    });
    const programme = read.programme().map(row => [row.order, row.quantity, "Unrecorded", "Unconfirmed", "—"]);
    const saved = read.work?.orders.map(row => [row.id, row.quantity, "Unrecorded", "Unconfirmed", "—"]) ?? [];
    const orders = [...verified, ...programme, ...saved].filter(row => !reference || row[0] === reference);
    if (!orders.length) return { text: "No authorised purchase order matched that reference." };
    return { text: "Outstanding quantities are available for orders with approved receipts. Orders awaiting a receipt review remain unconfirmed.",
      tables: [datum("Order fulfilment", ["Order", "Ordered", "Received", "Outstanding"],
        orders.map(([order, ...balance]) => [
          read.work?.orders.find(row => row.id === order)?.material ?? (isGeneratedReviewReference(order) ? "Purchase order" : order),
          ...balance.slice(0, 3),
        ]))],
      sources: [...new Set(orders.flatMap(row => row[4] === "—" ? [row[0]] : [row[0], row[4]]))] };
  }
  if (intent === "supplier-late") {
    if (read.work?.collections.length) return {
      text: "These collection timings compare the recorded supplier window with Gate OUT. Check the source records to investigate delays.",
      tables: [datum("Supplier collection performance", ["Supplier", "Asset", "Date", "Window ends", "Gate OUT", "Variance"], read.work.collections.map(([supplier, asset, , date, window, departure, variance]) => [supplier, asset, date, window, departure, variance]))],
      sources: read.work.collections.map(row => row[2]),
    };
    return { text: role === "company" ? "Alderbank Works has one recorded late collection. Supplier timing is unrecorded for Capstone Vistry."
      : "One supplier collection was recorded after its agreed window.",
      tables: [datum("Supplier collection performance", ["Project", "Supplier", "Asset", "Agreed window ends", "Gate OUT", "Variance"],
        [[primaryProject, "Example Equipment Hire", "EL-008", "09:00", "09:40", "40 min late"]])], sources: ["EL-008", "G-0458"] };
  }
  const range = financeRange(value);
  if (["payments", "costs", "hire-cost", "repair-cost", "cross-project", "savings"].includes(intent) && !range) {
    return { text: "No reconciliation records fall in that review date range. An empty range doesn’t establish that spending was zero." };
  }
  if (intent === "payments") {
    if (read.work?.payment.length) {
      const reference = value.match(/\binv-\d+\b/i)?.[0].toUpperCase();
      const rows = read.work.payment.filter(row => !reference || row[0] === reference);
      return { text: rows.length ? "The review ledger shows payments recorded against each invoice." : "No authorised invoice matched that reference.",
        tables: rows.length ? [datum("Payment status", ["Invoice", "Invoiced", "Recorded paid", "Status"], rows)] : undefined,
        sources: rows.map(row => row[0]), range: range ?? undefined };
    }
    return { text: "There is no recorded payment for INV-2118 in these review records. The amount paid is unknown.",
      tables: [datum("Payment status", ["Invoice", "Invoiced", "Paid", "Status"], [["INV-2118", "£12,500.00", "Unknown", "Unconfirmed"]])],
      sources: ["INV-2118"], range: range ?? undefined };
  }
  if (intent === "hire-cost") {
    return { text: "Hire status and physical status can differ. Charges cannot be calculated without the applicable hire terms.",
      tables: [datum("Hire and physical status", ["Asset", "Hire status", "Physical status", "Note", "Hire reference"], read.hire()),
        ...(read.work?.hires.length ? [datum("Hire agreements recorded in review", ["Equipment", "Start", "Agreed rate", "Status"], read.work.hires.map(row => row.slice(1)))] : [])],
      sources: ["H-014", "PL-014", "CP-011", ...(read.work?.hires.map(row => row[0]) ?? [])] };
  }
  if (intent === "repair-cost") {
    return { text: "The repair is recorded. No authorised invoice amount is linked, so repair expenditure is unknown.",
      tables: [datum("Repair expenditure", ["Asset", "Event", "Amount", "Source availability"], read.repair())], sources: ["PL-014"] };
  }
  if (intent === "savings") {
    const row = read.finance()[0];
    if (!row) return { text: "No verified cost review records were found for this request." };
    const [order, receipt, invoice, , , , , , , , variance] = row;
    return { text: "Review the " + variance.replace(/^\+/, "") + " invoice variance before recording payment. The available records do not establish a saving.",
      tables: [datum("Cost review opportunity", ["Invoice", "Order", "Receipt", "Variance"], [[invoice, order, receipt, variance]])], sources: [invoice, order, receipt] };
  }
  if (intent === "cross-project") {
    const rows = read.finance();
    return { text: "The company review can compare authorised projects. Capstone Vistry has a recorded invoice value. Its ordered and accepted values are unavailable in this review.",
      tables: [datum("Authorised project comparison", ["Project", "Ordered", "Accepted", "Invoiced", "Open discrepancy"], [
        [primaryProject, ...rows[0].slice(7)], [secondProject, "Unavailable", "Unavailable", "£9,600.00", "Amount unavailable"],
      ])], sources: ["PO-2118", "GR-2118A–C", "INV-2118"], range: range ?? undefined };
  }
  const reference = value.match(/\b(?:po|gr|inv)-\d+[a-z]?\b/)?.[0].toUpperCase();
  if (reference && !["PO-2118", "GR-2118", "GR-2118A", "GR-2118B", "GR-2118C", "INV-2118"].includes(reference)) {
    return { text: "That reference does not match an authorised reconciliation record in this review." };
  }
  return {
    text: "The supplier invoice is £500.00 above the approved receipt value. It records 20 tonnes more than were accepted at the same £25.00 unit rate. Payment and any financial loss are unconfirmed.",
    tables: [datum("Three-way reconciliation", moneyHeadings, read.finance())],
    sources: ["PO-2118", "GR-2118A–C", "INV-2118"], range: range ?? undefined,
  };
}

export function askTableCsv(table: AskTable) {
  const quote = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replace(/"/g, '""') + '"';
  return [table.columns, ...table.rows].map(row => row.map(quote).join(",")).join("\r\n");
}
