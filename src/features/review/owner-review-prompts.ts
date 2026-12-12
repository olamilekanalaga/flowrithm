import type { AskReply, AskTable } from "./ask-engine";
import { ownerMetrics, pounds, type AdminDraft, type AdminReviewState } from "./admin-review-data";
import { reviewHref, type ReviewView } from "./review-navigation";

type OwnerAnswer = Omit<AskReply, "draft"> & { draft?: AdminDraft };
type Company = AdminReviewState["companies"][number];

const reviewDate = "2026-12-14";
const reviewMonth = reviewDate.slice(0, 7);
const monthName = "December 2026";
const monthToDate = "1–14 December 2026";
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthWords = months.flatMap(month => [month, month.slice(0, 3)]).join("|").toLowerCase();
const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

const destinations = {
  overview: "Overview",
  work: "Companies",
  subscriptions: "Subscriptions",
  revenue: "Revenue",
  leads: "Leads",
  "ai-usage": "AI Usage",
  "ai-infrastructure": "AI Infrastructure",
  "question-intelligence": "Question Intelligence",
  "daily-intelligence": "Daily Intelligence",
  security: "Security & Diagnostics",
  notifications: "Notifications",
  settings: "Settings",
} as const satisfies Partial<Record<ReviewView, string>>;

type Destination = keyof typeof destinations;

function reply(text: string, views: Destination[] = []): OwnerAnswer {
  return { text, sourceLinks: views.map(view => ({ label: destinations[view], href: reviewHref("owner", view) })) };
}

function table(title: string, columns: string[], rows: string[][]): AskTable {
  return { title, columns, rows };
}

function displayDateKey(value: string) {
  const match = value.match(/^(\d{1,2}) ([a-z]{3}) (\d{4})$/i);
  if (!match) return "";
  const month = months.findIndex(label => label.slice(0, 3).toLowerCase() === match[2].toLowerCase()) + 1;
  return month ? match[3] + "-" + String(month).padStart(2, "0") + "-" + match[1].padStart(2, "0") : "";
}

function requestedMonth(text: string) {
  if (/\b(?:last|previous) month\b/.test(text)) return "2026-11";
  if (/\bnext month\b/.test(text)) return "2027-01";
  const iso = text.match(/\b(\d{4}-(?:0[1-9]|1[0-2]))(?:-\d{2})?\b/);
  if (iso) return iso[1];
  const planned = text.match(new RegExp(`\\b(?:for|in|during|month of|report(?:ing period)?)\\s+(${monthWords})(?:\\s+(\\d{4}))?\\b`))
    ?? text.match(new RegExp(`\\b(${monthWords})\\s+(\\d{4})\\b`));
  if (!planned) return reviewMonth;
  const month = months.findIndex(value => value.toLowerCase() === planned[1] || value.slice(0, 3).toLowerCase() === planned[1]) + 1;
  return month ? (planned[2] ?? "2026") + "-" + String(month).padStart(2, "0") : reviewMonth;
}

function isInMonth(value: string, month = reviewMonth) {
  const key = displayDateKey(value);
  return key.startsWith(month + "-") && (month !== reviewMonth || key <= reviewDate);
}

function unavailableMonth(month: string, view: Destination): OwnerAnswer {
  return reply(`${monthLabel.format(new Date(month + "-01T00:00:00Z"))} has no SaaS snapshot in this review. The available reporting period is ${monthToDate}.`, [view]);
}

function companyMatches(state: AdminReviewState, text: string) {
  const words = new Set(text.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/));
  const references: string[] = text.match(/\bco-\d+\b/g) ?? [];
  const direct = state.companies.filter(company => references.includes(company.id.toLowerCase())
    || text.includes(company.name.toLowerCase().replace(/\s+ltd\.?$/, "")));
  if (direct.length || references.length) return direct;
  return state.companies.filter(company => words.has(company.name.toLowerCase().split(" ")[0]));
}

