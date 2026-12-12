"use client";

import Link from "next/link";
import { useState } from "react";
import { Notice } from "@/components/ui";
import { aiFallback, type AiUnavailableReason } from "@/lib/saas/ai-runtime";
import { aiAvailability, recordReviewInteraction, useAiCommercial } from "./ai-commercial-data";
import { completeQuestionInteraction, recordQuestionInteraction, setQuestionInteractionFeedback } from "./ai-oversight-data";
import { reviewHref, type ReviewRole } from "./review-navigation";

const unavailableReasons = {
  "project-disabled": "disabled",
  "employee-disabled": "access-disabled",
  "company-disabled": "disabled",
  "scope-denied": "access-disabled",
  "allowance-exhausted": "allowance-exhausted",
  "provider-unavailable": "outage",
} as const satisfies Record<string, AiUnavailableReason>;

type Availability = ReturnType<typeof aiAvailability>;

export function useReviewAiAccess(role: ReviewRole, projectScope?: string) {
  return aiAvailability(useAiCommercial(), role, projectScope);
}

export function ReviewAiUnavailable({ role, status }: { role: ReviewRole; status: Availability }) {
  if (status.available) return null;
  const reason = status.reason in unavailableReasons ? unavailableReasons[status.reason as keyof typeof unavailableReasons] : "disabled";
  const fallback = aiFallback(reason);
  return <div role="status">
    <Notice title={fallback.title} tone="warning">{fallback.message}</Notice>
    <div className="actions">
      <Link className="button button-secondary" href={reviewHref(role, "work")}>Continue manually</Link>
      <Link className="button button-secondary" href={reviewHref(role, "ai-usage")}>View AI usage</Link>
    </div>
  </div>;
}

export function reviewAnswerOutcome(text: string) {
  if (/outside (?:the scope|your|this|the conversation)|are restricted|is restricted|permission denied|can only access/i.test(text)) return "denied";
  if (/don.t have enough detail|no supported/iu.test(text)) return "unsupported";
  return "answered";
}

export function meterReviewReply({
  role, scope, requestId, prompt, response, outcome, selectedSuggestion, images, needsModel, fromDaily, elapsedMs,
}: {
  role: ReviewRole; scope?: string; requestId: string; prompt: string; response: string;
  outcome: "answered" | "clarification" | "drafted" | "denied" | "unsupported";
  selectedSuggestion?: boolean; images?: number; needsModel: boolean; fromDaily?: boolean; elapsedMs?: number;
}) {
  const category = fromDaily ? "reports" : !needsModel ? "scope" : role === "gate" ? "gate" : role === "site" ? "allocation"
    : role === "procurement" ? "procurement" : role === "finance" ? "finance" : role === "company" ? "administration" : "subscription";
  const diagnosticOutcome = outcome === "denied" ? "permission-denied" : outcome === "unsupported" && !needsModel
    ? "out-of-domain" : outcome === "answered" ? "completed" : outcome === "drafted" ? "draft" : outcome;
  const interactionId = recordQuestionInteraction({
    role, category, outcome: diagnosticOutcome, selectedSuggestion, clarifications: outcome === "clarification" ? 1 : 0, elapsedMs,
  });
  const simulatedModel = needsModel && (outcome === "answered" || outcome === "clarification" || outcome === "drafted");
  recordReviewInteraction({
    role, scope, requestId, outcome, selectedSuggestion, imageCount: simulatedModel ? (images ?? 0) : 0,
    providerRequests: simulatedModel ? (outcome === "drafted" ? 2 : 1) : 0,
    inputTokens: simulatedModel ? Math.ceil(prompt.length / 4) : 0,
    outputTokens: simulatedModel ? Math.ceil(response.length / 4) : 0,
    clarifications: outcome === "clarification" ? 1 : 0,
    questionsAnswered: outcome === "answered" ? 1 : 0,
  });
  return interactionId;
}

export function meterReviewConfirmation(role: ReviewRole, requestId: string, interactionId?: string, scope?: string) {
  recordReviewInteraction({ role, scope, requestId: requestId + ":confirmed", outcome: "completed", completedActions: 1, userMessages: 0 });
  if (interactionId) completeQuestionInteraction(interactionId);
}

export function ReviewAnswerFeedback({ interactionId }: { interactionId: string }) {
  const [feedback, setFeedback] = useState<"helpful" | "unhelpful" | null>(null);
  function vote(value: "helpful" | "unhelpful") {
    setQuestionInteractionFeedback(interactionId, value);
    setFeedback(value);
  }
  return <div className="actions" aria-label="Answer feedback">
    <button type="button" className="button button-secondary" aria-pressed={feedback === "helpful"} onClick={() => vote("helpful")}>Helpful</button>
    <button type="button" className="button button-secondary" aria-pressed={feedback === "unhelpful"} onClick={() => vote("unhelpful")}>Needs review</button>
  </div>;
}
