export const reviewRoles = {
  gate: { label: "Traffic Marshal", work: "Vehicles", actor: "Casey Reed" },
  site: { label: "Site Management", work: "Allocations", actor: "Morgan Hale" },
  procurement: { label: "Procurement", work: "Orders", actor: "Riley Shah" },
  finance: { label: "Finance", work: "Reconciliation", actor: "Avery Foster" },
  company: { label: "Company Admin", work: "Projects", actor: "Robin Morgan" },
  owner: { label: "Platform Owner", work: "Platform records", actor: "Alex Bennett" },
} as const;

export type ReviewRole = keyof typeof reviewRoles;
export type ReviewView = "overview" | "work" | "allocations" | "ask" | "notifications";

export function reviewHref(role: ReviewRole, view: ReviewView = "overview") {
  return `/review?role=${role}&view=${view}`;
}

export function reviewNavigation(role: ReviewRole): { view: ReviewView; label: string }[] {
  return [
    { view: "overview", label: "Overview" },
    { view: "work", label: reviewRoles[role].work },
    ...(role === "gate" ? [{ view: "allocations" as const, label: "Allocations" }] : []),
    { view: "ask", label: "Ask Flowgrithm" },
    { view: "notifications", label: "Notifications" },
  ];
}

export function resolveReviewRole(value: string | string[] | undefined): ReviewRole {
  return typeof value === "string" && Object.hasOwn(reviewRoles, value) ? value as ReviewRole : "gate";
}

export function resolveReviewView(role: ReviewRole, value: string | string[] | undefined): ReviewView {
  return reviewNavigation(role).find(({ view }) => view === value)?.view ?? "overview";
}
