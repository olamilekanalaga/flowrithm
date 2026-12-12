export type AiSuggestionRole = "gate" | "site" | "procurement" | "finance" | "company" | "owner";

export type AiSuggestionInteraction = {
  suggestionId: string;
  occurredAt: string;
  successful?: boolean;
};

export type AiSuggestionFacts = {
  typeOneLoadsToday?: number;
  onSiteVehicles?: number;
  evidenceExceptions?: number;
  needsLocations?: number;
  awaitingHireCollections?: number;
  unresolvedDiscrepancies?: number;
  unusedInvitations?: number;
  expiringSubscriptions?: number;
  pendingRegistrations?: number;
  leadsAwaitingFollowUp?: number;
  failedPayments?: number;
};

type FactName = keyof AiSuggestionFacts;
export type AiSuggestionCandidate = {
  id: string;
  prompt: string;
  role: AiSuggestionRole;
  fact?: FactName;
  requireFact?: boolean;
  shiftStart?: boolean;
  /** A scoped context fact already calculated by the Daily Intelligence report. */
  verifiedContext?: { label: string; count: number };
};

export type AiSuggestion = {
  id: string;
  prompt: string;
  context?: string;
};

type FactDefinition = { roles: readonly AiSuggestionRole[]; label: (count: number) => string };
const quantity = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
const countLabel = (count: number, singular: string, plural: string) =>
  quantity.format(count) + " " + (count === 1 ? singular : plural);

const factsByRole: Record<FactName, FactDefinition> = {
  typeOneLoadsToday: { roles: ["gate"], label: count => countLabel(count, "MOT Type 1 load scheduled today", "MOT Type 1 loads scheduled today") },
  onSiteVehicles: { roles: ["gate", "site"], label: count => countLabel(count, "vehicle currently on site", "vehicles currently on site") },
  evidenceExceptions: { roles: ["gate"], label: count => countLabel(count, "saved evidence exception", "saved evidence exceptions") },
  needsLocations: { roles: ["site"], label: count => countLabel(count, "activity needs a location assignment", "activities need location assignments") },
  awaitingHireCollections: { roles: ["procurement"], label: count => countLabel(count, "off-hired asset awaiting collection", "off-hired assets awaiting collection") },
  unresolvedDiscrepancies: { roles: ["finance"], label: count => countLabel(count, "unresolved discrepancy", "unresolved discrepancies") },
  unusedInvitations: { roles: ["company"], label: count => countLabel(count, "unused invitation", "unused invitations") },
  expiringSubscriptions: { roles: ["company", "owner"], label: count => countLabel(count, "subscription marked as expiring", "subscriptions marked as expiring") },
  pendingRegistrations: { roles: ["owner"], label: count => countLabel(count, "registration awaiting review", "registrations awaiting review") },
  leadsAwaitingFollowUp: { roles: ["owner"], label: count => countLabel(count, "new lead", "new leads") },
  failedPayments: { roles: ["owner"], label: count => countLabel(count, "failed payment record", "failed payment records") },
};

const minute = 60 * 1000;
const day = 24 * 60 * minute;
const londonParts = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric", hourCycle: "h23", weekday: "short", timeZone: "Europe/London",
});

function timing(date: Date) {
  const details = londonParts.formatToParts(date);
  return {
    hour: Number(details.find(part => part.type === "hour")?.value ?? 0),
    weekday: details.find(part => part.type === "weekday")?.value ?? "",
  };
}

function historicalWeight(history: readonly AiSuggestionInteraction[], id: string, now: Date) {
  const current = timing(now);
  return Math.max(-8, Math.min(32, history.slice(-120).reduce((total, interaction) => {
    if (interaction.suggestionId !== id) return total;
    const past = new Date(interaction.occurredAt);
    const age = (now.getTime() - past.getTime()) / day;
    if (!Number.isFinite(age) || age < 0 || age > 90) return total;
    const previous = timing(past);
    const shift = Math.abs(previous.hour - current.hour);
    const closeHours = Math.min(shift, 24 - shift) <= 2;
    const weight = interaction.successful === true ? 8 : interaction.successful === false ? -3 : 3;
    return total + weight * Math.pow(0.5, age / 12) * (closeHours ? 1.3 : 1)
      * (previous.weekday === current.weekday ? 1.16 : 1);
  }, 0)));
}

export function rankAiSuggestions({
  role, candidates, facts = {}, history = [], now = new Date(), limit = 24,
}: {
  role: AiSuggestionRole;
  candidates: readonly AiSuggestionCandidate[];
  facts?: AiSuggestionFacts;
  history?: readonly AiSuggestionInteraction[];
  now?: Date;
  limit?: number;
}): AiSuggestion[] {
  const clock = Number.isFinite(now.getTime()) ? now : new Date(0);
  const current = timing(clock);
  const seen = new Set<string>();
  return candidates.flatMap((candidate, index) => {
    if (candidate.role !== role || seen.has(candidate.id)) return [];
    const definition = candidate.fact ? factsByRole[candidate.fact] : undefined;
    const verified = candidate.verifiedContext;
    const value = verified?.count ?? (candidate.fact && definition?.roles.includes(role) ? facts[candidate.fact] : undefined);
    const hasFact = typeof value === "number" && value > 0 && Number.isFinite(value);
    if (candidate.requireFact && !hasFact) return [];
    seen.add(candidate.id);
    const historyBoost = historicalWeight(history, candidate.id, clock);
    const shiftBoost = candidate.shiftStart && current.hour >= 5 && current.hour <= 10
      && !["Sat", "Sun"].includes(current.weekday) ? 12 : 0;
    return [{
      id: candidate.id,
      prompt: candidate.prompt,
      context: hasFact ? verified?.label ?? definition?.label(value) : undefined,
      score: (hasFact ? 38 + Math.min(value, 15) : 0) + historyBoost + shiftBoost,
      index,
    }];
  }).sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(0, limit)).map(({ id, prompt, context }) => ({ id, prompt, context }));
}
