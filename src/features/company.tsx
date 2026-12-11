"use client";

import { type FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RecordsBarChart, RecordsDonutChart } from "@/components/records-charts";
import {
  ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState, Field, Metrics, Notice,
  PageTitle,
} from "@/components/ui";
import { DEMO_DATE, formatDate, gbp, invoiceValue, newId, orderValue, purposeLabels, useDemo } from "@/lib/demo";
import type { Delivery, DocumentKind, GoodsReceipt, Membership, ProfileDocument, Project, PurchaseOrder, Role, Subscription, VehicleVisit } from "@/lib/models";
import { roleNames as roleLabels } from "@/lib/navigation";
import { documentLabels, getPerson, personName } from "@/lib/people";
import { useDemoSession } from "@/lib/session";

type Demo = ReturnType<typeof useDemo>;
type CompanyRole = "main-manager" | "site-manager";

export const projectRoles: Role[] = [
  "site-manager", "procurement", "traffic-marshal", "supervisor", "finance", "commercial",
];

function companyPath(role: CompanyRole, view: string, id?: string) {
  return `/demo/${role}/${view}${id ? `?id=${encodeURIComponent(id)}` : ""}`;
}

function failure(error: unknown) {
  return error instanceof Error ? error.message : "The demonstration could not save this change.";
}

function statusLabel(value: string | undefined) {
  if (!value) return "Not activated";
  return value.replace(/-/g, " ").replace(/^./, first => first.toUpperCase());
}

function formatSchedule(value: string) {
  const time = value.match(/T(\d{2}:\d{2})/)?.[1];
  return time ? `${formatDate(value)} · ${time}` : formatDate(value);
}

function stateBadge(value: string | undefined) {
  return <Badge tone={value === "active" || value === "approved" ? "positive"
    : value === "rejected" || value === "cancelled" ? "negative"
      : value === "pending" || value === "action-required" || value === "pending-payment" || value === "past-due" ? "warning" : "neutral"}>
    {statusLabel(value)}
  </Badge>;
}

function openProject(demo: Demo, projectId: string, href: string, navigate: (href: string) => void) {
  demo.setProjectId(projectId);
  navigate(href);
}

function OpenProjectButton({
  demo, project, href, children,
}: {
  demo: Demo; project: Project; href: string; children: string;
}) {
  const router = useRouter();
  return <Button variant="secondary" onClick={() => openProject(demo, project.id, href, router.push)}>
    {children}
  </Button>;
}

function companySubscription(demo: Demo, projectId: string) {
  return demo.data.subscriptions.find(subscription =>
    subscription.projectId === projectId && subscription.companyId === demo.data.company.id);
}

function CompanyDashboard({ demo }: { demo: Demo }) {
  const projects = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const ids = new Set(projects.map(project => project.id));
  const active = projects.filter(project => companySubscription(demo, project.id)?.status === "active");
  const pending = demo.data.memberships.filter(member => ids.has(member.projectId) && member.status === "pending");
  return <div className="stack">
    <PageTitle title="Projects"
      action={<ActionLink href={companyPath("main-manager", "create-project")}>Create project</ActionLink>} />
    <Metrics items={[
      { label: "Registered projects", value: projects.length },
      { label: "Active projects", value: active.length },
      { label: "Pending approvals", value: pending.length },
    ]} />
    <Card title="Registered projects" action={projects.length
      ? <ActionLink variant="secondary" href={companyPath("main-manager", "approvals")}>Review employee approvals</ActionLink>
      : undefined}>
      {projects.length ? <DataTable
        rows={projects} rowKey={project => project.id} label="Registered projects" search placeholder="Search projects"
        columns={[
          { key: "name", label: "Project", minWidth: 120, wrap: "words", sortValue: project => project.name, render: project =>
            <strong>{project.name}</strong> },
          { key: "location", label: "Location", minWidth: 96, wrap: "words", sortValue: project => project.location },
          { key: "status", label: "Subscription", minWidth: 108, wrap: "nowrap", sortValue: project => companySubscription(demo, project.id)?.status ?? "",
            render: project => stateBadge(companySubscription(demo, project.id)?.status) },
          { key: "open", label: "Workspace", minWidth: 118, wrap: "nowrap", render: project => <OpenProjectButton demo={demo} project={project}
            href={companyPath("main-manager", "project", project.id)}>Open project</OpenProjectButton> },
        ]} />
        : <EmptyState title="No registered projects" description="Create a project to start a separate workspace."
          action={<ActionLink href={companyPath("main-manager", "create-project")}>Create your first project</ActionLink>} />}
    </Card>
    <CompanyOverview demo={demo} standalone={false} />
  </div>;
}

function CompanyOverview({ demo, standalone = true }: { demo: Demo; standalone?: boolean }) {
  const projects = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const records = projects.map(project => ({
    ...project,
    expected: demo.data.deliveries.filter(load => load.projectId === project.id && load.status === "expected").length,
    exceptions: demo.data.visits.filter(visit => visit.projectId === project.id && visit.reviewStatus === "pending").length
      + demo.data.receipts.filter(receipt => receipt.projectId === project.id && receipt.status === "exception").length,
    committed: demo.data.orders.filter(order => order.projectId === project.id && order.status !== "draft")
      .reduce((total, order) => total + orderValue(order), 0),
    paid: demo.data.invoices.filter(invoice => invoice.projectId === project.id && invoice.status === "paid")
      .reduce((total, invoice) => total + invoiceValue(invoice) - invoice.credit, 0),
  }));
  const subscriptions = countLabels(projects.map(project => statusLabel(companySubscription(demo, project.id)?.status)));
  return <div className="stack">
    {standalone && <PageTitle title="Operational overview" />}
    <Card title={standalone ? "Project records" : "Operational overview"}>
      <DataTable rows={records} rowKey={project => project.id} label={standalone ? "Project records" : "Operational overview"}
        search={standalone} empty="No project records."
        columns={[
          { key: "name", label: "Project", minWidth: 120, wrap: "words", sortValue: project => project.name },
          { key: "expected", label: "Expected loads", minWidth: 94, wrap: "nowrap" },
          { key: "exceptions", label: "Open exceptions", minWidth: 104, wrap: "nowrap" },
          { key: "committed", label: "Order value", minWidth: 100, wrap: "nowrap", sortValue: project => project.committed, render: project => gbp(project.committed) },
          { key: "paid", label: "Paid invoices", minWidth: 100, wrap: "nowrap", sortValue: project => project.paid, render: project => gbp(project.paid) },
          ...(standalone ? [{ key: "open", label: "Workspace", minWidth: 118, wrap: "nowrap" as const, render: (project: Project) => <OpenProjectButton demo={demo} project={project}
            href={companyPath("site-manager", "dashboard")}>Open project</OpenProjectButton> }] : []),
        ]} />
    </Card>
    <div className="detail-grid">
      <RecordsBarChart title="Order value by project" allowPie subtitle="Excluding VAT"
        data={records.map(project => ({ label: project.name, value: project.committed }))} formatValue={gbp} empty="No confirmed purchase orders." />
      <RecordsDonutChart title="Project subscriptions" data={subscriptions} empty="No registered projects." />
    </div>
  </div>;
}

