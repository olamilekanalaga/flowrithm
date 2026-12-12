import type { ReviewRole, ReviewView } from "./review-navigation";

type DailySuggestionDefinition = {
  role: ReviewRole;
  prompt: string;
  manual: ReviewView;
  manualLabel: string;
  shiftStart?: boolean;
};

export const dailySuggestionDefinitions = {
  "gate-type-one-destination": { role: "gate", prompt: "Where should the next MOT Type 1 go?",
    manual: "allocations", manualLabel: "View published allocations", shiftStart: true },
  "gate-onsite-vehicles": { role: "gate", prompt: "Which vehicles are still on site?",
    manual: "work", manualLabel: "Review vehicle visits" },
  "gate-incomplete-visits": { role: "gate", prompt: "Which Gate records need attention?",
    manual: "work", manualLabel: "Review Gate records" },
  "site-location-gap": { role: "site", prompt: "Which deliveries have no approved location instructions?",
    manual: "work", manualLabel: "Review location allocations", shiftStart: true },
  "site-onsite-vehicles": { role: "site", prompt: "Which vehicles are still on site?",
    manual: "work", manualLabel: "Review site operations" },
  "site-collections": { role: "site", prompt: "Which off-hired assets are awaiting collection?",
    manual: "work", manualLabel: "Review Site Management records" },
  "procurement-collections": { role: "procurement", prompt: "Which equipment is awaiting collection?",
    manual: "work", manualLabel: "Review procurement records" },
  "procurement-delivery-balance": { role: "procurement", prompt: "Which purchase orders still have deliveries outstanding?",
    manual: "work", manualLabel: "Review outstanding orders" },
  "procurement-supplier-punctuality": { role: "procurement", prompt: "Which supplier collections were late?",
    manual: "work", manualLabel: "Review supplier activity" },
  "finance-reconcile-now": { role: "finance", prompt: "Which invoices require reconciliation?",
    manual: "work", manualLabel: "Review reconciliation" },
  "finance-unpaid-invoices": { role: "finance", prompt: "Which supplier invoice payments need verification?",
    manual: "work", manualLabel: "Review supplier invoices" },
  "company-project-variances": { role: "company", prompt: "Which authorised projects have unresolved financial discrepancies?",
    manual: "work", manualLabel: "Review company projects" },
  "company-supplier-collections": { role: "company", prompt: "Which suppliers regularly collect equipment late?",
    manual: "work", manualLabel: "Review company activity" },
  "owner-pending-registrations": { role: "owner", prompt: "Which companies are awaiting verification?",
    manual: "work", manualLabel: "Review company registrations" },
  "owner-payment-failures": { role: "owner", prompt: "Show failed subscription payments",
    manual: "subscriptions", manualLabel: "Review subscription payments" },
  "owner-provider-alerts": { role: "owner", prompt: "Which AI provider alerts need attention?",
    manual: "ai-infrastructure", manualLabel: "Review platform infrastructure" },
} as const satisfies Record<string, DailySuggestionDefinition>;

export type DailySuggestionId = keyof typeof dailySuggestionDefinitions;
export type DailyReportScope = "role" | "personal";
export type DailyAskLink = { id: DailySuggestionId; date: string; projectId?: string; scope: DailyReportScope };
export type DailySuggestionRow = {
  id: string; prompt: string; context: string; count: number;
  evidence?: readonly { reference: string; href: string }[];
};

export function dailySuggestionForRole(role: ReviewRole, id: string): DailySuggestionDefinition | undefined {
  if (!Object.hasOwn(dailySuggestionDefinitions, id)) return;
  const definition = dailySuggestionDefinitions[id as DailySuggestionId];
  return definition.role === role ? definition : undefined;
}

export function validDailyReportDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value + "T");
}

export function dailyEntitlementScope(role: ReviewRole, projectId?: string) {
  if (role === "owner") return projectId ? undefined : "platform";
  if (!projectId) return role === "company" ? "company" : "alderbank-works";
  if (projectId === "alderbank" || projectId === "alderbank-works") return "alderbank-works";
  // Departmental Daily Intelligence exposes only Alderbank Works in this review.
  if (role !== "company") return undefined;
  if (projectId === "all") return "company";
  if (projectId === "capstone" || projectId === "capstone-vistry") return "capstone-vistry";
  if (projectId === "rochester" || projectId === "kingsmere") return projectId;
  return undefined;
}

export function resolveDailyAskLink(
  role: ReviewRole, id: string | undefined, date: string | undefined, projectId?: string, scope = "role",
): DailyAskLink | undefined {
  if (!id || !date || !validDailyReportDate(date) || !dailySuggestionForRole(role, id)
    || !dailyEntitlementScope(role, projectId) || (scope !== "role" && scope !== "personal")
    || (role === "owner" && scope === "personal")) return;
  return { id: id as DailySuggestionId, date, scope, ...(projectId ? { projectId } : {}) };
}

export function dailyQuestion(link: DailyAskLink) {
  return dailySuggestionDefinitions[link.id].prompt;
}
