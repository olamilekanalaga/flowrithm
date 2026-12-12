"use client";

import { useState } from "react";
import type { AskReply } from "./ask-engine";
import { useAskDraft } from "./ask-session";
import { buildDailyIntelligenceReport, getDailyIntelligenceSources } from "./daily-intelligence-data";
import {
  dailyEntitlementScope, dailyQuestion, dailySuggestionForRole, validDailyReportDate, type DailyAskLink,
} from "./daily-suggestion-registry";
import { reviewHref, type ReviewRole } from "./review-navigation";

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function dailyContextLabel(link: DailyAskLink) {
  return validDailyReportDate(link.date) ? dateLabel.format(new Date(link.date + "T00:00:00Z")) : "";
}

export function useDailyAskDraft(role: ReviewRole, context: string, prefill: DailyAskLink | undefined, enabled: boolean) {
  const key = prefill ? [context, prefill.id, prefill.date, prefill.scope, prefill.projectId ?? "scope"].join(":") : context;
  const [draft, setDraft] = useAskDraft(role, key);
  const [usedPrefill, setUsedPrefill] = useState<string>();
  const question = draft || (prefill && enabled && usedPrefill !== key ? dailyQuestion(prefill) : "");

  function setQuestion(value: string) {
    setUsedPrefill(key);
    setDraft(value);
  }

  return [question, setQuestion] as const;
}

/** Older or separately scoped questions need their dated source instead of the current-day demo. */
export function needsDatedAskSource(role: ReviewRole, link: DailyAskLink | undefined) {
  if (!link) return false;
  const scope = dailyEntitlementScope(role, link.projectId);
  return link.scope === "personal" || link.date !== "2026-12-14"
    || (role === "company" ? scope !== "company" : role === "owner" ? scope !== "platform" : scope !== "alderbank-works");
}

export function dailyReportQuestionSelected(link: DailyAskLink | undefined, text: string) {
  return Boolean(link && dailyQuestion(link).localeCompare(text.trim(), "en", { sensitivity: "base" }) === 0);
}

/** Read the dated, role-filtered demo report only after an explicit, authorised send. */
export function answerDailyReportQuestion(role: ReviewRole, link: DailyAskLink, selectedQuestion: boolean): AskReply {
  const definition = dailySuggestionForRole(role, link.id);
  const reportView = link.scope === "personal" ? "my-activity" : "daily-intelligence";
  const sourceLinks = [{
    label: link.scope === "personal" ? "Open My Activity" : "Open Daily Intelligence",
    href: reviewHref(role, reportView),
  }];
  if (!selectedQuestion || !definition) return {
    text: "For this report scope, open Daily Intelligence to review that question’s dated records.",
    range: dailyContextLabel(link),
    sourceLinks,
  };
  const report = buildDailyIntelligenceReport(getDailyIntelligenceSources(), {
    role, date: link.date, scope: link.scope, projectId: link.projectId,
  });
  const matchesScope = report.role === role && report.date === link.date && report.scope === link.scope
    && dailyEntitlementScope(role, report.projectId) === dailyEntitlementScope(role, link.projectId);
  const suggestion = matchesScope && report.suggestions.find(item => item.id === link.id);
  if (!suggestion) return {
    text: "The dated report no longer has a verified finding for this question.",
    range: dailyContextLabel(link),
    sourceLinks,
  };
  const links = (suggestion.evidence ?? []).filter(row => row.href.startsWith("/review?role=" + role + "&"))
    .map(row => ({ label: row.reference, href: row.href }));
  const evidence = [...new Map(links.map(row => [row.href + ":" + row.label, row])).values()].slice(0, 6);
  return {
    text: suggestion.context.replace(/[.!?]$/, "") + ".",

    range: dailyContextLabel(link),
    sourceLinks: [...evidence, { label: definition.manualLabel, href: reviewHref(role, definition.manual) }, ...sourceLinks],
  };
}
