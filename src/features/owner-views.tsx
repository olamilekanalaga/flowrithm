"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RecordsBarChart, RecordsDonutChart } from "@/components/records-charts";
import {
  ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState,
  Field, Metrics, Notice, PageTitle, type Column,
} from "@/components/ui";
import { DEMO_DATE, formatDate, gbp, newId, useDemo } from "@/lib/demo";
import type { Company, DemoData, Notification, OwnerPayment, Subscription } from "@/lib/models";
import { recurringRevenueHistory, retentionSnapshot } from "./owner-commercial-fixtures";

const billingStatuses = ["Paying", "Registered", "Past due", "Pending payment", "Cancelled"] as const;
type CompanyRow = Company & { activeProjects: number; mrr: number; billingStatus: (typeof billingStatuses)[number] };
type NotificationType = Notification["type"];

const columnSpace = {
  company: { minWidth: 174, wrap: "words" },
  project: { minWidth: "clamp(124px, 39vw, 170px)", wrap: "words" },
  event: { minWidth: "clamp(132px, 43vw, 174px)", wrap: "words" },
  reference: { minWidth: 122, wrap: "nowrap" },
  status: { minWidth: 106, wrap: "nowrap" },
  date: { minWidth: 108, wrap: "nowrap" },
  timestamp: { minWidth: 158, wrap: "nowrap" },
  amount: { minWidth: 94, wrap: "nowrap" },
} as const;

const notificationLabels: Record<NotificationType, string> = {
  registration: "Company registered",
  activation: "Subscription activated",
  "payment-failed": "Payment failed",
  cancellation: "Cancellation requested",
};

const notificationActions: Record<NotificationType, string> = {
  registration: "Review registration",
  activation: "Review activation",
  "payment-failed": "Review failed payment",
  cancellation: "Review cancellation",
};

const subscriptionLabels: Record<Subscription["status"], string> = {
  active: "Active",
  "pending-payment": "Pending payment",
  "past-due": "Past due",
  cancelling: "Cancelling",
  cancelled: "Cancelled",
};

function ownerPath(view: string, id?: string) {
  return `/demo/platform-owner/${view}${id ? `/${encodeURIComponent(id)}` : ""}`;
}

function activeBilling(subscription: Subscription) {
  return subscription.status === "active" || subscription.status === "cancelling";
}

function portfolio(data: DemoData): CompanyRow[] {
  const companies = new Map([...data.ownerCompanies, data.company].map((company) => [company.id, company]));
  return [...companies.values()].map((company) => {
    const billing = data.subscriptions.filter((subscription) => subscription.companyId === company.id);
    const active = billing.filter(activeBilling);
    let billingStatus: CompanyRow["billingStatus"] = "Registered";
    if (active.length) billingStatus = "Paying";
    else if (billing.some((subscription) => subscription.status === "past-due")) billingStatus = "Past due";
    else if (billing.some((subscription) => subscription.status === "pending-payment")) billingStatus = "Pending payment";
    else if (billing.length) billingStatus = "Cancelled";
    return {
      ...company,
      activeProjects: active.length,
      mrr: active.reduce((sum, subscription) => sum + subscription.monthlyAmount, 0),
      billingStatus,
    };
  });
}

function duration(start: string, end = DEMO_DATE) {
  const [startYear, startMonth, startDay] = start.slice(0, 10).split("-").map(Number);
  const [endYear, endMonth, endDay] = end.slice(0, 10).split("-").map(Number);
  const months = Math.max(0, (endYear - startYear) * 12 + endMonth - startMonth - Number(endDay < startDay));
  return `${months} ${months === 1 ? "month" : "months"}`;
}

function companyName(data: DemoData, companyId: string) {
  return companyId === data.company.id
    ? data.company.name
    : data.ownerCompanies.find((company) => company.id === companyId)?.name ?? "Company";
}

function projectName(data: DemoData, projectId?: string) {
  return data.projects.find((project) => project.id === projectId)?.name ?? "—";
}