function countLabels(labels: string[]) {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, value]) => ({ label, value }));
}

function CreateProject({ demo }: { demo: Demo }) {
  const router = useRouter();
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const location = String(form.get("location") ?? "").trim();
    if (!name || !location) return setError("Enter a project name and location.");
    const id = newId("project");
    try {
      demo.update(draft => {
        if (draft.projects.some(project => project.companyId === draft.company.id && project.name.toLowerCase() === name.toLowerCase())) {
          throw new Error("A project with this name already exists in your company.");
        }
        draft.projects.push({ id, companyId: draft.company.id, name, location, createdAt: new Date().toISOString() });
        draft.activeProjectId = id;
      });
      router.push(companyPath("main-manager", "subscriptions", id));
    } catch (error) {
      setError(failure(error));
    }
  }
  return <div className="stack">
    <PageTitle title="Create project" />
    <Card title="Project details">
      <form onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="Project name"><input name="name" placeholder="Bridge Access Yard" required maxLength={120} /></Field>
          <Field label="Location"><input name="location" placeholder="Leeds" required maxLength={120} /></Field>
        </div>
        {error && <Notice title="Project could not be created" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Create project</Button>
          <ActionLink variant="secondary" href={companyPath("main-manager", "dashboard")}>Back to projects</ActionLink>
        </div>
      </form>
    </Card>
    <Notice title="Project access">{demo.data.company.name} manages this project’s subscription and employee access.</Notice>
  </div>;
}

function activateSubscription(previous: Subscription | undefined, project: Project, date: string): Subscription {
  const renewal = new Date(date);
  renewal.setUTCMonth(renewal.getUTCMonth() + 1);
  return {
    id: previous?.id ?? newId("subscription"),
    companyId: project.companyId,
    projectId: project.id,
    monthlyAmount: previous?.monthlyAmount ?? 50,
    activatedAt: previous?.activatedAt ?? date,
    renewsAt: renewal.toISOString().slice(0, 10),
    status: "active",
  };
}

function SubscriptionPage({ demo, project }: { demo: Demo; project: Project }) {
  const current = companySubscription(demo, project.id);
  const active = current?.status === "active";
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const amount = current?.monthlyAmount ?? 50;
  const companyTotal = demo.data.subscriptions
    .filter(item => item.companyId === demo.data.company.id && item.status === "active" && item.projectId !== project.id)
    .reduce((total, item) => total + item.monthlyAmount, 0);
  function activate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      demo.update(draft => {
        const existing = draft.subscriptions.find(item => item.projectId === project.id && item.companyId === project.companyId);
        if (existing?.status === "active") return;
        const date = new Date().toISOString();
        const next = activateSubscription(existing, project, date);
        if (existing) draft.subscriptions = draft.subscriptions.map(item => item.id === existing.id ? next : item);
        else draft.subscriptions.push(next);
        draft.notifications.push({
          id: newId("notice"), companyId: project.companyId, projectId: project.id,
          type: "activation", title: "Project subscription activated",
          body: `${draft.company.name} activated ${project.name} at ${gbp(next.monthlyAmount)} per month.`,
          createdAt: date, read: false, referenceId: next.id,
        });
      });
      setFeedback("The project subscription is active in the demonstration.");
    } catch (error) {
      setError(failure(error));
    }
  }
  return <div className="stack">
    <PageTitle title={active ? "Project subscription" : "Activate project subscription"}
      subtitle={project.name} eyebrow="Company billing" />
    <div className="detail-grid">
      <Card title="Subscription summary">
        <DetailList label="Subscription summary" items={[
          { label: "Project", value: project.name }, { label: "Billed to", value: demo.data.company.name },
          { label: "Subscription", value: stateBadge(current?.status) },
          { label: "Monthly subscription", value: `${gbp(amount)} / month` },
          { label: "Company total after activation", value: `${gbp(companyTotal + amount)} / month` },
          ...(current?.renewsAt ? [{ label: "Next renewal", value: formatDate(current.renewsAt) }] : []),
        ]} />
      </Card>
      <Card title="Company billing">
        {active ? <Notice title="Active subscription" tone="positive">{feedback || "The company can use this project workspace."}</Notice>
          : <form onSubmit={activate} className="stack">
            <Field label="Billing contact"><input type="email" defaultValue={demo.data.company.email} required /></Field>
            <Field label="Payment method"><select defaultValue="demo"><option value="demo">Simulated company card</option></select></Field>
            <Notice title="Demonstration billing">Activation changes the demo subscription status. No charge is made.</Notice>
            {error && <Notice title="Subscription could not be activated" tone="negative">{error}</Notice>}
            <Button type="submit">Activate subscription</Button>
          </form>}
      </Card>
    </div>
    <div className="actions">
      <ActionLink variant="secondary" href={companyPath("main-manager", "project", project.id)}>Open project details</ActionLink>
      <ActionLink variant="secondary" href={companyPath("main-manager", "dashboard")}>Back to projects</ActionLink>
    </div>
  </div>;
}

function ProjectDetail({ demo, project }: { demo: Demo; project: Project }) {
  const count = demo.data.memberships.filter(item => item.projectId === project.id && item.status === "pending").length;
  const subscription = companySubscription(demo, project.id);
  return <div className="stack">
    <PageTitle title={project.name} subtitle={`${demo.data.company.name} / Project workspace`} eyebrow="Registered projects"
      action={<OpenProjectButton demo={demo} project={project} href={companyPath("site-manager", "dashboard")}>
        Open site manager dashboard
      </OpenProjectButton>} />
    <Metrics items={[
      { label: "Project status", value: statusLabel(subscription?.status) },
      { label: "Pending approvals", value: count },
      { label: "Main manager", value: demo.data.company.contactName },
    ]} />
    <Card title="Project details">
      <DetailList items={[
        { label: "Location", value: project.location }, { label: "Company", value: demo.data.company.name },
        { label: "Main manager", value: demo.data.company.contactName },
        { label: "Site manager", value: demo.data.memberships.find(member => member.projectId === project.id
          && member.role === "site-manager" && member.status === "approved")?.name ?? demo.data.company.contactName },
        { label: "Subscription", value: subscription ? `${gbp(subscription.monthlyAmount)} / month` : "Not activated" },
      ]} />
      <div className="actions">
        <ActionLink href={companyPath("main-manager", "subscriptions", project.id)} variant="secondary">
          {subscription?.status === "active" ? "View subscription" : "Activate project subscription"}
        </ActionLink>
        <ActionLink href={companyPath("main-manager", "approvals", project.id)} variant="secondary">Review employee requests</ActionLink>
        <ActionLink href={companyPath("main-manager", "registration-link", project.id)} variant="secondary">Manage registration link</ActionLink>
      </div>
    </Card>
  </div>;
}

