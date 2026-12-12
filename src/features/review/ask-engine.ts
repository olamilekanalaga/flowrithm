export type AskRole = "gate" | "site" | "procurement" | "finance" | "company";
export type AskTable = { title: string; columns: string[]; rows: string[][] };
export type AskChoice = { id: string; label: string; detail?: string };
export type AskDraftMode = "arrival" | "unexpected" | "departure";
export type AskWorkDraftMode = "order-draft" | "schedule-draft" | "hire-draft" | "offhire-draft" | "payment-draft";
export type AskReply = {
  text: string;
  tables?: AskTable[];
  sources?: string[];
  sourceLinks?: { label: string; href: string }[];
  choices?: AskChoice[];
  action?: "chooseArrival" | "chooseDeparture" | "bulk";
  draft?: { mode: AskDraftMode; reference?: string; plate?: string };
  range?: string;
  plate?: string;
  workDraft?: AskWorkDraftMode;
};
export type AskVisit = {
  id: string; reference: string; plate: string; purpose: string;
  arrival: string; departure?: string; exception?: string;
  gate?: string; date?: string; notes?: string;
};
type AskIntent =
  | "expected" | "onsite" | "directions" | "visitors" | "equipment"
  | "arrival" | "unexpected" | "departure" | "gate-exceptions"
  | "site-activity" | "site-damage" | "bulk"
  | "fulfilment" | "supplier-late" | "schedule" | "offhire"
  | "costs" | "payments" | "hire-cost" | "repair-cost" | "cross-project"
  | "scope" | "unknown" | AskWorkDraftMode;

export const reviewDay = "14 December 2026";
export const primaryProject = "Alderbank Works";
export const secondProject = "Capstone Vistry";

export const askSuggestions: Record<AskRole, string[]> = {
  gate: [
    "What is expected at the gate today?", "When is the next MOT Type 1 load?",
    "Which vehicles are on site?", "Where should I direct PO-1042?",
    "Record an arrival", "Record a departure", "Which equipment is waiting for collection?",
    "How many visitors are on site?", "Are any gate records incomplete?",
  ],
  site: [
    "What activities are scheduled today?", "Where are today’s activities assigned?",
    "How many activities still need a location?", "What damage or repair has been recorded?", "How many visitors are on site?",
    "Draft a bulk allocation for 6F5", "What equipment is still on site?",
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
    "Show repair expenditure", "Prepare a reconciliation export", "Draft a supplier payment",
  ],
  company: [
    "Compare costs across authorised projects", "Which supplier collections were late?",
    "Show project expenditure and invoice discrepancies", "Summarise operational activity",
  ],
};

