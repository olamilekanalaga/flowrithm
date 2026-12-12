"use client";

import Link from "next/link";
import { useDemoAiSuggestions, type AiSuggestionInteraction } from "./ai-suggestions";
import type { AiSuggestionCandidate } from "./ai-suggestions-ranking";
import { useReviewAiAccess } from "./ai-review-access";
import {
  dailyEntitlementScope, dailySuggestionForRole, resolveDailyAskLink, type DailyReportScope, type DailySuggestionRow,
} from "./daily-suggestion-registry";
import { reviewHref, type ReviewRole } from "./review-navigation";
import { ReviewMatrix } from "./review-tables";
import styles from "./ai-suggestions.module.css";

export function DailyAiSuggestions({ role, date, projectId, suggestions, history, scope: reportScope = "role" }: {
  role: ReviewRole;
  date: string;
  projectId?: string;
  suggestions: readonly DailySuggestionRow[];
  history?: readonly AiSuggestionInteraction[];
  scope?: DailyReportScope;
}) {
  const scope = dailyEntitlementScope(role, projectId);
  const access = useReviewAiAccess(role, scope);
  const candidates: AiSuggestionCandidate[] = suggestions.flatMap(row => {
    const definition = dailySuggestionForRole(role, row.id);
    if (!definition || !row.context.trim() || !Number.isFinite(row.count) || row.count <= 0) return [];
    return [{
      id: row.id,
      role,
      prompt: definition.prompt,
      shiftStart: definition.shiftStart,
      requireFact: true,
      verifiedContext: { label: row.context, count: row.count },
    }];
  });
  const { suggestions: ranked, recordSelection } = useDemoAiSuggestions(role, history, {
    candidates,
    limit: 6,
    scope: scope === "alderbank-works" ? "Alderbank Works" : scope,
  });

  if (!ranked.length) return null;
  return <section className={styles.daily} aria-label="Contextual suggestions">
    <h2>Contextual suggestions</h2>
    <ReviewMatrix label="Contextual suggestions" columns={["Question", "Context", "Records", "Ask"]}
      rows={ranked.flatMap(row => {
        const definition = dailySuggestionForRole(role, row.id);
        if (!definition) return [];
        const evidence = suggestions.find(suggestion => suggestion.id === row.id)?.evidence
          ?.find(record => record.href.startsWith("/review?role=" + role + "&"));
        const prefill = scope && access.available ? resolveDailyAskLink(role, row.id, date, projectId, reportScope) : undefined;
        const askQuery = prefill && new URLSearchParams({
          suggestion: prefill.id, date: prefill.date, ...(prefill.scope === "personal" ? { reportScope: prefill.scope } : {}), ...(prefill.projectId ? { project: prefill.projectId } : {}),
        });
        return [[
          row.prompt, row.context ?? "—",
          <Link key="manual" className="button button-secondary" href={evidence?.href ?? reviewHref(role, definition.manual)}>
            {definition.manualLabel}
          </Link>,
          askQuery ? <Link key="ask" className="button button-secondary"
            href={reviewHref(role, "ask") + "&" + askQuery.toString()} onClick={() => recordSelection(row.id)}>
            Open in Ask
          </Link> : "—",
        ]];
      })} />
  </section>;
}
