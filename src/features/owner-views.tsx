"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState,
  Field, Metrics, Notice, PageTitle,
} from "@/components/ui";
import { DEMO_DATE, formatDate, gbp, newId, useDemo } from "@/lib/demo";
import type { Company, DemoData, Notification, OwnerPayment, Subscription } from "@/lib/models";
import { recurringRevenueHistory, retentionSnapshot } from "./owner-commercial-fixtures";

type CompanyRow = Company & { activeProjects: number; mrr: number; billingStatus: string };
type NotificationType = Notification["type"];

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
    let billingStatus = "Registered";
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

function RevenueChart({ mrr }: { mrr: number }) {
  const history = [...recurringRevenueHistory, { month: "Dec", revenue: mrr }];
  return (
    <Card title="Monthly recurring revenue">
      <figure aria-label={history.map((entry) => `${entry.month} ${gbp(entry.revenue)}`).join(", ")}>
        <div className="h-48 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={history} margin={{ top: 24, right: 5, left: 5, bottom: 0 }} barCategoryGap="48%">
              <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "#606060", fontSize: 12 }} />
              <YAxis hide domain={[0, Math.max(1050, mrr * 1.14)]} />
              <Tooltip formatter={(value) => [gbp(Number(value)), "MRR"]} cursor={{ fill: "#f2f2f2" }} />
              <Bar dataKey="revenue" isAnimationActive={false}>
                {history.map((entry, index) => <Cell key={entry.month} fill={index === history.length - 1 ? "#131313" : "#d4d4d4"} />)}
                <LabelList
                  dataKey="revenue"
                  position="top"
                  formatter={(value: unknown) => gbp(Number(value))}
                  fill="#272727"
                  fontSize={12}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>
    </Card>
  );
}

