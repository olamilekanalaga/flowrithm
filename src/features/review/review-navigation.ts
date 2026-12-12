export const reviewRoles = {
  gate: { label: "Traffic Marshal", work: "Vehicles", actor: "Casey Reed" },
  site: { label: "Site Management", work: "Allocations", actor: "Morgan Hale" },
  procurement: { label: "Procurement", work: "Orders", actor: "Riley Shah" },
  finance: { label: "Finance", work: "Reconciliation", actor: "Avery Foster" },
  company: { label: "Company Admin", work: "Projects", actor: "Robin Morgan" },
  owner: { label: "Platform Owner", work: "Companies", actor: "Alex Bennett" },
} as const;

export type ReviewRole = keyof typeof reviewRoles;
export type ReviewView = "overview" | "profile" | "work" | "allocations" | "ask" | "notifications" | "plans" | "ai-usage" | "ai-wallet"
  | "daily-intelligence" | "my-activity"
  | "subscriptions" | "revenue" | "leads" | "question-intelligence" | "ai-infrastructure" | "security" | "settings";
type ReviewNavItem = { view: ReviewView; label: string };

const ownerNavigation: ReviewNavItem[] = [
  { view: "overview", label: "Overview" },
  { view: "daily-intelligence", label: "Daily Intelligence" },
  { view: "ask", label: "Ask Flowgrithm" },
  { view: "work", label: "Companies" },
  { view: "subscriptions", label: "Subscriptions" },
  { view: "revenue", label: "Revenue" },
  { view: "leads", label: "Leads" },
  { view: "ai-usage", label: "AI Usage" },
  { view: "question-intelligence", label: "Question Intelligence" },
  { view: "ai-infrastructure", label: "AI Infrastructure" },
  { view: "security", label: "Security & Diagnostics" },
  { view: "notifications", label: "Notifications" },
  { view: "settings", label: "Settings" },
  { view: "profile", label: "Profile" },
];

export function reviewHref(role: ReviewRole, view: ReviewView = "overview") {
  return `/review?role=${role}&view=${view}`;
}

export function reviewNavigation(role: ReviewRole): ReviewNavItem[] {
  if (role === "owner") return ownerNavigation;
  return [
    { view: "overview", label: "Overview" },
    { view: "daily-intelligence", label: "Daily Intelligence" },
    { view: "ask", label: "Ask Flowgrithm" },
    { view: "my-activity", label: "My Activity" },
    { view: "work", label: reviewRoles[role].work },
    ...(role === "gate" ? [{ view: "allocations" as const, label: "Allocations" }] : []),
    { view: "ai-usage", label: role === "company" ? "AI access and usage" : "My AI usage" },
    ...(role === "company" ? [{ view: "ai-wallet" as const, label: "AI Wallet and Billing" }, { view: "plans" as const, label: "Plans" }] : []),
    { view: "notifications", label: "Notifications" },
    { view: "profile", label: "Profile" },
  ];
}

export function resolveReviewRole(value: string | string[] | undefined) {
  return typeof value === "string" && Object.hasOwn(reviewRoles, value) ? value as ReviewRole : "gate";
}

export function resolveReviewView(role: ReviewRole, value: string | string[] | undefined): ReviewView {
  return reviewNavigation(role).find(({ view }) => view === value)?.view ?? "daily-intelligence";
}
