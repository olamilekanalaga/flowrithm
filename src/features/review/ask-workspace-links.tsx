import Link from "next/link";
import { reviewHref, reviewRoles, type ReviewRole } from "./review-navigation";

export function AskWorkspaceLinks({ role }: { role: ReviewRole }) {
  return <nav className="actions" aria-label="Workspace views">
    <Link className="button button-secondary" href={reviewHref(role, "work")}>
      {reviewRoles[role].work}
    </Link>
    <Link className="button button-secondary" href={reviewHref(role, "daily-intelligence")}>Daily Intelligence</Link>
  </nav>;
}