function Overview({ data }: { data: DemoData }) {
  const companies = portfolio(data);
  const active = data.subscriptions.filter(activeBilling);
  const mrr = active.reduce((sum, subscription) => sum + subscription.monthlyAmount, 0);
  const cancellations = active.filter((subscription) => subscription.status === "cancelling");
  const upcoming = [...cancellations].sort((a, b) => (a.cancelledAt ?? "").localeCompare(b.cancelledAt ?? ""))[0];
  const latest = orderedNotifications(data)[0];
  const { startingCompanies, retainedCompanies, month } = retentionSnapshot;
  return (
    <div className="stack">
      <PageTitle title="Platform owner dashboard" subtitle={`${formatDate(DEMO_DATE)} · Fictional demonstration`} />
      <Metrics items={[
        { label: "Registered companies", value: companies.length },
        { label: "Paying companies", value: companies.filter((company) => company.activeProjects > 0).length },
        { label: "Paid active projects", value: active.length, detail: `${cancellations.length} cancellation${cancellations.length === 1 ? "" : "s"} scheduled` },
        { label: "Monthly recurring revenue", value: gbp(mrr) },
        { label: "Annual recurring revenue", value: gbp(mrr * 12), detail: "Current MRR × 12" },
        { label: "Company retention", value: `${Math.round(retainedCompanies / startingCompanies * 100)}%`, detail: `${month} · ${retainedCompanies} of ${startingCompanies}` },
      ]} />
      <div className="detail-grid items-start">
        <RevenueChart mrr={mrr} />
        <div className="stack">
          <Card title="Upcoming cancellation">
            {upcoming ? (
              <div className="stack">
                <DetailList items={[
                  { label: "Company", value: companyName(data, upcoming.companyId) },
                  { label: "Project", value: projectName(data, upcoming.projectId) },
                  { label: "Effective date", value: dateLabel(upcoming.cancelledAt ?? upcoming.renewsAt) },
                  { label: "Monthly charge", value: gbp(upcoming.monthlyAmount) },
                ]} />
                <ActionLink href={ownerPath("cancel", upcoming.id)}>Review cancellation</ActionLink>
              </div>
            ) : <EmptyState title="No cancellation scheduled" />}
          </Card>
          <Card title="Notifications">
            <div className="stack">
              <DetailList items={[
                { label: "Latest", value: latest ? notificationLabels[latest.type] : "No notifications" },
                { label: "Received", value: latest ? receivedAt(latest.createdAt) : "—" },
              ]} />
              <ActionLink href={ownerPath("notifications")}>Open notification centre</ActionLink>
            </div>
          </Card>
        </div>
      </div>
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
      <PageTitle title="Companies and subscriptions" subtitle="Registered construction companies" />
      <Metrics items={[
        { label: "Registered", value: all.length },
        { label: "Paying", value: all.filter((company) => company.activeProjects > 0).length },
        { label: "Past due", value: all.filter((company) => company.billingStatus === "Past due").length },
      ]} />
      <Card title="Company directory">
        <div className="stack">
          <div className="max-w-52">
            <Field label="Billing status">
              <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">All statuses</option>
                {["Paying", "Registered", "Past due", "Pending payment", "Cancelled"].map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </Field>
          </div>
          <DataTable rows={rows} rowKey={(company) => company.id} search placeholder="Search companies" empty="No companies match these filters" columns={[
            { key: "name", label: "Company", sortValue: (company) => company.name, render: (company) => <ActionLink href={ownerPath("company", company.id)} variant="ghost">{company.name}</ActionLink> },
            { key: "billingStatus", label: "Status", sortValue: (company) => company.billingStatus, render: (company) => <Badge tone={company.billingStatus === "Paying" ? "positive" : "neutral"}>{company.billingStatus}</Badge> },
            { key: "activeProjects", label: "Paid projects", sortValue: (company) => company.activeProjects },
            { key: "mrr", label: "MRR", sortValue: (company) => company.mrr, render: (company) => gbp(company.mrr) },
            { key: "registeredAt", label: "Registered", sortValue: (company) => company.registeredAt, render: (company) => formatDate(company.registeredAt) },
          ]} />
        </div>
      </Card>
    </div>
  );
}

function SubscriptionTable({ data, rows }: { data: DemoData; rows: Subscription[] }) {
  return (
    <DataTable rows={rows} rowKey={(subscription) => subscription.id} search placeholder="Search subscriptions" empty="No subscriptions match these filters" columns={[
      { key: "project", label: "Project", sortValue: (subscription) => projectName(data, subscription.projectId), render: (subscription) => projectName(data, subscription.projectId) },
      { key: "company", label: "Company", sortValue: (subscription) => companyName(data, subscription.companyId), render: (subscription) => companyName(data, subscription.companyId) },
      { key: "status", label: "Status", sortValue: (subscription) => subscriptionLabels[subscription.status], render: (subscription) => subscriptionBadge(subscription.status) },
      { key: "monthlyAmount", label: "Monthly", sortValue: (subscription) => subscription.monthlyAmount, render: (subscription) => gbp(subscription.monthlyAmount) },
      { key: "activatedAt", label: "Duration", sortValue: (subscription) => subscription.activatedAt, render: (subscription) => duration(subscription.activatedAt, subscription.status === "cancelled" ? subscription.cancelledAt : undefined) },
      { key: "renewsAt", label: "Renewal", sortValue: (subscription) => subscription.renewsAt ?? "", render: (subscription) => dateLabel(subscription.renewsAt) },
      { key: "detail", label: "Details", render: (subscription) => <ActionLink href={ownerPath(subscription.status === "cancelling" || subscription.status === "cancelled" ? "cancel" : "activation", subscription.id)} variant="ghost">Open details</ActionLink> },
    ]} />
  );
}

function Account({ data, id }: { data: DemoData; id?: string }) {
  const company = portfolio(data).find((entry) => entry.id === (id || data.company.id));
  if (!company) return <EmptyState title="Company not found" action={<ActionLink href={ownerPath("companies")}>Browse companies</ActionLink>} />;
  const subscriptions = data.subscriptions.filter((subscription) => subscription.companyId === company.id);
  const firstActivation = [...subscriptions].sort((first, second) => first.activatedAt.localeCompare(second.activatedAt))[0];
  const latestPayment = [...data.payments].filter((payment) => payment.companyId === company.id)
    .sort((first, second) => second.date.localeCompare(first.date))[0];
  const nextRenewal = subscriptions.filter(activeBilling)
    .map((subscription) => subscription.renewsAt).filter(Boolean).sort()[0];
  return (
    <div className="stack">
      <PageTitle title="Company account" subtitle={company.name} />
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
        <div className="stack">
          <Card title="Billing contact">
            <DetailList items={[
              { label: "Contact", value: company.contactName },
              { label: "Email", value: company.email },
              { label: "Phone", value: company.phone || "—" },
            ]} />
          </Card>
          <Card title="Payment activity">
            <div className="stack">
              <DetailList items={[
                { label: "Latest payment", value: latestPayment ? gbp(latestPayment.amount) : "—" },
                { label: "Date", value: dateLabel(latestPayment?.date) },
                { label: "Result", value: latestPayment?.status === "paid" ? "Paid" : latestPayment ? "Failed" : "—" },
              ]} />
              <ActionLink href={ownerPath("payments", company.id)}>View payment history</ActionLink>
            </div>
          </Card>
        </div>
      </div>
      <Card title="Project subscriptions"><SubscriptionTable data={data} rows={subscriptions} /></Card>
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
      <PageTitle title="Project subscriptions" subtitle="One subscription per activated company project" />
      <Card title="Subscription register">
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

function Payments({ data, id }: { data: DemoData; id?: string }) {
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const scope = data.payments.filter((payment) => !id || payment.companyId === id);
  const rows = scope.filter((payment) => (status === "all" || payment.status === status) && (!from || payment.date.slice(0, 10) >= from))
    .sort((first, second) => second.date.localeCompare(first.date));
  return (
    <div className="stack">
      <PageTitle title="Payment history" subtitle={id ? companyName(data, id) : "Fictional platform billing records"} />
      <Metrics items={[
        { label: "Payments received", value: gbp(scope.filter((payment) => payment.status === "paid").reduce((total, payment) => total + payment.amount, 0)) },
        { label: "Failed payments", value: scope.filter((payment) => payment.status === "failed").length },
      ]} />
      <Card title="Payment register">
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
          <DataTable rows={rows} rowKey={(payment) => payment.id} search placeholder="Search payments" empty="No payments match these filters" columns={[
            { key: "reference", label: "Reference", sortValue: (payment) => payment.reference },
            { key: "company", label: "Company", sortValue: (payment) => companyName(data, payment.companyId), render: (payment) => companyName(data, payment.companyId) },
            { key: "date", label: "Date", sortValue: (payment) => payment.date, render: (payment) => dateLabel(payment.date) },
            { key: "amount", label: "Amount", sortValue: (payment) => payment.amount, render: (payment) => gbp(payment.amount) },
            { key: "status", label: "Status", sortValue: (payment) => payment.status, render: (payment) => <Badge tone={payment.status === "paid" ? "positive" : "warning"}>{payment.status === "paid" ? "Paid" : "Failed"}</Badge> },
            { key: "detail", label: "Details", render: (payment) => <ActionLink href={ownerPath(payment.status === "failed" ? "payment-failure" : "payment", payment.id)} variant="ghost">Open payment</ActionLink> },
          ]} />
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

function Notifications({ data }: { data: DemoData }) {
  const { update } = useDemo();
  const router = useRouter();
  const [type, setType] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const all = orderedNotifications(data);
  const rows = all.filter((entry) => (type === "all" || entry.type === type) && (!unreadOnly || !entry.read));
  const unread = all.filter((entry) => !entry.read).length;

  function review(event: Notification) {
    update((draft) => {
      const entry = draft.notifications.find((item) => item.id === event.id);
      if (entry) entry.read = true;
    });
    router.push(eventTarget(event));
  }

  return (
    <div className="stack">
      <PageTitle title="Notification centre" subtitle="Platform alerts" />
      <Metrics items={[{ label: "Unread", value: unread }, { label: "Notifications", value: all.length }]} />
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
      {!rows.length && <EmptyState title={unreadOnly ? "No unread notifications" : "No notifications match these filters"} />}
      {rows.map((event) => (
        <Card key={event.id} title={notificationLabels[event.type]}>
          <div className="stack">
            <DetailList items={[
              { label: "Company", value: companyName(data, event.companyId) },
              ...(event.projectId ? [{ label: "Project", value: projectName(data, event.projectId) }] : []),
              { label: "Received", value: receivedAt(event.createdAt) },
              { label: "Status", value: <Badge tone={event.read ? "neutral" : "warning"}>{event.read ? "Read" : "Unread"}</Badge> },
            ]} />
            <Button className="w-full sm:w-fit" onClick={() => review(event)}>{notificationActions[event.type]}</Button>
          </div>
        </Card>
      ))}
      <div className="actions"><ActionLink href={ownerPath("dashboard")} variant="secondary">Back to overview</ActionLink></div>
    </div>
  );
}

function Cancellations({ data, id }: { data: DemoData; id?: string }) {
  const rows = data.subscriptions.filter((item) => (item.status === "cancelling" || item.status === "cancelled") && (!id || item.companyId === id));
  return (
    <div className="stack">
      <PageTitle title="Cancellation history" subtitle={id ? companyName(data, id) : "Scheduled and effective project cancellations"} />
      <Card title="Project cancellations"><SubscriptionTable data={data} rows={rows} /></Card>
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
      <PageTitle title="Project subscription cancellation" subtitle={`${companyName(data, subscription.companyId)} · ${projectName(data, subscription.projectId)}`} />
      {effective && <Notice title="Cancellation applied in demonstration" tone="positive">Project billing has ended. The company account and any other project subscriptions remain available.</Notice>}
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
      {retry && <Notice title="Simulated retry recorded" tone="positive">The successful retry is visible in payment history.</Notice>}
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