function RegistrationLink({ demo, project, role }: { demo: Demo; project: Project; role: CompanyRole }) {
  const href = `/access/employee?${new URLSearchParams({ project: project.id, invite: "demo-" + project.id })}`;
  const [feedback, setFeedback] = useState("");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
      setFeedback("Project registration link copied.");
    } catch {
      setFeedback("Copy the registration path from the field.");
    }
  }
  return <div className="stack">
    <PageTitle title="Employee registration link" subtitle={project.name} eyebrow="Employee access" />
    <Card title="Project invitation">
      <DetailList items={[
        { label: "Project", value: project.name }, { label: "Company", value: demo.data.company.name },
        { label: "Status", value: <Badge tone="positive">Active</Badge> },
        { label: "Access", value: "Manager approval required" },
      ]} />
      <Field label="Registration path"><input value={href} readOnly onFocus={event => event.currentTarget.select()} /></Field>
      <div className="actions">
        <Button onClick={copyLink}>Copy registration link</Button>
        <ActionLink variant="secondary" href={href}>Preview registration link</ActionLink>
        <ActionLink variant="secondary" href={companyPath(role, "approvals", project.id)}>Employee approvals</ActionLink>
      </div>
      <p className="text-sm text-neutral-600" role="status">{feedback}</p>
    </Card>
  </div>;
}

function ApprovalQueue({ demo, role, selected }: { demo: Demo; role: CompanyRole; selected?: Project }) {
  const projects = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const [projectFilter, setProjectFilter] = useState(selected?.id ?? (role === "site-manager" ? demo.projectId : ""));
  const [statusFilter, setStatusFilter] = useState<Membership["status"] | "">("pending");
  const scoped = demo.data.memberships.filter(member => projects.some(project => project.id === member.projectId)
    && (role !== "site-manager" || member.projectId === demo.projectId));
  const display = scoped.filter(member => (!projectFilter || member.projectId === projectFilter)
    && (!statusFilter || member.status === statusFilter));
  return <div className="stack">
    <PageTitle title="Approvals" subtitle={selected?.name} action={selected ? <ActionLink href={companyPath(role, "registration-link", selected.id)}
        variant="secondary">Registration link</ActionLink> : undefined} />
    <Metrics items={[
      { label: "Pending requests", value: scoped.filter(member => member.status === "pending").length },
      { label: "Approved access", value: scoped.filter(member => member.status === "approved").length },
      { label: "Action required", value: scoped.filter(member => member.status === "action-required").length },
    ]} />
    <Card title="Requests" className="employee-approvals [&_.table-scroll_:is(th,td):first-child]:static! [&_.table-scroll_:is(th,td):first-child]:shadow-none!">
      <div className="form-grid">
        {role === "main-manager" && <Field label="Project"><select value={projectFilter} onChange={event => setProjectFilter(event.target.value)}>
          <option value="">All registered projects</option>
          {projects.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
        </select></Field>}
        <Field label="Status"><select value={statusFilter} onChange={event => setStatusFilter(event.target.value as Membership["status"] | "")}>
          <option value="">All statuses</option><option value="pending">Pending</option>
          <option value="approved">Approved</option><option value="action-required">Action required</option><option value="rejected">Declined</option>
        </select></Field>
      </div>
      <DataTable rows={display} rowKey={member => member.id} label="Employee requests" search placeholder="Search name or email"
        empty="No employee requests match these filters."
        columns={[
          { key: "name", label: "Applicant", minWidth: 194, wrap: "words", sortValue: member => member.name, render: member => <div>
            <strong>{member.name}</strong><span className="block whitespace-nowrap text-xs text-neutral-600">{member.email}</span>
          </div> },
          { key: "projectId", label: "Project", minWidth: 126, wrap: "words",
            sortValue: member => projects.find(project => project.id === member.projectId)?.name ?? "",
            render: member => projects.find(project => project.id === member.projectId)?.name ?? "—" },
          { key: "requestedRole", label: "Requested role", minWidth: 136, wrap: "words",
            sortValue: member => roleLabels[member.requestedRole], render: member => roleLabels[member.requestedRole] },
          { key: "status", label: "Status", minWidth: 106, wrap: "nowrap",
            sortValue: member => member.status, render: member => stateBadge(member.status) },
          { key: "open", label: "Access request", minWidth: 104, wrap: "nowrap", render: member => <ActionLink variant="secondary"
            href={companyPath(role, "review-employee", member.id)}>Review<span className="sr-only"> {member.name}</span></ActionLink> },
        ]} />
    </Card>
  </div>;
}

const documentKinds = Object.keys(documentLabels) as DocumentKind[];

function CompanySettings({ demo }: { demo: Demo }) {
  const companyId = demo.data.company.id;
  const [selected, setSelected] = useState<DocumentKind[]>(demo.data.documentRequirements?.[companyId] ?? []);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      demo.update(draft => {
        if (draft.company.id !== companyId) throw new Error("This company is no longer active.");
        (draft.documentRequirements ??= {})[companyId] = selected;
      });
      setSaved(true);
      setError("");
    } catch (problem) {
      setError(failure(problem));
    }
  }

  return <div className="stack">
    <PageTitle title="Settings" />
    <Card title="Employee document requirements">
      <form method="post" className="stack" onSubmit={save}>
        <p className="subtle">Applies to new and resubmitted project access requests.</p>
        {documentKinds.map(kind => <label key={kind} className="flex items-center gap-3">
          <input className="w-auto shrink-0" type="checkbox" checked={selected.includes(kind)}
            onChange={event => {
              setSaved(false);
              setSelected(items => event.target.checked ? [...items, kind] : items.filter(item => item !== kind));
            }} />
          <span>{documentLabels[kind]}</span>
        </label>)}
        {saved && <p className="subtle" role="status">Requirements saved.</p>}
        {error && <Notice title="Could not save requirements" tone="negative">{error}</Notice>}
        <Button type="submit">Save requirements</Button>
      </form>
    </Card>
  </div>;
}

const changeReasons = [
  "Confirm your personal details.",
  "Confirm your employment details or requested role.",
  "Replace the selected document placeholders.",
] as const;