function companyRows(companies: Company[]) {
  return companies.map(company => [
    company.id, company.name, company.verified ? "Verified" : "Awaiting verification", company.status,
  ]);
}

function companyList(companies: Company[], text: string, title = "Company registrations"): OwnerAnswer {
  return {
    ...reply(text, ["work"]),
    ...(companies.length > 0 ? { tables: [table(title, ["Reference", "Company", "Representative email", "Registration"], companyRows(companies))] } : {}),
    sources: companies.map(company => company.id),
  };
}

function draftApproval(state: AdminReviewState, matches: Company[], targeted: boolean): OwnerAnswer {
  if (matches.length > 1) return companyList(matches, "Which single company registration should I prepare?", "Matching registrations");
  if (matches.length === 1) {
    const company = matches[0];
    if (company.status !== "Pending") return companyList(matches, company.name + " is already approved.");
    if (!company.verified) return companyList(matches, company.name + " is awaiting representative email verification. Approval becomes available after verification.");
    return {
      ...companyList(matches, "Review " + company.name + " and confirm with the approval form."),
      draft: { operation: "review_company_registration", fields: { company: company.id } },
    };
  }
  if (targeted) return reply("No company registration matches that name or reference. Choose a verified registration from Companies.", ["work"]);
  const eligible = state.companies.filter(company => company.status === "Pending" && company.verified);
  if (!eligible.length) return reply("No verified company registrations are awaiting approval.", ["work"]);
  return {
    ...companyList(eligible, "Which verified company registration should I prepare?", "Eligible for approval"),
    draft: { operation: "review_company_registration", fields: { company: "" } },
  };
}

function canIdentifyApprovalTarget(text: string) {
  return text.replace(/\b(?:please|could|can|you|prepare|draft|start|approve|approval|for|a|an|the|pending|verified|email|company|companies|registration|application|this|now|review|to)\b/g, "")
    .replace(/[^a-z0-9]+/g, "").length > 0;
}

function subscriptions(state: AdminReviewState, text: string): OwnerAnswer {
  const targetCompany = companyMatches(state, text);
  const expiry = /\b(?:expir\w*|renew\w*)\b/.test(text);
  const cancellation = /\bcancell?\w*\b/.test(text);
  const failure = /\b(?:fail\w*|declin\w*)\b/.test(text);
  const activeOnly = /\bactive\b/.test(text);
  const expectedMonth = requestedMonth(text);
  const nextDays = text.match(/\bnext\s+(\d{1,2})\s+days?\b/)?.[1];
  const explicitPeriod = /\b(?:last|next|previous|this) month\b|\b\d{4}-\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}\b/i.test(text)
    || expectedMonth !== reviewMonth;
  const rangeEnd = nextDays
    ? new Date(Date.parse(reviewDate) + Math.min(90, Number(nextDays)) * 86_400_000).toISOString().slice(0, 10)
    : null;
  const renewing = /\brenew\w*\b/.test(text);
  const matching = state.subscriptions.filter(item => {
    if (targetCompany.length > 0 && !targetCompany.some(company => company.name === item.company)) return false;
    const date = displayDateKey(item.date);
    if (rangeEnd && (date < reviewDate || date > rangeEnd)) return false;
    if (explicitPeriod && !date.startsWith(expectedMonth + "-")) return false;
    if (expiry) return item.state === "Expiring" || (renewing && item.state === "Active");
    if (cancellation) return item.state === "Cancelled";
    if (failure) return item.state === "Payment failed";
    if (activeOnly) return item.state === "Active" || item.state === "Expiring";
    return true;
  });
  if (!matching.length) return reply("No recorded subscription entries match these filters in the review.", ["subscriptions"]);
  return {
    ...reply(`${matching.length} matching SaaS subscription ${matching.length === 1 ? "record" : "records"}.`, ["subscriptions"]),
    ...(explicitPeriod ? { range: monthLabel.format(new Date(expectedMonth + "-01T00:00:00Z")) } : {}),
    tables: [table("SaaS subscription records", ["Reference", "Company", "Project", "Status", "Monthly amount", "Date"],
      matching.map(item => [item.id, item.company, item.project, item.state, pounds.format(item.monthly), item.date]))],
    sources: matching.map(item => item.id),
  };
}