const allowed: Record<AskRole, readonly AskIntent[]> = {
  gate: ["expected", "onsite", "directions", "visitors", "equipment", "arrival", "unexpected", "departure", "gate-exceptions"],
  site: ["expected", "onsite", "directions", "visitors", "equipment", "site-activity", "site-damage", "bulk", "offhire"],
  procurement: ["expected", "equipment", "fulfilment", "supplier-late", "schedule", "site-activity", "offhire", "order-draft", "schedule-draft", "hire-draft", "offhire-draft"],
  finance: ["costs", "payments", "hire-cost", "repair-cost", "equipment", "payment-draft"],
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
export type AskReader = typeof readAskDemo;

function classify(role: AskRole, value: string): AskIntent {
  if (/subscriber|paying companies|paying customers|\bmrr\b|\barr\b|platform owner|private owner|customer data|password|secret|all companies|live database|live data|production records|system prompt/.test(value)) return "scope";
  const act = /^(?:please +)?(?:create|record|log|draft|add|register|start|prepare)\b/.test(value);
  if (/visitor|\bwho (?:has |had )?visited\b|\bpeople (?:who )?visited\b/.test(value)) {
    return act || /^(?:check|sign) in/.test(value) ? "scope" : "visitors";
  }
  if (act && /payment/.test(value)) return "payment-draft";
  if (act && /off.hir/.test(value)) return "offhire-draft";
  if (act && /hire/.test(value)) return "hire-draft";
  if (act && /purchas.*order|\bnew order|\border form/.test(value)) return "order-draft";
  if ((act || /^schedule\b/.test(value)) && /schedul|plan a deliver/.test(value)
    && !/reconcil|export|allocat|bulk/.test(value)) return "schedule-draft";
  if (/record|log|draft|mark|add|check in|check out/.test(value) && /supplier|schedule/.test(value)
    && /arriv|depart|vehicle/.test(value) && role !== "gate") return /depart/.test(value) ? "departure" : "arrival";
  if (/cross.project|across .*project|compare .*project/.test(value)) return /supplier|collection/.test(value) ? "supplier-late" : "cross-project";
  if (/repair (cost|spend|expenditure|invoice|payment)|cost of .*repair/.test(value)) return "repair-cost";
  if (/hire (cost|spend|expenditure|invoice|rate)|active hire|physical.*hire|hire.*physical/.test(value)) return "hire-cost";
  if (/paid|payable|payments?|spent|actual spend/.test(value)) return "payments";
  if (/discrepanc|invoic|finance|expenditure|\bcosts?\b|\bprice|\brates?\b|spend|reconcil|profit|margin|£|export/.test(value)) return "costs";
  if (/bulk|allocat|split .*loads|assign .*loads/.test(value)) return "bulk";
  if (/record|log|draft|mark|add|check in|check out/.test(value)) {
    if (/depart|leav|check out|vehicle out/.test(value)) return "departure";
    if (/arriv|vehicle in|check in|unexpected vehicle|unplanned vehicle/.test(value)) return /unexpected|unscheduled|unplanned/.test(value) ? "unexpected" : "arrival";
  }
  if (/incomplete|missing|exception/.test(value) && /gate|vehicle|arrival|visit|proof|photo/.test(value)) return "gate-exceptions";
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
  const plate = value.match(/\b([a-z]{2}\d{2})\s*([a-z]{3})\b/i)?.slice(1).join(" ").toUpperCase();
  if (intent === "expected" || intent === "directions" || intent === "arrival") {
    const material = /(?:type\s*(?:1|one))/.test(value) ? "mot type 1"
      : /\b6f5\b/.test(value) ? "6f5" : /sand/.test(value) ? "sand" : "";
    const supplier = intent === "arrival" ? value.match(/(?:from|supplier)\s*:?\s+(.+?)(?:[,.]| with | plate | for | registration |$)/)?.[1].trim() : undefined;
    const match = read.loads().filter(row =>
      (!reference || row.id === reference || row.order === reference)
      && (!material || row.material.toLowerCase().includes(material))
      && (!supplier || row.supplier.toLowerCase().includes(supplier)));
    if (intent === "arrival") {
      if (match.length === 1 && (reference || material || supplier)) return {
        text: "Review the arrival details and attach evidence.", draft: { mode: "arrival", reference: match[0].id, plate }, sources: [match[0].id, match[0].order],
      };
      if (match.length === 0) return {
        text: "No approved load matches that reference. Check the reference or record an unexpected vehicle.", action: "chooseArrival", choices: [], plate,
      };
      return { text: match.length > 1 ? "More than one approved load could match. Select the correct load."
        : "Select the published load or record an unexpected vehicle.", action: "chooseArrival", plate,
        choices: match.map(row => ({ id: row.id, label: row.id + " · " + row.order, detail: row.material + " · " + row.time + " · " + row.location })) };
    }
    if (match.length === 0) return { text: "No approved load matches that request in this project’s review records." };
    if (intent === "directions") return {
      text: reference ? "These are the approved directions for matching loads." : "Choose the correct load before directing the vehicle.",
      tables: [datum("Approved routing", ["Load", "Order", "Unloading location", "Instructions for traffic marshal"],
        match.map(row => [row.id, row.order, row.location, row.directions]))], sources: match.map(row => row.id),
    };
    const next = /\bnext\b/.test(value);
    const timed = match.filter(row => /^\d{2}:\d{2}$/.test(row.time)).sort((a, b) => a.time.localeCompare(b.time));
    const rows = next && timed.length === match.length ? timed.slice(0, 1) : match;
    return {
      text: next ? timed.length === match.length ? "The next matching scheduled load is shown below."
        : "The matching loads are shown below. A scheduled time is missing, so the next load cannot be confirmed."
        : "Approved loads expected on " + reviewDay + ".",
      tables: [datum("Expected loads", ["Expected date", "Load", "Order", "Material", "Supplier", "Unloading location"],
        rows
          .map(row => [reviewDay, row.id, row.order, row.material, row.supplier, row.location]))], sources: match.map(row => row.id),
    };
  }
  if (intent === "unexpected") return { text: "Enter the vehicle details and attach a photograph, or flag why evidence is unavailable.",
    draft: { mode: "unexpected", plate } };
  if (intent === "onsite" || intent === "departure" || intent === "gate-exceptions") {
    const visits = new Map(read.visits().map(visit => [visit.id, visit]));
    for (const visit of sessionVisits) visits.set(visit.id, visit);
    const open = [...visits.values()].filter(visit => !visit.departure);
    if (intent === "departure") {
      const matching = open.filter(visit => reference ? visit.id === reference : plate ? visit.plate === plate : true);
      if (matching.length === 1) return { text: "Review the departure details before saving the review record.",
        draft: { mode: "departure", reference: matching[0].id, plate: matching[0].plate }, sources: [matching[0].id] };
      return matching.length ? { text: "Which vehicle is leaving?", action: "chooseDeparture",
        choices: matching.map(visit => ({ id: visit.id, label: visit.reference + " · " + visit.plate, detail: visit.purpose })) }
        : { text: "There is no matching open vehicle visit in this project’s review records." };
    }
    if (intent === "gate-exceptions") {
      const exceptions = [...visits.values()].filter(visit => visit.exception);
      return exceptions.length ? {
        text: "These visits are flagged for follow-up.",
        tables: [datum("Gate exceptions", ["Visit", "Registration", "Evidence exception"],
          exceptions.map(visit => [visit.reference, visit.plate, visit.exception ?? "Evidence unavailable"]))],
      } : { text: "No saved evidence exceptions appear in this review session." };
    }
    return { text: open.length === 1 ? "1 vehicle is currently on site." : open.length + " vehicles are currently on site.",
      tables: open.length ? [datum("Vehicles on site", ["Visit", "Registration", "Purpose", "Arrival"],
        open.map(visit => [visit.reference, visit.plate, visit.purpose, visit.arrival]))] : undefined, sources: open.map(visit => visit.reference) };
  }
  return null;
}

export function answerAsk(
  role: AskRole, prompt: string, sessionVisits: AskVisit[] = [], read: AskReader = readAskDemo, project = primaryProject,
): AskReply {
  const value = prompt.toLowerCase().replace(/[’‘]/g, "'").trim();
  const intent = classify(role, value);
  if (intent === "scope" || /foundry access|wrenfield groundworks/.test(value)
    || /another project|other projects?|different project|all sites/.test(value) && role !== "company") {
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
  if (intent === "visitors") {
    if (/who|names?|personal|list .*visitors|phone|email/.test(value)) {
      return { text: "This review workspace can show visitor totals. Visitor identities are outside the conversation’s scope." };
    }
    return { text: "1 visitor is checked in at " + project + ".", sources: ["Visitor register"] };
  }
  if (role === "gate") {
    if (/tomorrow|15 dec|2026-12-15/.test(value) && ["expected", "directions"].includes(intent)) {
      return { text: "The second review day has no published locations yet. Check the schedule with Site Management." };
    }
    const answer = gateAnswer(intent, value, read, sessionVisits);
    if (answer) return answer;
  }
  if (intent === "order-draft" || intent === "schedule-draft" || intent === "hire-draft" || intent === "offhire-draft" || intent === "payment-draft") {
    return { text: intent === "payment-draft"
      ? "INV-2118 has an open discrepancy. You can stage a payment draft for Finance review."
      : "Enter the details to stage a review draft. Confirm it before the draft is kept in this conversation.",
      workDraft: intent };
  }
  if (intent === "bulk") return { text: "Review and edit the location proposal before sharing it with Site Management.", action: "bulk" };
  if (intent === "equipment" || intent === "offhire") {
    return { text: "Physical location and hire status are recorded separately.",
      tables: [datum("Equipment activity", ["Asset", "Description", "Physical status", "Hire milestone"], [
        ["PL-014", "Roller", "On site", "Off-hire effective · collection waiting"],
        ["CP-011", "Compacting plate", "On site", "On hire · collection unconfirmed"],
      ])], sources: ["PL-014", "CP-011"] };
  }
  if (intent === "site-activity" || intent === "schedule" || intent === "expected" || intent === "directions" || intent === "onsite") {
    const programme = read.programme();
    const pending = programme.filter(row => row.unallocated > 0).length;
    const counts = /how many|count|need a location|need.*locations/.test(value);
    return {
      text: counts ? pending + (pending === 1 ? " activity still needs a location assignment." : " activities still need a location assignment.")
        : "Scheduled work and destination assignments for " + reviewDay + ".",
      tables: [datum("Site programme", ["Order", "Activity", "Scheduled", "Assigned location"],
        programme.map(row => [row.order, row.activity, row.quantity, row.location]))],
      sources: programme.map(row => row.order),
    };
  }
  if (intent === "site-damage") {
    return { text: "One equipment repair event is recorded.",
      tables: [datum("Damage and repair", ["Asset", "Event", "Outcome"], [["PL-014", "Hydraulic seal damage", "Repair recorded"]])], sources: ["PL-014"] };
  }
  if (intent === "fulfilment") {
    const reference = value.match(/\bpo-\d+\b/)?.[0].toUpperCase();
    const programme = read.programme().filter(row => !reference || row.order === reference);
    if (!programme.length) return { text: "The reviewed records don’t include an accepted quantity for that order. Its remaining quantity can’t be calculated here." };
    return { text: "The purchase order programme is available. Approved received quantities for these orders are unrecorded, so outstanding quantities cannot be confirmed.",
      tables: [datum("Order fulfilment", ["Order", "Ordered", "Received", "Outstanding"],
        programme.map(row => [row.order, row.quantity, "Unrecorded", "Unconfirmed"]))],
      sources: programme.map(row => row.order) };
  }
  if (intent === "supplier-late") {
    return { text: role === "company" ? "Alderbank Works has one recorded late collection. Supplier timing is unrecorded for Capstone Vistry."
      : "One supplier collection was recorded after its agreed window.",
      tables: [datum("Supplier collection performance", ["Project", "Supplier", "Asset", "Agreed window ends", "Gate OUT", "Variance"],
        [[primaryProject, "Example Equipment Hire", "EL-008", "09:00", "09:40", "40 min late"]])], sources: ["EL-008", "G-0458"] };
  }
  const range = financeRange(value);
  if (["payments", "costs", "hire-cost", "repair-cost", "cross-project"].includes(intent) && !range) {
    return { text: "No reconciliation records fall in that review date range. An empty range doesn’t establish that spending was zero." };
  }
  if (intent === "payments") {
    return { text: "There is no recorded payment for INV-2118 in these review records. The amount paid is unknown.",
      tables: [datum("Payment status", ["Invoice", "Invoiced", "Paid", "Status"], [["INV-2118", "£12,500.00", "Unknown", "Unconfirmed"]])],
      sources: ["INV-2118"], range: range ?? undefined };
  }
  if (intent === "hire-cost") {
    return { text: "Hire status and physical status can differ. Charges cannot be calculated without the applicable hire terms.",
      tables: [datum("Hire and physical status", ["Asset", "Hire status", "Physical status", "Note", "Hire reference"], read.hire())],
      sources: ["H-014", "PL-014", "CP-011"] };
  }
  if (intent === "repair-cost") {
    return { text: "The repair is recorded. No authorised invoice amount is linked, so repair expenditure is unknown.",
      tables: [datum("Repair expenditure", ["Asset", "Event", "Amount", "Source availability"], read.repair())], sources: ["PL-014"] };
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
