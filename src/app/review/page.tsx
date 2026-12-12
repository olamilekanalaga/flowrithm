import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resolveDailyAskLink } from "@/features/review/daily-suggestion-registry";
import { ReviewWorkspace } from "@/features/review/review-workspace";
import { resolveReviewRole, resolveReviewView } from "@/features/review/review-navigation";

export const metadata: Metadata = {
  title: "Interactive Review",
  description: "Explore fictional Flowgrithm project workspaces, allocations, camera capture and Ask Flowgrithm.",
  robots: { index: false, follow: false },
};

type ReviewParams = {
  role?: string | string[]; view?: string | string[]; group?: string | string[]; location?: string | string[];
  suggestion?: string | string[]; date?: string | string[]; project?: string | string[]; reportScope?: string | string[];
};

function selection(value: string | string[] | undefined) {
  return typeof value === "string" && /^[a-z\d-]{1,80}$/i.test(value) ? value : undefined;
}

export default async function ReviewPage({ searchParams }: { searchParams: Promise<ReviewParams> }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  const { role, view, group, location, suggestion, date, project, reportScope } = await searchParams;
  const workspace = resolveReviewRole(role);
  const activeView = resolveReviewView(workspace, view);
  const dailySuggestion = activeView === "ask" && (project === undefined || typeof project === "string")
    && (reportScope === undefined || typeof reportScope === "string")
    ? resolveDailyAskLink(workspace, selection(suggestion), selection(date), project, reportScope)
    : undefined;
  return <ReviewWorkspace role={workspace} view={activeView}
    group={selection(group)} location={selection(location)} dailySuggestion={dailySuggestion} />;
}
