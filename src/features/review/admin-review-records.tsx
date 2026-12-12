"use client";

import Link from "next/link";
import { RecordsBarChart } from "@/components/records-charts";
import { Badge, Card, MetricCards } from "@/components/ui";
import { ownerMetrics, pounds, projectName, roleLabel, useAdminReview, type AdminReviewRole, type AdminReviewState } from "./admin-review-data";
import { reviewHref, reviewRoles } from "./review-navigation";
import { ReviewMatrix } from "./review-tables";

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

const statusTones = {
  Active: "positive",
  Approved: "positive",
  Assigned: "positive",
  Redeemed: "positive",
  Verified: "positive",
  "Demo scheduled": "positive",
  Expiring: "warning",
  Pending: "warning",
  Unverified: "warning",
  New: "warning",
  "Payment failed": "negative",
  Revoked: "negative",
  Cancelled: "neutral",
  Contacted: "neutral",
  Inactive: "neutral",
  Unused: "neutral",
} as const;

function StatusBadge({ status }: { status: keyof typeof statusTones }) {
  return <Badge tone={statusTones[status]}>{status}</Badge>;
}

function CompanyRecords({ state, overview }: { state: AdminReviewState; overview: boolean }) {
  const assignments = state.memberships.filter(member => member.status === "Assigned");
  const active = state.projects.filter(project => project.subscription === "Active");
  const expiring = state.projects.filter(project => project.subscription === "Expiring");

  return <>
    {overview && <>
      <MetricCards label="Company summary" items={[
        { label: "Registered projects", value: state.projects.length },
        { label: "Active project subscriptions", value: active.length + expiring.length, detail: "Includes expiring subscriptions" },
        { label: "Active employee assignments", value: assignments.length },
        { label: "Unused invitations", value: state.invitations.filter(item => item.status === "Unused").length },
      ]} />
      <div className="detail-grid">
        <RecordsBarChart title="Active assignments by site" data={state.projects.map(project => ({
          label: project.name, value: assignments.filter(member => member.project === project.id).length,
        }))} />
        <RecordsBarChart title="Project subscription status" data={[
          { label: "Active", value: active.length },
          { label: "Expiring", value: expiring.length },
          { label: "Inactive", value: state.projects.length - active.length - expiring.length },
        ]} />
      </div>
    </>}
    <Card title="Projects">
      <ReviewMatrix label="Company projects" columns={["Project", "Location", "Subscription", "Renews", "Monthly rate"]}
        rows={state.projects.map(project => [
          project.name, project.location, <StatusBadge key="status" status={project.subscription} />, project.renewal,
          project.subscription === "Inactive" ? "—" : pounds.format(project.monthly),
        ])} empty="No projects recorded" />
    </Card>
    <Card title="Employees">
      <ReviewMatrix label="Company employees" columns={["Employee", "Reference", "Project", "Role", "Registered", "Status"]}
        rows={state.memberships.map(member => [
          member.name, member.id, projectName(state, member.project), roleLabel(member.role), member.registered,
          <StatusBadge key="status" status={member.status} />,
        ])} empty="No employee assignments recorded" />
    </Card>
    <Card title="Invitations">
      <ReviewMatrix label="Company invitations" columns={["Reference", "Scope", "Role", "Expires", "Email binding", "Use", "Status"]}
        rows={state.invitations.map(invitation => [
          invitation.id, projectName(state, invitation.project), roleLabel(invitation.role), invitation.expires,
          invitation.emailBound ? "Bound" : "Unbound", "Single use", <StatusBadge key="status" status={invitation.status} />,
        ])} empty="No invitations recorded" />
    </Card>
  </>;
}

function OwnerRecords({ state, section, overview }: { state: AdminReviewState; section?: Exclude<OwnerSection, "companies">; overview: boolean }) {
  const metrics = ownerMetrics(state);
  const show = (area: OwnerSection) => !section || section === area;
  const recurring = state.subscriptions.filter(subscription => subscription.state === "Active" || subscription.state === "Expiring");
  const recurringByCompany = Map.groupBy(recurring, subscription => subscription.company);
  const totals = [
    { label: "Monthly recurring revenue", value: pounds.format(metrics.mrr) },
    { label: "Annualised recurring revenue", value: pounds.format(metrics.mrr * 12) },
  ];

  return <>
    {(overview || section === "revenue") && <MetricCards label="Platform summary" items={[
      ...(overview ? [
        { label: "Registered companies", value: metrics.registered },
        { label: "Pending registrations", value: metrics.pending },
      ] : []),
      { label: "Active project subscriptions", value: metrics.active, detail: "Includes expiring subscriptions" },
      ...totals,
    ]} />}
    {overview && <div className="detail-grid">
      <RecordsBarChart title="Company registration status" data={[
        { label: "Approved", value: state.companies.filter(company => company.status === "Approved").length },
        { label: "Pending", value: metrics.pending },
      ]} />
      <RecordsBarChart title="Subscription status" data={Object.keys(subscriptionDateLabels).map(label => ({
        label, value: state.subscriptions.filter(subscription => subscription.state === label).length,
      }))} />
    </div>}
    {section === "revenue" && <RecordsBarChart title="Monthly recurring revenue by company" formatValue={pounds.format}
      data={[...recurringByCompany].map(([label, projects]) => ({ label, value: projects.reduce((sum, project) => sum + project.monthly, 0) }))} />}
    {show("companies") && <Card title="Companies">
      <ReviewMatrix label="Platform companies" columns={["Company", "Reference", "Email verification", "Registration"]}
        rows={state.companies.map(company => [
          company.name, company.id, <StatusBadge key="email" status={company.verified ? "Verified" : "Unverified"} />,
          <StatusBadge key="registration" status={company.status} />,
        ])} empty="No company records" />
    </Card>}
    {show("subscriptions") && <Card title="Subscriptions">
      <ReviewMatrix label="Platform subscriptions" columns={["Reference", "State", "Company", "Project", "Monthly rate", "Date", "Date type"]}
        rows={state.subscriptions.map(subscription => [
          subscription.id, <StatusBadge key="status" status={subscription.state} />, subscription.company, subscription.project,
          pounds.format(subscription.monthly),
          subscription.date, subscriptionDateLabels[subscription.state],
        ])} empty="No subscription records" />
    </Card>}
    {show("leads") && <Card title="Leads">
      <ReviewMatrix label="Platform leads" columns={["Company", "Reference", "Type", "Stage", "Received"]}
        rows={state.leads.map(lead => [
          lead.company, lead.id, lead.type, <StatusBadge key="stage" status={lead.stage} />, lead.date,
        ])} empty="No leads recorded" />
    </Card>}
  </>;
}

export function AdminReviewRecords({ role, section, overview }: { role: AdminReviewRole; section?: Exclude<OwnerSection, "companies">; overview: boolean }) {
  const state = useAdminReview();
  const events = state.events.filter(event => event.actor === reviewRoles[role].actor);

  return <div className="stack">
    {role === "company" ? <CompanyRecords state={state} overview={overview} /> : <OwnerRecords state={state} section={section} overview={overview} />}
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