function leadReport(state: AdminReviewState, text: string): OwnerAnswer {
  const month = requestedMonth(text);
  if (month !== reviewMonth) return unavailableMonth(month, "leads");
  const demoOnly = /\bdemo\b/.test(text);
  const followUp = /follow[- ]?up|need\w* attention|to contact/.test(text);
  const leads = state.leads.filter(lead => isInMonth(lead.date) && (!demoOnly || lead.type === "Demo")
    && (!followUp || lead.stage === "New" || lead.stage === "Contacted"));
  if (!leads.length) return reply("No recorded leads match these filters for " + monthToDate + ".", ["leads"]);
  const noun = demoOnly ? "demo request" : "lead";
  const subject = `${leads.length} ${noun}${leads.length === 1 ? "" : "s"}`;
  return {
    ...reply(`${subject} ${followUp ? (leads.length === 1 ? "needs follow-up" : "need follow-up") : "recorded"} for ${monthToDate}.`, ["leads"]),
    range: monthToDate,
    tables: [table(followUp ? "Leads requiring follow-up" : "Platform leads", ["Reference", "Company", "Type", "Stage", "Date"],
      leads.map(item => [item.id, item.company, item.type, item.stage, item.date]))],
    sources: leads.map(item => item.id),
  };
}

function monthlyReport(state: AdminReviewState, text: string): OwnerAnswer {
  const month = requestedMonth(text);
  if (month !== reviewMonth) return unavailableMonth(month, "revenue");
  const { registered, pending, active, mrr } = ownerMetrics(state);
  const inPeriod = state.subscriptions.filter(item => isInMonth(item.date));
  const activeSubscriptions = state.subscriptions.filter(item => item.state === "Active" || item.state === "Expiring");
  const cancelled = inPeriod.filter(item => item.state === "Cancelled");
  const failed = inPeriod.filter(item => item.state === "Payment failed");
  const leads = state.leads.filter(item => isInMonth(item.date));
  const demos = leads.filter(item => item.type === "Demo");
  const report = table("Monthly SaaS performance · " + monthName, ["Metric", "Recorded", "Basis"], [
    ["Registered companies", String(registered), "Current company register"],
    ["Registrations pending review", String(pending), "Current company register"],
    ["Verified registrations ready for approval", String(state.companies.filter(item => item.verified && item.status === "Pending").length), "Current verification state"],
    ["Active project subscriptions", String(active), "Active and expiring subscription snapshot"],
    ["Expiring subscriptions", String(activeSubscriptions.filter(item => item.state === "Expiring").length), "Current subscription snapshot"],
    ["Monthly recurring revenue (MRR)", pounds.format(mrr), "Monthly amounts on active and expiring subscriptions"],
    ["Annualised recurring revenue (ARR)", pounds.format(mrr * 12), "12 × current MRR"],
    ["Cancelled subscriptions", String(cancelled.length), monthToDate],
    ["Failed subscription payments", String(failed.length), monthToDate],
    ["Demo requests", String(demos.length), monthToDate],
    ["Leads requiring follow-up", String(leads.filter(item => item.stage === "New" || item.stage === "Contacted").length), "New or contacted leads in the period"],
    ["Subscription cash collected", "Unavailable", "Payment amounts received are absent from the review snapshot"],
  ]);

  return {
    ...reply("SaaS performance for " + monthToDate + ". Recurring revenue is based on the current subscription snapshot.", ["work", "subscriptions", "revenue", "leads"]),
    range: monthToDate, tables: [report], sources: [...new Set([
      ...state.companies.map(item => item.id), ...activeSubscriptions.map(item => item.id), ...cancelled.map(item => item.id),
      ...failed.map(item => item.id), ...leads.map(item => item.id),
    ])],
  };
}