function ReviewEmployee({ demo, role, member, project }: { demo: Demo; role: CompanyRole; member: Membership; project: Project }) {
  const { session } = useDemoSession();
  const [assigned, setAssigned] = useState<Role>(() => member.role ?? member.requestedRole);
  const [verified, setVerified] = useState(member.status === "approved");
  const [decision, setDecision] = useState<"reject" | "request" | null>(null);
  const [actionNote, setActionNote] = useState<string>(changeReasons[0]);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const person = demo.data.profiles?.find(profile => profile.id === member.userId && profile.companyId === project.companyId);
  const reviewer = getPerson(demo.data, role, project.id, session);
  const reviewedBy = demo.data.profiles?.find(profile => profile.id === member.reviewedById);
  const requirements = demo.data.documentRequirements?.[project.companyId] ?? [];
  const documents = person?.documents ?? [];
  const [statuses, setStatuses] = useState<Partial<Record<DocumentKind, ProfileDocument["status"]>>>(
    () => Object.fromEntries(documents.map(document => [document.kind, document.status])),
  );
  const visibleKinds = [...new Set([...requirements, ...documents.map(document => document.kind)])];
  const allowed = projectRoles.filter(item => item !== "site-manager" || role === "main-manager");

  function review(status: Extract<Membership["status"], "approved" | "rejected" | "action-required">) {
    setError("");
    if (!reviewer) return setError("A manager profile is required.");
    if (status === "approved" && (!verified || !allowed.includes(assigned))) {
      return setError("Confirm the identity check and select a role.");
    }
    if (status === "approved" && requirements.some(kind => !documents.some(document => document.kind === kind
      && (statuses[kind] ?? document.status) === "verified"))) {
      return setError("Verify every required demo document before granting access.");
    }
    const reviewedAt = new Date().toISOString();
    try {
      demo.update(draft => {
        const scope = draft.projects.find(item => item.id === project.id && item.companyId === draft.company.id);
        const item = draft.memberships.find(candidate => candidate.id === member.id && candidate.projectId === scope?.id);
        if (!item) throw new Error("This access request is unavailable.");
        const employee = draft.profiles?.find(profile => profile.id === item.userId && profile.companyId === scope?.companyId);
        if (employee) employee.documents = employee.documents.map(document => ({
          ...document, status: statuses[document.kind] ?? document.status,
        }));
        item.status = status;
        item.role = status === "approved" ? assigned : undefined;
        item.reviewedAt = reviewedAt;
        item.reviewedById = reviewer.id;
        item.actionNote = status === "action-required" ? actionNote : undefined;
        if (item.userId) (draft.activity ??= []).push({
          id: newId("activity"), profileId: item.userId, projectId: project.id, category: "approval",
          label: status === "approved" ? "Project access approved" : status === "action-required" ? "Changes requested"
            : "Access request declined",
          reference: item.id, createdAt: reviewedAt,
        });
      });
      setDecision(null);
      setFeedback(status === "approved" ? `Access approved as ${roleLabels[assigned]}.`
        : status === "action-required" ? "Changes requested." : "Access request declined.");
    } catch (problem) {
      setError(failure(problem));
    }
  }

  const employmentLabels = { direct: "Direct employee", agency: "Agency worker", subcontractor: "Subcontractor" };
  return <div className="stack">
    <PageTitle title={member.status === "approved" ? "Change approved role" : "Review access request"} subtitle={`${member.name} / ${project.name}`} />
    <div className="detail-grid">
      <div className="stack">
        <Card title="Employee request">
          <DetailList items={[
            { label: "Applicant", value: member.name }, { label: "Work email", value: member.email },
            { label: "Project", value: project.name }, { label: "Requested role", value: roleLabels[member.requestedRole] },
            { label: "Approved role", value: member.role ? roleLabels[member.role] : "—" },
            { label: "Status", value: stateBadge(member.status) },
            ...(member.employment ? [
              { label: "Employment", value: employmentLabels[member.employment.type] },
              { label: "Employer", value: member.employment.employer || "—" },
              { label: "Start date", value: member.employment.startDate ? formatDate(member.employment.startDate) : "—" },
            ] : []),
            ...(reviewedBy ? [{ label: "Reviewed by", value: personName(reviewedBy) }] : []),
          ]} />
        </Card>
        {member.actionNote && <Notice title="Action required" tone="warning">{member.actionNote}</Notice>}
      </div>
      <Card title="Assign project role">
        <form method="post" className="stack" onSubmit={event => { event.preventDefault(); review("approved"); }}>
          <Field label="Identity check"><select value={verified ? "verified" : "pending"}
            onChange={event => setVerified(event.target.value === "verified")}>
            <option value="pending">Pending verification</option><option value="verified">Verified</option>
          </select></Field>
          <Field label="Approved role"><select value={allowed.includes(assigned) ? assigned : ""}
            onChange={event => setAssigned(event.target.value as Role)} required>
            <option value="" disabled>Select role</option>
            {allowed.map(item => <option value={item} key={item}>{roleLabels[item]}</option>)}
          </select></Field>
          {visibleKinds.length > 0 && <fieldset className="stack min-w-0">
            <legend className="mb-2 font-medium">Document review</legend>
            <DataTable label="Document review" search={false}
              rows={visibleKinds.map(kind => ({ kind, document: documents.find(record => record.kind === kind) }))}
              rowKey={row => row.kind}
              columns={[
                { key: "kind", label: "Document", minWidth: 116, wrap: "words", render: ({ kind, document }) =>
                  <>{documentLabels[kind]}{document && <span className="block text-xs text-neutral-600">Demo placeholder</span>}</> },
                { key: "expiresOn", label: "Expires", minWidth: 94, wrap: "nowrap", render: ({ document }) =>
                  document?.expiresOn ? formatDate(document.expiresOn) : "—" },
                { key: "status", label: "Review", minWidth: 142, wrap: "nowrap", render: ({ kind, document }) =>
                  document ? <select aria-label={`Review ${documentLabels[kind]}`} value={statuses[kind] ?? document.status}
                    onChange={event => setStatuses(current => ({ ...current, [kind]: event.target.value as ProfileDocument["status"] }))}>
                    <option value="pending">Pending</option><option value="verified">Verified</option>
                    <option value="action-required">Action required</option>
                  </select> : <Badge tone="warning">Missing</Badge> },
              ]} />
          </fieldset>}
          {decision === "reject" && <Notice title="Decline this access request?" tone="warning">
            {member.name} will have no access to this project.
          </Notice>}
          {decision === "request" && <Field label="Reason"><select value={actionNote} onChange={event => setActionNote(event.target.value)}>
            {changeReasons.map(reason => <option key={reason}>{reason}</option>)}
          </select></Field>}
          {error && <Notice title="Could not update access" tone="negative">{error}</Notice>}
          {feedback && <p className="text-sm" role="status">{feedback}</p>}
          <div className="actions">
            {decision ? <>
              <Button type="button" onClick={() => review(decision === "reject" ? "rejected" : "action-required")}>
                {decision === "reject" ? "Confirm decline" : "Send request"}
              </Button>
              <Button type="button" variant="secondary" onClick={() => setDecision(null)}>Cancel</Button>
            </> : <>
              <Button type="submit">{member.status === "approved" ? "Save role assignment" : "Approve project access"}</Button>
              {member.status !== "rejected" && <>
                <Button type="button" variant="secondary" onClick={() => { setDecision("request"); setFeedback(""); }}>Request changes</Button>
                <Button type="button" variant="secondary" onClick={() => { setDecision("reject"); setFeedback(""); }}>Decline access</Button>
              </>}
            </>}
          </div>
        </form>
      </Card>
    </div>
    <ActionLink variant="secondary" href={companyPath(role, "approvals", project.id)}>Back to waiting list</ActionLink>
  </div>;
}

function scheduledQuantity(load: Delivery, order?: PurchaseOrder) {
  const item = load.itemId ? order?.items.find(item => item.id === load.itemId) : order?.items[0];
  return item ? `${load.quantity} ${item.unit}` : String(load.quantity);
}

function formatQuantities(items: Iterable<[string, number]>) {
  const amounts = new Map<string, number>();
  for (const [unit, quantity] of items) amounts.set(unit, (amounts.get(unit) ?? 0) + quantity);
  return [...amounts].map(([unit, quantity]) => `${Number(quantity.toFixed(3))} ${unit}`).join(" · ") || "—";
}

