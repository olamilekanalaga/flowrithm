"use client";

import Link from "next/link";
import { Card } from "@/components/ui";
import { ownerMetrics, pounds, projectName, roleLabel, useAdminReview, type AdminReviewRole, type AdminReviewState } from "./admin-review-data";
import { reviewHref, reviewRoles } from "./review-navigation";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";

type OwnerSection = "companies" | "subscriptions" | "revenue" | "leads";

const ukDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
});

const subscriptionDateLabels = {
  Active: "Renews",
  Expiring: "Expires",
  Cancelled: "Cancelled",
  "Payment failed": "Payment failed",
} as const;

function CompanyRecords({ state }: { state: AdminReviewState }) {
  return <>
    <Card title="Company summary">
      <ReviewFactTable label="Company summary" rows={[
        { label: "Projects", value: state.projects.length },
        { label: "Active employee assignments", value: state.memberships.filter(item => item.status === "Assigned").length },
        { label: "Unused invitations", value: state.invitations.filter(item => item.status === "Unused").length },
      ]} />
    </Card>
    <Card title="Projects">
      <ReviewMatrix label="Company projects" columns={["Project", "Location", "Subscription", "Renews", "Monthly rate"]}
        rows={state.projects.map(project => [
          project.name, project.location, project.subscription, project.renewal,
          project.subscription === "Inactive" ? "—" : pounds.format(project.monthly),
        ])} empty="No projects recorded" />
    </Card>
    <Card title="Employees">
      <ReviewMatrix label="Company employees" columns={["Employee", "Reference", "Project", "Role", "Registered", "Status"]}
        rows={state.memberships.map(member => [
          member.name, member.id, projectName(state, member.project), roleLabel(member.role), member.registered, member.status,
        ])} empty="No employee assignments recorded" />
    </Card>
    <Card title="Invitations">
      <ReviewMatrix label="Company invitations" columns={["Reference", "Scope", "Role", "Expires", "Email binding", "Use", "Status"]}
        rows={state.invitations.map(invitation => [
          invitation.id, projectName(state, invitation.project), roleLabel(invitation.role), invitation.expires,
          invitation.emailBound ? "Bound" : "Unbound", "Single use", invitation.status,
        ])} empty="No invitations recorded" />
    </Card>
  </>;
}

function OwnerRecords({ state, section }: { state: AdminReviewState; section?: Exclude<OwnerSection, "companies"> }) {
  const metrics = ownerMetrics(state);
  const show = (area: OwnerSection) => !section || section === area;

  return <>
    {(show("revenue") || show("companies")) && <Card title="Platform summary">
      <ReviewFactTable label="Platform summary" rows={[
        { label: "Registered companies", value: metrics.registered },
        { label: "Awaiting verification", value: metrics.pending },
        { label: "Active project subscriptions", value: metrics.active },
        { label: "Monthly recurring revenue", value: pounds.format(metrics.mrr) },
        { label: "Annual recurring revenue", value: pounds.format(metrics.mrr * 12) },
      ]} />
    </Card>}
    {show("companies") && <Card title="Companies">
      <ReviewMatrix label="Platform companies" columns={["Company", "Reference", "Email verification", "Registration"]}
        rows={state.companies.map(company => [
          company.name, company.id, company.verified ? "Verified" : "Unverified", company.status,
        ])} empty="No company records" />
    </Card>}
    {show("subscriptions") && <Card title="Subscriptions">
      <ReviewMatrix label="Platform subscriptions" columns={["Reference", "Company", "Project", "State", "Monthly rate", "Date", "Date type"]}
        rows={state.subscriptions.map(subscription => [
          subscription.id, subscription.company, subscription.project, subscription.state, pounds.format(subscription.monthly),
          subscription.date, subscriptionDateLabels[subscription.state],
        ])} empty="No subscription records" />
    </Card>}
    {show("leads") && <Card title="Leads">
      <ReviewMatrix label="Platform leads" columns={["Company", "Reference", "Type", "Stage", "Received"]}
        rows={state.leads.map(lead => [
          lead.company, lead.id, lead.type, lead.stage, lead.date,
        ])} empty="No leads recorded" />
    </Card>}
  </>;
}

export function AdminReviewRecords({ role, section }: { role: AdminReviewRole; section?: Exclude<OwnerSection, "companies"> }) {
  const state = useAdminReview();
  const events = state.events.filter(event => event.actor === reviewRoles[role].actor);

  return <div className="stack">
    {role === "company" ? <CompanyRecords state={state} /> : <OwnerRecords state={state} section={section} />}
    {events.length > 0 && <Card title="Action history">
      <ReviewMatrix label="Confirmed actions" columns={["Reference", "Action", "Confirmed by", "Recorded at", "Resulting record"]}
        rows={events.map(event => [
          event.id, event.summary, event.actor,
          <time dateTime={event.at} key={event.id}>{ukDateTime.format(new Date(event.at))}</time>, event.resultRef ?? "—",
        ])} />
    </Card>}
    <div className="actions">
      <Link className="button button-primary" href={reviewHref(role, "ask")}>Ask Flowgrithm</Link>
    </div>
  </div>;
}
