import Link from "next/link";

export const ownerAiSections = {
  usage: "AI Usage",
  billing: "AI Wallet & Billing",
  questions: "Question Intelligence",
  infrastructure: "AI Infrastructure",
  security: "Security & Diagnostics",
  ask: "Ask Flowgrithm",
} as const;

export function OwnerAiNavigation({ current }: { current?: string }) {
  return <nav className="actions" aria-label="Platform AI">
    {Object.entries(ownerAiSections).map(([slug, label]) => <Link key={slug} href={`/owner/ai/${slug}`}
      aria-current={current === slug ? "page" : undefined}
      className={`button button-${current === slug ? "primary" : "secondary"}`}>{label}</Link>)}
  </nav>;
}