function siteOrderRows(demo: Demo, projectId: string) {
  const loads = new Map(demo.data.deliveries.filter(load => load.projectId === projectId).map(load => [load.id, load]));
  const received = demo.data.receipts.filter(receipt => receipt.projectId === projectId);
  return demo.data.orders.filter(order => order.projectId === projectId).map(order => {
    const accepted: [string, number][] = [];
    for (const receipt of received) {
      const load = loads.get(receipt.deliveryId);
      if (load?.orderId !== order.id) continue;
      const item = load.itemId ? order.items.find(item => item.id === load.itemId) : order.items[0];
      if (item) accepted.push([item.unit, receipt.accepted]);
    }
    return {
      id: order.id, reference: order.reference, status: order.status,
      supplier: demo.data.suppliers.find(supplier => supplier.id === order.supplierId && supplier.companyId === demo.data.company.id)?.name ?? "—",
      ordered: formatQuantities(order.items.map(item => [item.unit, item.quantity])),
      accepted: formatQuantities(accepted.length ? accepted : order.items.map(item => [item.unit, 0])),
      value: orderValue(order),
    };
  });
}

function SiteOrdersTable({ rows, search = true }: { rows: ReturnType<typeof siteOrderRows>; search?: boolean }) {
  return <DataTable rows={rows} rowKey={order => order.id} search={search} placeholder="Search orders" empty="No purchase orders."
    columns={[
      { key: "reference", label: "Order", render: order =>
        <ActionLink href={`/demo/site-manager/records?order=${encodeURIComponent(order.id)}`} variant="ghost">{order.reference}</ActionLink> },
      { key: "supplier", label: "Supplier" },
      { key: "ordered", label: "Ordered" },
      { key: "accepted", label: "Accepted" },
      { key: "value", label: "Order value", sortValue: order => order.value, render: order => gbp(order.value) },
      { key: "status", label: "Status", sortValue: order => order.status, render: order => stateBadge(order.status) },
    ]} />;
}

function SiteDashboard({ demo, project }: { demo: Demo; project: Project }) {
  const loads = demo.data.deliveries.filter(load => load.projectId === project.id);
  const visits = demo.data.visits.filter(visit => visit.projectId === project.id);
  const purchaseOrders = new Map(demo.data.orders.filter(order => order.projectId === project.id).map(order => [order.id, order]));
  const suppliers = new Map(demo.data.suppliers.filter(supplier => supplier.companyId === project.companyId)
    .map(supplier => [supplier.id, supplier.name]));
  const today = loads.filter(load => load.scheduledAt.slice(0, 10) === DEMO_DATE);
  const routing = loads.filter(load => load.routing === "pending" && load.status === "expected");
  const orders = siteOrderRows(demo, project.id).filter(order => order.status === "ordered");
  const exceptions = [
    ...demo.data.receipts.filter(receipt => receipt.projectId === project.id && receipt.status === "exception")
      .map(receipt => ({
        id: receipt.id, reference: receipt.reference, issue: receipt.damage ? "Damage recorded" : `Shortage · ${receipt.shortage}`,
        status: "Receiving follow-up", href: `/demo/site-manager/records?receipt=${encodeURIComponent(receipt.id)}`,
      })),
    ...visits.filter(visit => visit.reviewStatus === "pending")
      .map(visit => ({
        id: visit.id, reference: visit.reference, issue: purposeLabels[visit.purpose], status: "Pending site review",
        href: companyPath("site-manager", "exceptions", visit.id),
      })),
  ];

  return <div className="stack">
    <PageTitle title="Overview" subtitle={formatDate(DEMO_DATE)} />
    <Metrics items={[
      { label: "Scheduled today", value: today.length },
      { label: "Routing approvals", value: routing.length },
      { label: "Open exceptions", value: exceptions.length },
    ]} />
    <Card title="Today's deliveries" action={<ActionLink variant="secondary" href={companyPath("site-manager", "deliveries")}>All deliveries</ActionLink>}>
      <DataTable rows={today} rowKey={load => load.id} search={false} empty="No deliveries scheduled today."
        columns={[
          { key: "reference", label: "Load", render: load => <ActionLink variant="ghost"
            href={companyPath("site-manager", "routing", load.id)}>{load.reference}</ActionLink> },
          { key: "scheduledAt", label: "Scheduled", sortValue: load => load.scheduledAt, render: load => formatSchedule(load.scheduledAt) },
          { key: "arrivedAt", label: "Arrived", render: load => {
            const visit = visits.find(visit => visit.deliveryId === load.id);
            return visit ? formatSchedule(visit.arrivedAt) : "—";
          } },
          { key: "purpose", label: "Purpose", sortValue: load => purposeLabels[load.purpose], render: load => purposeLabels[load.purpose] },
          { key: "supplier", label: "Supplier", render: load =>
            suppliers.get(purchaseOrders.get(load.orderId ?? "")?.supplierId ?? "") ?? "—" },
          { key: "quantity", label: "Quantity", sortValue: load => load.quantity, render: load => scheduledQuantity(load, purchaseOrders.get(load.orderId ?? "")) },
          { key: "gate", label: "Gate" },
          { key: "status", label: "Status", sortValue: load => load.status, render: load => stateBadge(load.status) },
        ]} />
    </Card>
    <div className="detail-grid">
      <RecordsBarChart title="Scheduled loads by purpose" allowPie data={countLabels(loads.map(load => purposeLabels[load.purpose]))}
        empty="No scheduled deliveries." />
      <RecordsDonutChart title="Today's load status" data={countLabels(today.map(load => statusLabel(load.status)))}
        empty="No deliveries scheduled today." />
    </div>
    <Card title="Routing approvals" action={<ActionLink variant="secondary" href={companyPath("site-manager", "routing")}>Routing queue</ActionLink>}>
      <DataTable rows={routing} rowKey={load => load.id} search={false} empty="No routes awaiting approval."
        columns={[
          { key: "reference", label: "Load", render: load => <ActionLink variant="ghost"
            href={companyPath("site-manager", "routing", load.id)}>{load.reference}</ActionLink> },
          { key: "scheduledAt", label: "Scheduled", sortValue: load => load.scheduledAt, render: load => formatSchedule(load.scheduledAt) },
          { key: "quantity", label: "Quantity", sortValue: load => load.quantity, render: load => scheduledQuantity(load, purchaseOrders.get(load.orderId ?? "")) },
          { key: "gate", label: "Gate" },
          { key: "unloadingLocation", label: "Unloading location", render: load => load.unloadingLocation || "Awaiting assignment" },
          { key: "routing", label: "Routing", render: load => stateBadge(load.routing) },
        ]} />
    </Card>
    <Card title="Outstanding orders" action={<ActionLink variant="secondary" href={companyPath("site-manager", "outstanding")}>All outstanding orders</ActionLink>}>
      <SiteOrdersTable rows={orders} search={false} />
    </Card>
    <Card title="Open exceptions" action={<ActionLink variant="secondary" href={companyPath("site-manager", "exceptions")}>All exceptions</ActionLink>}>
      <DataTable rows={exceptions} rowKey={item => item.id} search={false} empty="No records require review."
        columns={[
          { key: "reference", label: "Record", render: item => <ActionLink href={item.href} variant="ghost">{item.reference}</ActionLink> },
          { key: "issue", label: "Issue" },
          { key: "status", label: "Status" },
        ]} />
    </Card>
    <div className="actions">
      <ActionLink variant="secondary" href="/demo/traffic-marshal/history">Gate visit history</ActionLink>
      <ActionLink variant="secondary" href={companyPath("site-manager", "records")}>Project records</ActionLink>
      <ActionLink variant="secondary" href={companyPath("site-manager", "approvals", project.id)}>Employee approvals</ActionLink>
    </div>
  </div>;
}