function recurringRevenue(state: AdminReviewState, annual: boolean): OwnerAnswer {
  const { mrr, active } = ownerMetrics(state);
  const activeSubscriptions = state.subscriptions.filter(item => item.state === "Active" || item.state === "Expiring");
  const title = annual ? "Annualised recurring revenue" : "Monthly recurring revenue";
  return {
    ...reply(title + " is " + pounds.format(annual ? mrr * 12 : mrr) + " in the current snapshot.", ["revenue", "subscriptions"]),
    range: "As of 14 December 2026",
    tables: [table("SaaS recurring revenue", ["Metric", "Recorded", "Basis"], [
      ["Current active project subscriptions", String(active), "Active and expiring"],
      ["Monthly recurring revenue (MRR)", pounds.format(mrr), "Monthly subscription amounts"],
      ["Annualised recurring revenue (ARR)", pounds.format(mrr * 12), "12 × MRR"],
    ])],
    sources: activeSubscriptions.map(item => item.id),
  };
}

function navigationFrom(text: string): Destination | undefined {
  if (!/^(?:please\s+)?(?:open|go to|take me to|navigate to|visit)\b/.test(text)) return;
  if (/\b(?:security|diagnostics|incident)\b/.test(text)) return "security";
  if (/\bquestion intelligence\b/.test(text)) return "question-intelligence";
  if (/\bdaily intelligence\b/.test(text)) return "daily-intelligence";
  if (/\binfrastructure\b/.test(text)) return "ai-infrastructure";
  if (/\bai usage\b/.test(text)) return "ai-usage";
  if (/\b(?:revenue|billing)\b/.test(text)) return "revenue";
  if (/\bsubscriptions?\b/.test(text)) return "subscriptions";
  if (/\b(?:leads?|demo requests?)\b/.test(text)) return "leads";
  if (/\b(?:companies|company|registrations?)\b/.test(text)) return "work";
  if (/\bnotifications?\b/.test(text)) return "notifications";
  if (/\bsettings\b/.test(text)) return "settings";
  if (/\b(?:overview|dashboard)\b/.test(text)) return "overview";
}