function dateLabel(value?: string) {
  return value ? formatDate(value) : "—";
}

function receivedAt(value: string) {
  const time = value.split("T")[1]?.slice(0, 5);
  return `${formatDate(value)}${time ? ` · ${time}` : ""}`;
}

function orderedNotifications(data: DemoData) {
  return [...data.notifications].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

function subscriptionBadge(status: Subscription["status"]) {
  return (
    <Badge tone={status === "active" ? "positive" : status === "past-due" ? "warning" : "neutral"}>
      {subscriptionLabels[status]}
    </Badge>
  );
}

function Overview({ data }: { data: DemoData }) {
  const companies = portfolio(data);
  const active = data.subscriptions.filter(activeBilling);
  const mrr = active.reduce((sum, subscription) => sum + subscription.monthlyAmount, 0);
  const cancellations = active.filter((subscription) => subscription.status === "cancelling")
    .sort((first, second) => (first.cancelledAt ?? first.renewsAt ?? "").localeCompare(second.cancelledAt ?? second.renewsAt ?? ""));
  const revenueTrend = [...recurringRevenueHistory.map(({ month, revenue }) => ({ label: month, value: revenue })), { label: "Dec", value: mrr }];
  const billingBreakdown = billingStatuses.map((label) => ({ label, value: companies.filter((company) => company.billingStatus === label).length }));
  const { startingCompanies, retainedCompanies, month } = retentionSnapshot;
  return (
    <div className="stack">
      <PageTitle title="Overview" />
      <Metrics items={[
        { label: "Registered companies", value: companies.length },
        { label: "Paying companies", value: companies.filter((company) => company.activeProjects > 0).length },
        { label: "Paid active projects", value: active.length, detail: `${cancellations.length} cancellation${cancellations.length === 1 ? "" : "s"} scheduled` },
        { label: "Monthly recurring revenue", value: gbp(mrr) },
        { label: "Annual recurring revenue", value: gbp(mrr * 12), detail: "Current MRR × 12" },
        { label: "Company retention", value: `${Math.round(retainedCompanies / startingCompanies * 100)}%`, detail: `${month} · ${retainedCompanies} of ${startingCompanies}` },
      ]} />
      <div className="detail-grid items-start">
        <RecordsBarChart title="Monthly recurring revenue" data={revenueTrend} formatValue={gbp}
          subtitle="Sep–Nov 2026 are fictional snapshots. December uses current demo subscriptions." />
        <RecordsDonutChart title="Company billing status" data={billingBreakdown} />
      </div>
      <Card title="Upcoming cancellations" action={<ActionLink href={ownerPath("cancellations")} variant="secondary">View cancellations</ActionLink>}>
        <CancellationTable data={data} rows={cancellations.slice(0, 5)} search={false} empty="No cancellations scheduled" />
      </Card>
      <Card title="Recent notifications" action={<ActionLink href={ownerPath("notifications")} variant="secondary">Open notifications</ActionLink>}>
        <NotificationTable data={data} rows={orderedNotifications(data).slice(0, 5)} search={false} empty="No notifications" />
      </Card>
      <div className="actions"><ActionLink href={ownerPath("companies")} variant="secondary">Browse companies</ActionLink></div>
    </div>
  );
}

function Companies({ data }: { data: DemoData }) {
  const [filter, setFilter] = useState("all");
  const all = portfolio(data);
  const rows = all.filter((company) => filter === "all" || company.billingStatus === filter);
  return (
    <div className="stack">
      <PageTitle title="Companies" />
      <Metrics items={[
        { label: "Registered", value: all.length },
        { label: "Paying", value: all.filter((company) => company.activeProjects > 0).length },
        { label: "Past due", value: all.filter((company) => company.billingStatus === "Past due").length },
      ]} />
      <Card>
        <div className="stack">
          <div className="max-w-52">
            <Field label="Billing status">
              <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">All statuses</option>
                {billingStatuses.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </Field>
          </div>
          <DataTable rows={rows} rowKey={(company) => company.id} label="Companies" search placeholder="Search companies" empty="No companies match these filters" columns={[
            {
              key: "name", label: "Company", minWidth: "clamp(146px, calc(100vw - 176px), 205px)", wrap: "words",
              sortValue: (company) => company.name,
              render: (company) => (
                <ActionLink href={ownerPath("company", company.id)} variant="ghost">
                  <span className="break-normal text-left whitespace-normal">{company.name}</span>
                </ActionLink>
              ),
            },
            {
              key: "billingStatus", label: "Status", ...columnSpace.status,
              sortValue: (company) => company.billingStatus,
              render: (company) => <Badge tone={company.billingStatus === "Paying" ? "positive" : "neutral"}>{company.billingStatus}</Badge>,
            },
            { key: "activeProjects", label: "Paid projects", sortValue: (company) => company.activeProjects },
            { key: "mrr", label: "MRR", ...columnSpace.amount, sortValue: (company) => company.mrr, render: (company) => gbp(company.mrr) },
            {
              key: "registeredAt", label: "Registered", ...columnSpace.date,
              sortValue: (company) => company.registeredAt,
              render: (company) => formatDate(company.registeredAt),
            },
          ]} />
        </div>
      </Card>
    </div>
  );
}

function SubscriptionTable({ data, rows }: { data: DemoData; rows: Subscription[] }) {
  return (
    <DataTable rows={rows} rowKey={(subscription) => subscription.id} label="Subscriptions" search placeholder="Search subscriptions" empty="No subscriptions match these filters" columns={[
      { key: "project", label: "Project", ...columnSpace.project, sortValue: (subscription) => projectName(data, subscription.projectId), render: (subscription) => projectName(data, subscription.projectId) },
      { key: "company", label: "Company", ...columnSpace.company, sortValue: (subscription) => companyName(data, subscription.companyId), render: (subscription) => companyName(data, subscription.companyId) },
      { key: "status", label: "Status", ...columnSpace.status, sortValue: (subscription) => subscriptionLabels[subscription.status], render: (subscription) => subscriptionBadge(subscription.status) },
      { key: "monthlyAmount", label: "Monthly", ...columnSpace.amount, sortValue: (subscription) => subscription.monthlyAmount, render: (subscription) => gbp(subscription.monthlyAmount) },
      { key: "activatedAt", label: "Duration", sortValue: (subscription) => subscription.activatedAt, render: (subscription) => duration(subscription.activatedAt, subscription.status === "cancelled" ? subscription.cancelledAt : undefined) },
      { key: "renewsAt", label: "Renewal", ...columnSpace.date, sortValue: (subscription) => subscription.renewsAt ?? "", render: (subscription) => dateLabel(subscription.renewsAt) },
      { key: "detail", label: "Details", render: (subscription) => <ActionLink href={ownerPath(subscription.status === "cancelling" || subscription.status === "cancelled" ? "cancel" : "activation", subscription.id)} variant="ghost">Open details</ActionLink> },
    ]} />
  );
}

function Account({ data, id }: { data: DemoData; id?: string }) {
  const company = portfolio(data).find((entry) => entry.id === (id || data.company.id));
  if (!company) return <EmptyState title="Company not found" action={<ActionLink href={ownerPath("companies")}>Browse companies</ActionLink>} />;
  const subscriptions = data.subscriptions.filter((subscription) => subscription.companyId === company.id);
  const firstActivation = [...subscriptions].sort((first, second) => first.activatedAt.localeCompare(second.activatedAt))[0];
  const recentPayments = data.payments.filter((payment) => payment.companyId === company.id)
    .sort((first, second) => second.date.localeCompare(first.date)).slice(0, 3);
  const nextRenewal = subscriptions.filter((subscription) => subscription.status === "active")
    .map((subscription) => subscription.renewsAt).filter(Boolean).sort()[0];
  return (
    <div className="stack">
      <PageTitle title={company.name} />
      <Metrics items={[
        { label: "Paid active projects", value: company.activeProjects },
        { label: "Monthly recurring revenue", value: gbp(company.mrr) },
        { label: "Subscription duration", value: firstActivation ? duration(firstActivation.activatedAt) : "—" },
        { label: "Next renewal", value: dateLabel(nextRenewal) },
      ]} />
      <div className="detail-grid items-start">
        <Card title="Company details">
          <DetailList items={[
            { label: "Company", value: company.name },
            { label: "Company number", value: company.registrationNumber },
            { label: "Registered on", value: dateLabel(company.registeredAt) },
            { label: "Billing status", value: <Badge>{company.billingStatus}</Badge> },
          ]} />
        </Card>
        <Card title="Billing contact">
          <DetailList items={[
            { label: "Contact", value: company.contactName },
            { label: "Email", value: company.email },
            { label: "Phone", value: company.phone || "—" },
          ]} />
        </Card>
      </div>
      <Card title="Project subscriptions"><SubscriptionTable data={data} rows={subscriptions} /></Card>
      <Card title="Recent payments" action={<ActionLink href={ownerPath("payments", company.id)} variant="secondary">View payment history</ActionLink>}>
        <OwnerPaymentTable data={data} rows={recentPayments} showCompany={false} search={false} empty="No payments recorded" />
      </Card>
      <div className="actions">
        <ActionLink href={ownerPath("cancellations", company.id)} variant="secondary">View cancellation history</ActionLink>
        <ActionLink href={ownerPath("companies")} variant="secondary">Back to companies</ActionLink>
      </div>
    </div>
  );
}

function Subscriptions({ data }: { data: DemoData }) {
  const [status, setStatus] = useState("all");
  return (
    <div className="stack">
      <PageTitle title="Subscriptions" />
      <Card>
        <div className="stack">
          <div className="max-w-52">
            <Field label="Subscription status">
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="all">All statuses</option>
                {Object.entries(subscriptionLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
          </div>
          <SubscriptionTable data={data} rows={data.subscriptions.filter((subscription) => status === "all" || subscription.status === status)} />
        </div>
      </Card>
    </div>
  );
}

function OwnerPaymentTable({ data, rows, showCompany = true, search = true, empty = "No payments match these filters" }: {
  data: DemoData; rows: OwnerPayment[]; showCompany?: boolean; search?: boolean; empty?: string;
}) {
  const companyColumn: Column<OwnerPayment> = {
    key: "company", label: "Company", ...columnSpace.company,
    sortValue: (payment) => companyName(data, payment.companyId), render: (payment) => companyName(data, payment.companyId),
  };
  return (
    <DataTable rows={rows} rowKey={(payment) => payment.id} label="Payments" search={search} placeholder="Search payments" empty={empty} columns={[
      { key: "reference", label: "Reference", ...columnSpace.reference, sortValue: (payment) => payment.reference },
      ...(showCompany ? [companyColumn] : []),
      { key: "project", label: "Project", ...columnSpace.project, sortValue: (payment) => projectName(data, payment.projectId), render: (payment) => projectName(data, payment.projectId) },
      { key: "date", label: "Date", ...columnSpace.date, sortValue: (payment) => payment.date, render: (payment) => dateLabel(payment.date) },
      { key: "amount", label: "Amount", ...columnSpace.amount, sortValue: (payment) => payment.amount, render: (payment) => gbp(payment.amount) },
      { key: "status", label: "Status", ...columnSpace.status, sortValue: (payment) => payment.status, render: (payment) => <Badge tone={payment.status === "paid" ? "positive" : "warning"}>{payment.status === "paid" ? "Paid" : "Failed"}</Badge> },
      { key: "detail", label: "Details", render: (payment) => <ActionLink href={ownerPath(payment.status === "failed" ? "payment-failure" : "payment", payment.id)} variant="ghost">Open payment</ActionLink> },
    ]} />
  );
}

function Payments({ data, id }: { data: DemoData; id?: string }) {
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const scope = data.payments.filter((payment) => !id || payment.companyId === id);
  const rows = scope.filter((payment) => (status === "all" || payment.status === status) && (!from || payment.date.slice(0, 10) >= from))
    .sort((first, second) => second.date.localeCompare(first.date));
  return (
    <div className="stack">
      <PageTitle title="Payments" subtitle={id ? companyName(data, id) : undefined} />
      <Metrics items={[
        { label: "Payments received", value: gbp(scope.filter((payment) => payment.status === "paid").reduce((total, payment) => total + payment.amount, 0)) },
        { label: "Failed payments", value: scope.filter((payment) => payment.status === "failed").length },
      ]} />
      <Card>
        <div className="stack">
          <div className="form-grid">
            <Field label="Payment status">
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="all">All statuses</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
              </select>
            </Field>
            <Field label="From date"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          </div>
          <OwnerPaymentTable data={data} rows={rows} showCompany={!id} />
        </div>
      </Card>
      {id ? <div className="actions"><ActionLink href={ownerPath("company", id)} variant="secondary">Back to company</ActionLink></div> : null}
    </div>
  );
}

function eventTarget(event: Notification) {
  if (event.type === "registration") return ownerPath("registration", event.companyId);
  return ownerPath(event.type === "cancellation" ? "cancel" : event.type === "payment-failed" ? "payment-failure" : "activation", event.referenceId ?? event.projectId ?? event.companyId);
}

function NotificationTable({ data, rows, search = true, empty }: {
  data: DemoData; rows: Notification[]; search?: boolean; empty: string;
}) {
  const { update } = useDemo();
  const router = useRouter();

  function review(event: Notification) {
    if (!event.read) update((draft) => {
      const entry = draft.notifications.find((item) => item.id === event.id);
      if (entry) entry.read = true;
    });
    router.push(eventTarget(event));
  }

  return (
    <DataTable rows={rows} rowKey={(event) => event.id} label="Notifications" search={search} placeholder="Search notifications" empty={empty} columns={[
      { key: "type", label: "Event", ...columnSpace.event, sortValue: (event) => notificationLabels[event.type], render: (event) => notificationLabels[event.type] },
      { key: "company", label: "Company", ...columnSpace.company, sortValue: (event) => companyName(data, event.companyId), render: (event) => companyName(data, event.companyId) },
      { key: "project", label: "Project", ...columnSpace.project, sortValue: (event) => projectName(data, event.projectId), render: (event) => projectName(data, event.projectId) },
      { key: "createdAt", label: "Received", ...columnSpace.timestamp, sortValue: (event) => event.createdAt, render: (event) => receivedAt(event.createdAt) },
      { key: "read", label: "Status", ...columnSpace.status, sortValue: (event) => event.read ? "Read" : "Unread", render: (event) => <Badge tone={event.read ? "neutral" : "warning"}>{event.read ? "Read" : "Unread"}</Badge> },
      { key: "review", label: "Review", render: (event) => <Button variant="ghost" onClick={() => review(event)}>{notificationActions[event.type]}</Button> },
    ]} />
  );
}

function Notifications({ data }: { data: DemoData }) {
  const { update } = useDemo();
  const [type, setType] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const all = orderedNotifications(data);
  const rows = all.filter((entry) => (type === "all" || entry.type === type) && (!unreadOnly || !entry.read));
  const unread = all.filter((entry) => !entry.read).length;

  return (
    <div className="stack">
      <PageTitle title="Notifications" />
      <Metrics items={[{ label: "Unread", value: unread }, { label: "Notifications", value: all.length }]} />
      <Card>
        <div className="stack">
          <div className="toolbar">
            <div className="min-w-52">
              <Field label="Event type">
                <select value={type} onChange={(event) => setType(event.target.value)}>
                  <option value="all">All events</option>
                  {Object.entries(notificationLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
                </select>
              </Field>
            </div>
            <div className="actions">
              <Button variant="secondary" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(!unreadOnly)}>{unreadOnly ? "Show all alerts" : "Show unread only"}</Button>
              <Button variant="secondary" disabled={!unread} onClick={() => update((draft) => { draft.notifications.forEach((entry) => { entry.read = true; }); })}>Mark all as read</Button>
            </div>
          </div>
          <NotificationTable data={data} rows={rows} empty={unreadOnly ? "No unread notifications match these filters" : "No notifications match these filters"} />
        </div>
      </Card>
      <div className="actions"><ActionLink href={ownerPath("dashboard")} variant="secondary">Back to overview</ActionLink></div>
    </div>
  );
}

function CancellationTable({ data, rows, search = true, empty = "No cancellations match" }: {
  data: DemoData; rows: Subscription[]; search?: boolean; empty?: string;
}) {
  return (
    <DataTable rows={rows} rowKey={(subscription) => subscription.id} label="Cancellations" search={search} placeholder="Search cancellations" empty={empty} columns={[
      { key: "project", label: "Project", ...columnSpace.project, sortValue: (subscription) => projectName(data, subscription.projectId), render: (subscription) => projectName(data, subscription.projectId) },
      { key: "company", label: "Company", ...columnSpace.company, sortValue: (subscription) => companyName(data, subscription.companyId), render: (subscription) => companyName(data, subscription.companyId) },
      { key: "status", label: "Status", ...columnSpace.status, sortValue: (subscription) => subscriptionLabels[subscription.status], render: (subscription) => subscriptionBadge(subscription.status) },
      { key: "effectiveDate", label: "Effective date", ...columnSpace.date, sortValue: (subscription) => subscription.cancelledAt ?? subscription.renewsAt ?? "", render: (subscription) => dateLabel(subscription.cancelledAt ?? subscription.renewsAt) },
      { key: "monthlyAmount", label: "Monthly charge", ...columnSpace.amount, sortValue: (subscription) => subscription.monthlyAmount, render: (subscription) => gbp(subscription.monthlyAmount) },
      { key: "review", label: "Review", render: (subscription) => <ActionLink href={ownerPath("cancel", subscription.id)} variant="ghost">Review cancellation</ActionLink> },
    ]} />
  );
}

function Cancellations({ data, id }: { data: DemoData; id?: string }) {
  const rows = data.subscriptions.filter((item) => (item.status === "cancelling" || item.status === "cancelled") && (!id || item.companyId === id));
  return (
    <div className="stack">
      <PageTitle title="Cancellations" subtitle={id ? companyName(data, id) : undefined} />
      <Card><CancellationTable data={data} rows={rows} /></Card>
      {id ? <div className="actions"><ActionLink href={ownerPath("company", id)} variant="secondary">Back to company</ActionLink></div> : null}
    </div>
  );
}

function resolveSubscription(data: DemoData, reference: string | undefined, statuses?: Subscription["status"][]) {
  const available = statuses ? data.subscriptions.filter((subscription) => statuses.includes(subscription.status)) : data.subscriptions;
  if (!reference) return available[0];
  return available.find((subscription) => subscription.id === reference)
    ?? available.find((subscription) => subscription.projectId === reference)
    ?? available.find((subscription) => subscription.companyId === reference);
}

function findEvent(data: DemoData, type: NotificationType, companyId: string, projectId?: string) {
  return orderedNotifications(data).find((item) => item.type === type && item.companyId === companyId && (!projectId || projectId === item.projectId));
}

function Cancellation({ data, id }: { data: DemoData; id?: string }) {
  const { update } = useDemo();
  const subscription = resolveSubscription(data, id, ["cancelling", "cancelled"]);
  if (!subscription) return <EmptyState title="Cancellation not found" action={<ActionLink href={ownerPath("cancellations")}>View cancellations</ActionLink>} />;
  const effective = subscription.status === "cancelled";
  const effectiveDate = subscription.cancelledAt ?? subscription.renewsAt;
  const event = findEvent(data, "cancellation", subscription.companyId, subscription.projectId);
  const company = portfolio(data).find((record) => record.id === subscription.companyId);
  const currentMrr = company?.mrr ?? 0;
  const after = effective ? currentMrr : Math.max(0, currentMrr - subscription.monthlyAmount);
  return (
    <div className="stack">
      <PageTitle title="Cancellation" subtitle={`${companyName(data, subscription.companyId)} · ${projectName(data, subscription.projectId)}`} />
      {effective && <Notice title="Simulated cancellation applied" tone="positive" />}
      <Metrics items={[
        { label: "Status", value: subscriptionLabels[subscription.status] },
        { label: "Effective date", value: dateLabel(effectiveDate) },
        { label: "Monthly revenue change", value: `−${gbp(subscription.monthlyAmount)}` },
      ]} />
      <div className="detail-grid items-start">
        <Card title="Cancellation request">
          <DetailList items={[
            { label: "Company", value: companyName(data, subscription.companyId) },
            { label: "Project", value: projectName(data, subscription.projectId) },
            { label: "Requested on", value: event ? receivedAt(event.createdAt) : "—" },
            { label: "Effective date", value: dateLabel(effectiveDate) },
            { label: "Reason", value: subscription.cancellationReason || "Project completed" },
            { label: "Current status", value: subscriptionBadge(subscription.status) },
          ]} />
        </Card>
        <Card title="Impact on recurring revenue">
          <DetailList items={[
            { label: "Project monthly charge", value: gbp(subscription.monthlyAmount) },
            { label: "Company MRR before cancellation", value: gbp(effective ? currentMrr + subscription.monthlyAmount : currentMrr) },
            { label: "Company MRR after cancellation", value: gbp(after) },
            { label: "Company remains paying", value: after > 0 ? "Yes" : "No" },
          ]} />
        </Card>
      </div>
      <div className="actions">
        {!effective && <Button onClick={() => update((draft) => {
          const target = draft.subscriptions.find((item) => item.id === subscription.id && item.status === "cancelling");
          if (target) {
            target.cancelledAt = effectiveDate ?? DEMO_DATE;
            target.status = "cancelled";
          }
        })}>Apply simulated cancellation</Button>}
        <ActionLink href={ownerPath("company", subscription.companyId)} variant="secondary">View company account</ActionLink>
        <ActionLink href={ownerPath("notifications")} variant="secondary">Back to notifications</ActionLink>
      </div>
    </div>
  );
}

function resolvePayment(data: DemoData, reference?: string, failedOnly = false) {
  const rows = failedOnly ? data.payments.filter((candidate) => candidate.status === "failed") : data.payments;
  if (!reference) return rows[0];
  return rows.find((candidate) => candidate.id === reference)
    ?? rows.find((candidate) => candidate.projectId === reference)
    ?? rows.find((candidate) => candidate.companyId === reference);
}

function PaymentDetail({ data, id, failedOnly }: { data: DemoData; id?: string; failedOnly: boolean }) {
  const { update } = useDemo();
  const payment = resolvePayment(data, id, failedOnly);
  const retry = payment && data.payments.find((entry) => entry.reference === `${payment.reference}-RETRY`);
  if (!payment) return <EmptyState title="Payment not found" action={<ActionLink href={ownerPath("payments")}>View payment history</ActionLink>} />;

  function retryPayment(current: OwnerPayment) {
    update((draft) => {
      const reference = `${current.reference}-RETRY`;
      if (draft.payments.some((entry) => entry.reference === reference)) return;
      draft.payments.push({ ...current, id: newId("payment"), date: DEMO_DATE, reference, status: "paid" });
      const subscription = draft.subscriptions.find((item) =>
        item.companyId === current.companyId && item.projectId === current.projectId && item.status === "past-due");
      if (subscription) subscription.status = "active";
    });
  }

  return (
    <div className="stack">
      <PageTitle title={payment.status === "failed" ? "Failed payment" : "Payment detail"} subtitle={companyName(data, payment.companyId)} />
      {retry && <Notice title="Simulated retry recorded" tone="positive" />}
      <Card title="Payment attempt">
        <DetailList items={[
          { label: "Reference", value: payment.reference },
          { label: "Company", value: companyName(data, payment.companyId) },
          { label: "Project", value: projectName(data, payment.projectId) },
          { label: "Attempted on", value: receivedAt(payment.date) },
          { label: "Amount", value: gbp(payment.amount) },
          { label: "Result", value: <Badge tone={payment.status === "failed" ? "warning" : "positive"}>{payment.status === "failed" ? "Failed" : "Paid"}</Badge> },
        ]} />
      </Card>
      <div className="actions">
        {payment.status === "failed" && !retry && <Button onClick={() => retryPayment(payment)}>Record simulated retry</Button>}
        <ActionLink href={ownerPath("payments", payment.companyId)} variant="secondary">View payment history</ActionLink>
        <ActionLink href={ownerPath("notifications")} variant="secondary">Back to notifications</ActionLink>
      </div>
    </div>
  );
}

function RegistrationDetail({ data, id }: { data: DemoData; id?: string }) {
  const company = portfolio(data).find((entry) => entry.id === (id || data.company.id));
  if (!company) return <EmptyState title="Registration not found" action={<ActionLink href={ownerPath("companies")}>Browse companies</ActionLink>} />;
  return (
    <div className="stack">
      <PageTitle title="Company registration" subtitle={company.name} />
      <Card title="Registration details">
        <DetailList items={[
          { label: "Company", value: company.name },
          { label: "Registration number", value: company.registrationNumber },
          { label: "Registered on", value: dateLabel(company.registeredAt) },
          { label: "Main contact", value: company.contactName },
          { label: "Email", value: company.email },
          { label: "Paid active projects", value: company.activeProjects },
        ]} />
      </Card>
      <div className="actions">
        <ActionLink href={ownerPath("company", company.id)}>View company account</ActionLink>
        <ActionLink href={ownerPath("notifications")} variant="secondary">Back to notifications</ActionLink>
      </div>
    </div>
  );
}

function ActivationDetail({ data, id }: { data: DemoData; id?: string }) {
  const subscription = resolveSubscription(data, id);
  if (!subscription) return <EmptyState title="Subscription not found" action={<ActionLink href={ownerPath("subscriptions")}>View subscriptions</ActionLink>} />;
  return (
    <div className="stack">
      <PageTitle title="Project subscription" subtitle={companyName(data, subscription.companyId)} />
      <Card title="Subscription details">
        <DetailList items={[
          { label: "Project", value: projectName(data, subscription.projectId) },
          { label: "Status", value: subscriptionBadge(subscription.status) },
          { label: "Activated on", value: dateLabel(subscription.activatedAt) },
          { label: "Next renewal", value: dateLabel(subscription.renewsAt) },
          { label: "Duration", value: duration(subscription.activatedAt) },
          { label: "Monthly amount", value: gbp(subscription.monthlyAmount) },
        ]} />
      </Card>
      <div className="actions">
        <ActionLink href={ownerPath("company", subscription.companyId)}>View company account</ActionLink>
        <ActionLink href={ownerPath("notifications")} variant="secondary">Back to notifications</ActionLink>
      </div>
    </div>
  );
}

export function OwnerView({ view }: { view: string }) {
  const { data } = useDemo();
  const [screen, id] = view.split("/");
  switch (screen) {
    case "companies": return <Companies data={data} />;
    case "company": return <Account data={data} id={id} />;
    case "subscriptions": return <Subscriptions data={data} />;
    case "payments": return <Payments key={id} data={data} id={id} />;
    case "payment": return <PaymentDetail data={data} id={id} failedOnly={false} />;
    case "payment-failure": return <PaymentDetail data={data} id={id} failedOnly />;
    case "notifications": return <Notifications data={data} />;
    case "cancellations": return <Cancellations data={data} id={id} />;
    case "cancel":
    case "cancel-effective": return <Cancellation data={data} id={id} />;
    case "registration": return <RegistrationDetail data={data} id={id} />;
    case "activation": return <ActivationDetail data={data} id={id} />;
    default: return <Overview data={data} />;
  }
}