function SiteDeliveries({ demo, project, routingOnly }: { demo: Demo; project: Project; routingOnly: boolean }) {
  const [date, setDate] = useState(routingOnly ? "" : DEMO_DATE);
  const [status, setStatus] = useState("");
  const loads = demo.data.deliveries.filter(load => load.projectId === project.id
    && (!routingOnly || load.routing === "pending") && (!date || load.scheduledAt.slice(0, 10) === date)
    && (!status || load.status === status));
  return <div className="stack">
    <PageTitle title={routingOnly ? "Routing approvals" : "Expected deliveries"} subtitle={project.name}  />
    <Card title="Scheduled loads">
      <div className="form-grid">
        <Field label="Scheduled date"><input type="date" value={date} onChange={event => setDate(event.target.value)} /></Field>
        <Field label="Visit status"><select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option><option value="expected">Expected</option>
          <option value="on-site">On site</option><option value="departed">Departed</option>
        </select></Field>
      </div>
      <DataTable rows={loads} rowKey={load => load.id} search placeholder="Search loads"
        empty="No deliveries match the selected filters."
        columns={[
          { key: "reference", label: "Load", sortValue: load => load.reference, render: load => load.reference },
          { key: "scheduledAt", label: "Scheduled", sortValue: load => load.scheduledAt, render: load => formatSchedule(load.scheduledAt) },
          { key: "purpose", label: "Purpose", render: load => purposeLabels[load.purpose] },
          { key: "quantity", label: "Quantity", sortValue: load => load.quantity, render: load =>
            scheduledQuantity(load, demo.data.orders.find(order => order.id === load.orderId && order.projectId === project.id)) },
          { key: "unloadingLocation", label: "Unloading location", render: load => load.unloadingLocation || "Awaiting assignment" },
          { key: "routing", label: "Routing", render: load => stateBadge(load.routing) },
          { key: "review", label: "Details", render: load => <ActionLink variant="secondary"
            href={companyPath("site-manager", "routing", load.id)}>
            {load.status === "expected" ? "Review routing" : "Open load"}</ActionLink> },
        ]} />
    </Card>
  </div>;
}

function RoutingForm({ demo, project, load }: { demo: Demo; project: Project; load: Delivery }) {
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const gate = String(form.get("gate") ?? "").trim();
    const unloadingLocation = String(form.get("unloading") ?? "").trim();
    const instructions = String(form.get("instructions") ?? "").trim();
    if (!gate || !unloadingLocation || !instructions) return setError("Enter the gate, unloading location, and marshal instructions.");
    try {
      demo.update(draft => {
        const item = draft.deliveries.find(entry => entry.id === load.id && entry.projectId === project.id);
        if (!item || item.status !== "expected") throw new Error("Only an expected load can be reassigned.");
        Object.assign(item, { gate, unloadingLocation, instructions, routing: "approved" });
      });
      setError("");
      setFeedback("Routing approved. The traffic marshal can now see these instructions.");
    } catch (error) {
      setError(failure(error));
    }
  }
  const order = demo.data.orders.find(item => item.id === load.orderId && item.projectId === project.id);
  const editable = load.status === "expected";
  return <div className="stack">
    <PageTitle title={editable ? "Approve unloading location" : "Load details"} subtitle={load.reference} />
    <div className="detail-grid">
      <Card title="Scheduled load">
        <DetailList items={[
          { label: "Purchase order", value: order?.reference ?? "—" }, { label: "Load", value: load.reference },
          { label: "Scheduled", value: formatSchedule(load.scheduledAt) }, { label: "Quantity", value: load.quantity },
          { label: "Routing status", value: stateBadge(load.routing) },
        ]} />
      </Card>
      <Card title="Routing and marshal instructions">
        <form className="stack" onSubmit={submit}>
          <Field label="Entry gate"><input name="gate" defaultValue={load.gate} readOnly={!editable} required /></Field>
          <Field label="Unloading location"><input name="unloading" defaultValue={load.unloadingLocation} readOnly={!editable} required /></Field>
          <Field label="Instructions for traffic marshal">
            <textarea name="instructions" defaultValue={load.instructions} readOnly={!editable} required rows={4} />
          </Field>
          {error && <Notice title="Could not approve routing" tone="negative">{error}</Notice>}
          {feedback && <Notice title="Routing approved" tone="positive">{feedback}</Notice>}
          {editable && <Button type="submit">{load.routing === "approved" ? "Update approved instructions" : "Approve routing"}</Button>}
        </form>
      </Card>
    </div>
    <div className="actions">
      <ActionLink variant="secondary" href={companyPath("site-manager", "deliveries")}>Back to deliveries</ActionLink>
      <ActionLink variant="secondary" href={`/demo/traffic-marshal/load?id=${encodeURIComponent(load.id)}`}>Review marshal view</ActionLink>
    </div>
  </div>;
}

function GateException({ demo, project, visit }: { demo: Demo; project: Project; visit: VehicleVisit }) {
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const unloadingLocation = String(form.get("location") ?? "").trim();
    const instructions = String(form.get("instructions") ?? "").trim();
    if (!unloadingLocation || !instructions) return setError("Enter the location and marshal instructions.");
    try {
      demo.update(draft => {
        const item = draft.visits.find(record => record.id === visit.id && record.projectId === project.id);
        if (!item || item.departedAt) throw new Error("This vehicle is no longer on site.");
        Object.assign(item, { unloadingLocation, instructions, reviewStatus: "approved" });
      });
      setError("");
      setFeedback("The gate exception has been reviewed. Instructions are available to the marshal.");
    } catch (error) {
      setError(failure(error));
    }
  }
  return <div className="stack">
    <PageTitle title="Review unexpected arrival" subtitle={`${visit.reference} / ${project.name}`} eyebrow="Gate exceptions" />
    <div className="detail-grid">
      <Card title="Vehicle details">
        <DetailList items={[
          { label: "Registration", value: visit.registration }, { label: "Purpose", value: purposeLabels[visit.purpose] },
          { label: "Actual arrival", value: formatSchedule(visit.arrivedAt) },
          { label: "Gate", value: visit.gate }, { label: "Gate notes", value: visit.notes || "—" },
          { label: "Review status", value: stateBadge(visit.reviewStatus) },
        ]} />
      </Card>
      <Card title="Assign routing">
        <form onSubmit={submit} className="stack">
          <Field label="Unloading location"><input name="location" defaultValue={visit.unloadingLocation} required /></Field>
          <Field label="Instructions for traffic marshal"><textarea rows={3} name="instructions"
            defaultValue={visit.instructions} required /></Field>
          {error && <Notice title="Could not save review" tone="negative">{error}</Notice>}
          {feedback && <Notice title="Exception reviewed" tone="positive">{feedback}</Notice>}
          <Button type="submit" disabled={Boolean(visit.departedAt)}>Approve vehicle routing</Button>
        </form>
      </Card>
    </div>
    <ActionLink variant="secondary" href={companyPath("site-manager", "exceptions")}>Back to gate exceptions</ActionLink>
  </div>;
}