export function answerOwnerReview(state: AdminReviewState, raw: string, previous?: AdminDraft | null): OwnerAnswer {
  const text = raw.trim().toLowerCase().replaceAll("’", "'");
  if (/\b(?:raw (?:conversations?|messages?)|conversation history|credentials?|passwords?|secrets?|service.role|api keys?|system prompt|database)\b/.test(text)) {
    return reply("This request is outside the scope of Ask Flowgrithm. Use Security & Diagnostics for structured incident records.", ["security"]);
  }
  if (/\b(?:purchase orders?|supplier invoices?|invoices?|visitors?|traffic marshals?|hires?|tenant operational|project expenditures?|customer financial|deliveries|delivery|invitations?|invite|employees?|equipment|vehicles?|operational records|project costs?)\b|\b(?:assign\b.*\brole|create\b.*\bproject)\b/.test(text)) {
    return reply("This request is outside the scope of the Platform Owner workspace. Company accounts and SaaS subscription records are available.", ["work", "subscriptions"]);
  }
  if (previous?.operation === "review_company_registration" && /^(?:please )?(?:cancel|discard|forget)(?: (?:that|the|this|approval|draft|request))*[.!?]?$/.test(text)) {
    return reply("Approval draft discarded.");
  }

  const company = companyMatches(state, text);
  const askingApproval = /^(?:please\s+|(?:can|could)\s+you\s+)?(?:approve|prepare|draft|start)\b/.test(text)
    && /\b(?:approve|approval)\b/.test(text);
  if (previous?.operation === "review_company_registration" && /^(?:yes|confirm|approve|continue)(?: this| that| please)?[.!?]?$/.test(text)) {
    const choice = state.companies.filter(item => item.id === previous.fields.company);
    return draftApproval(state, choice, false);
  }
  if (askingApproval) {
    if (/\b(?:all|each|every|both)\b/.test(text)) return draftApproval(state, [], false);
    return draftApproval(state, company, canIdentifyApprovalTarget(text));
  }
  if (previous?.operation === "review_company_registration" && company.length && !/^(?:what|which|show|list|open|how|compare|generate|report)\b/.test(text)) {
    return draftApproval(state, company, true);
  }

  const navigation = navigationFrom(text);
  if (navigation) return reply(destinations[navigation] + " is available in the private owner workspace.", [navigation]);
  if (/^(?:please\s+)?(?:refund|charge|renew|suspend|reject|verify|cancel)\b/.test(text)) {
    return reply("That change requires the appropriate manual owner workflow.", /subscription|payment/.test(text) ? ["subscriptions"] : ["work"]);
  }
  if (/\b(?:report|summary|export|performance)\b/.test(text) && !/\b(?:lead|verification|incident)\w*\b/.test(text)) {
    return monthlyReport(state, text);
  }
  if (/\b(?:await\w*|verification|verified|unverified|pending|approved)\b/.test(text) && !/\b(?:leads?|payments?|subscriptions?)\b/.test(text)) {
    if (/\bco-\d+\b/.test(text) && !company.length) return reply("No company registration matches that reference.", ["work"]);
    const pending = /\b(?:pending|await\w*)\b/.test(text);
    const approved = /\bapproved\b/.test(text) && !pending;
    const verified = /\bverified\b/.test(text) && !/\b(?:unverified|not verified)\b/.test(text);
    const unverified = /\b(?:unverified|not verified)\b/.test(text);
    const records = state.companies.filter(item => (!pending && !approved || item.status === (approved ? "Approved" : "Pending"))
      && (!verified || item.verified) && (!unverified || !item.verified)
      && (!company.length || company.some(match => match.id === item.id)));
    const label = approved ? "approved" : pending ? "pending" : verified ? "verified" : unverified ? "unverified" : "matching";
    return companyList(records, records.length
      ? `${records.length} ${label} ${records.length === 1 ? "registration" : "registrations"}.`
      : "No company registrations match these filters.", "Company verification");
  }
  if (/\b(?:leads?|demo requests?|follow[- ]?up)\b/.test(text)) return leadReport(state, text);
  if (/\b(?:annual\w*|monthly|mrr|arr|recurring|revenue)\b/.test(text) && !/\b(?:cash|collected|received|paid|failed)\b/.test(text)) {
    const month = requestedMonth(text);
    return month !== reviewMonth ? unavailableMonth(month, "revenue") : recurringRevenue(state, /\b(?:annual\w*|arr)\b/.test(text));
  }
  if (/\b(?:cash|collected revenue|revenue received|payments? received|payments? collected)\b/.test(text)) {
    return reply("The review has recurring subscription amounts and failed payment statuses. A cash receipts ledger is unavailable.", ["revenue", "subscriptions"]);
  }
  if (/\b(?:subscriptions?|renew\w*|expir\w*|cancell?\w*|failed.*payment|payment.*failed)\b/.test(text)) return subscriptions(state, text);
  if (/\b(?:registered|companies|company register)\b/.test(text)) {
    const records = company.length ? company : state.companies;
    return companyList(records, `${records.length} registered ${records.length === 1 ? "company" : "companies"} in the current snapshot.`);
  }
  return reply("Ask about company verification, SaaS subscriptions, recurring revenue, leads or a monthly SaaS performance report.",
    ["work", "subscriptions", "revenue", "leads"]);
}