function SiteOrderRecord({ demo, order }: { demo: Demo; order: PurchaseOrder }) {
  const summary = siteOrderRows(demo, order.projectId).find(entry => entry.id === order.id);
  const loads = demo.data.deliveries.filter(load => load.projectId === order.projectId && load.orderId === order.id);
  return <div className="stack">
    <PageTitle title={order.reference} subtitle={summary?.supplier} />
    <Metrics items={[
      { label: "Order value", value: gbp(orderValue(order)) },
      { label: "Order status", value: statusLabel(order.status) },
      { label: "Accepted quantity", value: summary?.accepted ?? "—" },
    ]} />
    <Card title="Order items">
      <DataTable rows={order.items} rowKey={item => item.id} search={false} columns={[
        { key: "material", label: "Material" }, { key: "specification", label: "Specification" },
        { key: "quantity", label: "Quantity" }, { key: "unit", label: "Unit" },
        { key: "unitPrice", label: "Unit price", sortValue: item => item.unitPrice, render: item => gbp(item.unitPrice) },
      ]} />
    </Card>
    <Card title="Scheduled loads">
      <DataTable rows={loads} rowKey={load => load.id} search={false} empty="No loads scheduled."
        columns={[
          { key: "reference", label: "Load", render: load => <ActionLink variant="ghost"
            href={companyPath("site-manager", "routing", load.id)}>{load.reference}</ActionLink> },
          { key: "scheduledAt", label: "Scheduled", sortValue: load => load.scheduledAt, render: load => formatSchedule(load.scheduledAt) },
          { key: "quantity", label: "Quantity" }, { key: "gate", label: "Gate" },
          { key: "unloadingLocation", label: "Unloading location" },
          { key: "routing", label: "Routing", render: load => stateBadge(load.routing) },
        ]} />
    </Card>
    <div className="actions">
      <ActionLink variant="secondary" href={companyPath("site-manager", "records")}>Back to records</ActionLink>
      <ActionLink variant="secondary" href={companyPath("site-manager", "outstanding")}>Outstanding orders</ActionLink>
    </div>
  </div>;
}

function SiteReceiptRecord({ demo, receipt }: { demo: Demo; receipt: GoodsReceipt }) {
  const load = demo.data.deliveries.find(load => load.id === receipt.deliveryId && load.projectId === receipt.projectId);
  const visit = demo.data.visits.find(visit => visit.id === receipt.visitId && visit.projectId === receipt.projectId);
  const order = demo.data.orders.find(order => order.id === load?.orderId && order.projectId === receipt.projectId);
  const row = { ...receipt, load: load?.reference ?? "—", visit: visit?.reference ?? "—", order: order?.reference ?? "—" };
  return <div className="stack">
    <PageTitle title={receipt.reference} subtitle={formatSchedule(receipt.recordedAt)} />
    <Card title="Goods receipt">
      <DataTable rows={[row]} rowKey={entry => entry.id} search={false} columns={[
        { key: "load", label: "Load" }, { key: "visit", label: "Visit" }, { key: "order", label: "Order" },
        { key: "delivered", label: "Delivered" }, { key: "accepted", label: "Accepted" },
        { key: "rejected", label: "Rejected" }, { key: "shortage", label: "Shortage" },
        { key: "status", label: "Status", render: entry => stateBadge(entry.status) },
      ]} />
    </Card>
    <Card title="Receipt notes">
      <DetailList items={[
        { label: "Damage", value: receipt.damage ? "Recorded" : "None recorded" },
        { label: "Notes", value: receipt.notes || "—" },
        { label: "Evidence reference", value: receipt.evidence || "—" },
      ]} />
    </Card>
    <div className="actions">
      <ActionLink variant="secondary" href={companyPath("site-manager", "records")}>Back to records</ActionLink>
      {load && <ActionLink variant="secondary" href={companyPath("site-manager", "routing", load.id)}>Open load</ActionLink>}
    </div>
  </div>;
}

function SiteRecords({ demo, project, outstanding, exceptions }: {
  demo: Demo; project: Project; outstanding?: boolean; exceptions?: boolean;
}) {
  const [visitFilter, setVisitFilter] = useState(exceptions ? "pending" : "");
  const receipts = demo.data.receipts.filter(receipt => receipt.projectId === project.id && (!exceptions || receipt.status === "exception"));
  const projectVisits = demo.data.visits.filter(visit => visit.projectId === project.id);
  const visits = projectVisits.filter(visit => !visitFilter
    || (visitFilter === "departed" ? Boolean(visit.departedAt) : visit.reviewStatus === visitFilter));
  const orders = siteOrderRows(demo, project.id).filter(order => !outstanding || order.status === "ordered");
  const expected = demo.data.deliveries.filter(load => load.projectId === project.id && load.status === "expected").length;
  const receiptStatus = countLabels(receipts.map(receipt => statusLabel(receipt.status)));
  return <div className="stack">
    <PageTitle title={outstanding ? "Outstanding orders" : exceptions ? "Operational exceptions" : "Project records"} />
    {!outstanding && !exceptions && <Metrics items={[
      { label: "Expected loads", value: expected }, { label: "Recorded visits", value: projectVisits.length },
      { label: "Approved receipts", value: receipts.filter(receipt => receipt.status === "approved").length },
    ]} />}
    {!exceptions && <Card title={outstanding ? "Outstanding purchase orders" : "Purchase orders"}>
      <SiteOrdersTable rows={orders} />
    </Card>}
    {!outstanding && <Card title={exceptions ? "Gate exceptions" : "Vehicle visits"}>
      <Field label="Visit filter"><select value={visitFilter} onChange={event => setVisitFilter(event.target.value)}>
        <option value="">All visits</option><option value="pending">Pending review</option>
        <option value="approved">Routing approved</option><option value="departed">Departed</option>
      </select></Field>
      <DataTable rows={visits} rowKey={visit => visit.id} search placeholder="Search vehicle visits" empty="No visits match these filters."
        columns={[
          { key: "reference", label: "Visit" }, { key: "registration", label: "Registration" },
          { key: "purpose", label: "Purpose", sortValue: visit => purposeLabels[visit.purpose], render: visit => purposeLabels[visit.purpose] },
          { key: "arrivedAt", label: "Arrived", sortValue: visit => visit.arrivedAt, render: visit => formatSchedule(visit.arrivedAt) },
          { key: "departedAt", label: "Departed", sortValue: visit => visit.departedAt ?? "", render: visit => visit.departedAt ? formatSchedule(visit.departedAt) : "—" },
          { key: "review", label: "Record", render: visit => visit.reviewStatus
            ? <ActionLink href={companyPath("site-manager", "exceptions", visit.id)} variant="ghost">Open visit</ActionLink>
            : visit.deliveryId ? <ActionLink href={companyPath("site-manager", "routing", visit.deliveryId)} variant="ghost">Open load</ActionLink> : "—" },
        ]} />
    </Card>}
    {!outstanding && <Card title={exceptions ? "Receiving exceptions" : "Goods receipts"}>
      <DataTable rows={receipts} rowKey={receipt => receipt.id} search={!exceptions} placeholder="Search receipts"
        empty={exceptions ? "No receiving exceptions." : "No goods receipts."} columns={[
          { key: "reference", label: "Receipt", render: receipt => <ActionLink variant="ghost"
            href={`/demo/site-manager/records?receipt=${encodeURIComponent(receipt.id)}`}>{receipt.reference}</ActionLink> },
          { key: "delivered", label: "Delivered" }, { key: "accepted", label: "Accepted" },
          { key: "rejected", label: "Rejected" }, { key: "shortage", label: "Shortage" },
          { key: "damage", label: "Damage", render: receipt => receipt.damage ? "Recorded" : "—" },
          { key: "status", label: "Status", render: receipt => stateBadge(receipt.status) },
        ]} />
    </Card>}
    {!outstanding && !exceptions && <RecordsDonutChart title="Receipt status" data={receiptStatus} empty="No goods receipts." />}
  </div>;
}

const aliases: Record<string, string> = {
  projects: "dashboard", projectsEmpty: "dashboard", projectsFirstActivated: "dashboard", projectsExpanded: "dashboard",
  createFirstProject: "create-project", createProject: "create-project", newProject: "create-project",
  activateFirst: "subscriptions", activateProject: "subscriptions", activation: "subscriptions", subscription: "subscriptions",
  northbank: "project", millLane: "project", siteDashboard: "dashboard",
  registrationLink: "registration-link", employeeInvite: "registration-link", approvalQueue: "approvals", queueAfterApproval: "approvals",
  reviewEmployee: "review-employee", roleAssignment: "review-employee", approvalConfirmed: "review-employee",
  reviewRejection: "review-employee", confirmRejection: "review-employee", rejectionRecorded: "review-employee",
  "expected-deliveries": "deliveries", "outstanding-orders": "outstanding", "routing-approval": "routing",
  "project-records": "records", reports: "records", overview: "company-overview",
  documentRequirements: "settings", "document-requirements": "settings",
};

export function CompanyFeature({ role, view }: { role: Role; view: string }) {
  const demo = useDemo();
  const search = useSearchParams();
  const id = search.get("id") ?? "";
  const screen = aliases[view] ?? view;
  const allowedRole: CompanyRole = role === "site-manager" ? "site-manager" : "main-manager";
  const scoped = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const selectedId = allowedRole === "site-manager" ? demo.projectId
    : id && ["project", "subscriptions", "approvals", "registration-link"].includes(screen) ? id
      : view === "millLane" ? "project-mill-lane" : demo.projectId;
  const project = scoped.find(item => item.id === selectedId);
  const missing = <EmptyState title="Project unavailable" description="Choose a project created by this company to continue."
    action={<ActionLink href={companyPath("main-manager", "dashboard")}>Open company workspace</ActionLink>} />;
  if (screen === "dashboard" || !screen) {
    return allowedRole === "main-manager" ? <CompanyDashboard demo={demo} />
      : project ? <SiteDashboard demo={demo} project={project} /> : missing;
  }
  if (screen === "create-project" && allowedRole === "main-manager") return <CreateProject demo={demo} />;
  if (screen === "company-overview" && allowedRole === "main-manager") return <CompanyOverview demo={demo} />;
  if (screen === "settings" && allowedRole === "main-manager") return <CompanySettings key={demo.data.company.id} demo={demo} />;
  if (screen === "project" && allowedRole === "main-manager") return project ? <ProjectDetail demo={demo} project={project} /> : missing;
  if (screen === "subscriptions" && allowedRole === "main-manager") return project ? <SubscriptionPage key={project.id} demo={demo} project={project} /> : missing;
  if (screen === "approvals") return <ApprovalQueue key={project?.id ?? ""} demo={demo} role={allowedRole} selected={id || allowedRole === "site-manager" ? project : undefined} />;
  if (screen === "registration-link") return project ? <RegistrationLink key={project.id} demo={demo} project={project} role={allowedRole} /> : missing;
  if (screen === "review-employee") {
    const member = demo.data.memberships.find(record => record.id === id && (allowedRole === "main-manager" || record.projectId === demo.projectId));
    const parent = scoped.find(item => item.id === member?.projectId);
    return member && parent ? <ReviewEmployee key={member.id} demo={demo} role={allowedRole} member={member} project={parent} />
      : <EmptyState title="Request unavailable" description="Choose an employee request from this company’s waiting list."
        action={<ActionLink href={companyPath(allowedRole, "approvals")}>Employee approval waiting list</ActionLink>} />;
  }
  if (!project) return missing;
  if (screen === "deliveries" || (screen === "routing" && !id)) return <SiteDeliveries demo={demo} project={project} routingOnly={screen === "routing"} />;
  if (screen === "routing") {
    const load = demo.data.deliveries.find(item => item.id === id && item.projectId === project.id);
    return load ? <RoutingForm key={load.id} demo={demo} project={project} load={load} />
      : <EmptyState title="Scheduled load unavailable" action={<ActionLink href={companyPath(allowedRole, "deliveries")}>Expected deliveries</ActionLink>} />;
  }
  if (screen === "exceptions" && id) {
    const visit = demo.data.visits.find(item => item.id === id && item.projectId === project.id);
    return visit ? <GateException key={visit.id} demo={demo} project={project} visit={visit} />
      : <EmptyState title="Vehicle visit unavailable" action={<ActionLink href={companyPath(allowedRole, "exceptions")}>Gate exceptions</ActionLink>} />;
  }
  if (screen === "records" && search.has("order")) {
    const order = demo.data.orders.find(item => item.id === search.get("order") && item.projectId === project.id);
    return order ? <SiteOrderRecord demo={demo} order={order} />
      : <EmptyState title="Order unavailable" action={<ActionLink href={companyPath("site-manager", "records")}>Project records</ActionLink>} />;
  }
  if (screen === "records" && search.has("receipt")) {
    const receipt = demo.data.receipts.find(item => item.id === search.get("receipt") && item.projectId === project.id);
    return receipt ? <SiteReceiptRecord demo={demo} receipt={receipt} />
      : <EmptyState title="Receipt unavailable" action={<ActionLink href={companyPath("site-manager", "records")}>Project records</ActionLink>} />;
  }
  if (["records", "outstanding", "exceptions"].includes(screen)) return <SiteRecords key={screen} demo={demo} project={project}
    outstanding={screen === "outstanding"} exceptions={screen === "exceptions"} />;
  return <EmptyState title="Workspace view unavailable" action={<ActionLink href={companyPath(allowedRole, "dashboard")}>Open dashboard</ActionLink>} />;
}
