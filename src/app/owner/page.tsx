import { OwnerAiNavigation } from "@/features/saas/owner-ai-navigation";
import Link from "next/link";
import { MetricCards } from "@/components/ui";
import { RecordsBarChart } from "@/components/records-charts";
import { requireOwner } from "@/lib/saas/access";
import { markPlatformNoticeRead, reviewBillingRequest } from "./actions";
import { dateLabel, Feedback, moneyLabel, Panel, Records, Status, titleLabel, Warning } from "./_ui";

type Company = { id: string; name: string; registration_number: string; contact_name: string; contact_email: string; status: string };
type Application = { id: string; company_id: string; status: string; created_at: string };
type Subscription = {
  id: string; company_id: string; project_id: string; status: string; provider: string;
  current_period_end: string | null; cancel_at_period_end: boolean; amount_minor: number; currency: string;
};
type Notification = { id: string; title: string; body: string; type: string; read_at: string | null; created_at: string };
type ProjectSummary = { id: string; company_id: string; name: string };
type BillingRequest = {
  id: string; company_id: string; project_id: string; request_type: string; status: string;
  requested_at: string; reviewed_at: string | null;
};
type OwnerClient = Awaited<ReturnType<typeof requireOwner>>["client"];

const demoNotificationTypes = "(demo_subscription_activated,demo_subscription_renewed,demo_subscription_cancellation_scheduled,demo_subscription_ended)";

const results = {
  invalid: { text: "Select a valid record.", error: true },
  "notice-failed": { text: "The notification could not be marked as read.", error: true },
  "billing-review-failed": { text: "The billing request could not be marked as reviewed.", error: true },
  "billing-reviewed": { text: "Billing request marked as reviewed." },
};

async function subscriptionValue(client: OwnerClient, now: string) {
  const totals = new Map<string, number>();
  const pageSize = 500;
  let cursor: string | undefined;
  for (;;) {
    const query = client.from("subscriptions").select("id,amount_minor,currency")
      .neq("provider", "demo").in("status", ["active", "cancelling"])
      .lte("current_period_start", now).gt("current_period_end", now)
      .order("id").limit(pageSize);
    const { data, error } = await (cursor ? query.gt("id", cursor) : query);
    if (error || !data) return null;
    for (const row of data) {
      const currency = row.currency.toUpperCase();
      const total = (totals.get(currency) ?? 0) + row.amount_minor;
      if (!Number.isSafeInteger(total)) return null;
      totals.set(currency, total);
    }
    if (data.length < pageSize) return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
    cursor = data[data.length - 1].id;
  }
}

export default async function OwnerPage({ searchParams }: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const { result } = await searchParams;
  const now = new Date().toISOString();
  const [companyResponse, applicationResponse, subscriptionResponse, notificationResponse, pendingCount, activeCount, unreadCount, leadCount, values, billingResponse] = await Promise.all([
    client.from("companies").select("id,name,registration_number,contact_name,contact_email,status", { count: "exact" }).order("created_at", { ascending: false }).limit(50),
    client.from("company_applications").select("id,company_id,status,created_at").order("status").order("created_at", { ascending: false }).limit(50),
    client.from("subscriptions").select("id,company_id,project_id,status,provider,current_period_end,cancel_at_period_end,amount_minor,currency")
      .neq("provider", "demo").order("created_at", { ascending: false }).limit(50),
    client.from("notifications").select("id,title,body,type,read_at,created_at").eq("scope", "platform").not("type", "in", demoNotificationTypes)
      .order("created_at", { ascending: false }).limit(50),
    client.from("company_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
    client.from("subscriptions").select("id", { count: "exact", head: true }).neq("provider", "demo").in("status", ["active", "trialing", "cancelling"])
      .lte("current_period_start", now).gt("current_period_end", now),
    client.from("notifications").select("id", { count: "exact", head: true }).eq("scope", "platform")
      .not("type", "in", demoNotificationTypes).is("read_at", null),
    client.from("website_leads").select("id", { count: "exact", head: true }).eq("stage", "new"),
    subscriptionValue(client, now),
    client.from("billing_review_requests").select("id,company_id,project_id,request_type,status,requested_at,reviewed_at")
      .order("status").order("requested_at", { ascending: false }).limit(50),
  ]);

  const companies: Company[] = companyResponse.data ?? [];
  const applications: Application[] = applicationResponse.data ?? [];
  const subscriptions: Subscription[] = subscriptionResponse.data ?? [];
  const notifications: Notification[] = notificationResponse.data ?? [];
  const billingRequests: BillingRequest[] = billingResponse.data ?? [];
  const projectIds = [...new Set([...subscriptions, ...billingRequests].map((row) => row.project_id))];
  const directoryResponse = projectIds.length
    ? await client.rpc("platform_project_directory").in("id", projectIds)
    : { data: [], error: null };
  const directory: ProjectSummary[] = directoryResponse.data ?? [];
  const companiesById = new Map(companies.map((company) => [company.id, company]));
  const projectsById = new Map(directory.map((project) => [project.id, project]));
  const requestedCompanyIds = [...new Set([
    ...applications.map((application) => application.company_id),
    ...subscriptions.map((subscription) => subscription.company_id),
    ...billingRequests.map((request) => request.company_id),
  ])].filter((id) => !companiesById.has(id));
  if (requestedCompanyIds.length) {
    const { data } = await client.from("companies").select("id,name,registration_number,contact_name,contact_email,status").in("id", requestedCompanyIds);
    for (const company of (data ?? []) as Company[]) companiesById.set(company.id, company);
  }

  const queues = [
    { label: "Pending registrations", count: pendingCount.count },
    { label: "New leads", count: leadCount.count },
    { label: "Unread notifications", count: unreadCount.count },
  ].flatMap(item => typeof item.count === "number" ? [{ label: item.label, value: item.count }] : []);
  return (
    <main className="site-container">
      <header className="page-heading">
        <div><p className="eyebrow">Private platform workspace</p><h1>Overview</h1></div>
        <nav className="actions" aria-label="Platform management">
          <Link href="/owner/daily-intelligence">Daily Intelligence</Link>
          <Link href="/owner/leads">Leads</Link>
          <Link href="/owner/pricing">Settings</Link>
          <a href="#companies">Companies</a>
          <a href="#registrations">Registrations</a>
          <a href="#subscriptions">Subscriptions</a>
          <a href="#revenue">Revenue</a>
          <a href="#billing">Billing review</a>
          <a href="#notifications">Notifications</a>
        </nav>
      </header>
      <OwnerAiNavigation />
      <Feedback value={result} messages={results} />
      <MetricCards label="Platform summary" items={[
        { label: "Companies", value: companyResponse.count },
        { label: "Pending registrations", value: pendingCount.count },
        { label: "Active subscriptions", value: activeCount.count },
        { label: "New website leads", value: leadCount.count },
        { label: "Unread notifications", value: unreadCount.count },
      ]} />
      {queues.length > 0 && <RecordsBarChart title="Platform queues" data={queues} />}
      <Panel title="Company registrations" id="registrations">
        {applicationResponse.error ? <Warning /> : <Records
          caption="Company registration applications"
          columns={["Company", "Company number", "Submitted", "Status", "Review"]}
          rows={applications.map((application) => {
            const company = companiesById.get(application.company_id);
            return { id: application.id, cells: [
              company?.name ?? "—", company?.registration_number ?? "—", dateLabel(application.created_at),
              <Status key="status" value={application.status} />,
              <Link key="review" href={`/owner/registrations/${application.id}`}>{application.status === "pending" ? "Review registration" : "View decision"}</Link>,
            ] };
          })}
          empty="No company registration applications"
        />}
      </Panel>
      <Panel title="Companies" id="companies">
        {companyResponse.error ? <Warning /> : <Records
          caption="Recently registered companies"
          columns={["Company", "Company number", "Contact", "Work email", "Status"]}
          rows={companies.map((company) => ({ id: company.id, cells: [
            company.name, company.registration_number, company.contact_name, company.contact_email, <Status key="status" value={company.status} />,
          ] }))}
          empty="No companies registered"
        />}
      </Panel>
      <Panel title="Subscription revenue" id="revenue">
        {values === null ? <Warning message="Current subscription value could not be calculated." /> : (
          <Records caption="Recorded value of active and ending subscriptions by currency"
            columns={["Currency", "Current subscription value"]}
            rows={values.map(([currency, amount]) => ({ id: currency, cells: [currency, moneyLabel(amount, currency)] }))}
            empty="No active billable subscription value"
          />
        )}
      </Panel>
      <Panel title="Project subscriptions" id="subscriptions">
        {subscriptionResponse.error ? <Warning /> : <Records
          caption="Recent project subscriptions"
          columns={["Company", "Project", "Status", "Provider", "Amount", "Period ends", "Cancellation"]}
          rows={subscriptions.map((subscription) => ({ id: subscription.id, cells: [
            companiesById.get(subscription.company_id)?.name ?? "—",
            projectsById.get(subscription.project_id)?.name ?? "—",
            <Status key="status" value={subscription.status} />,
            titleLabel(subscription.provider),
            moneyLabel(subscription.amount_minor, subscription.currency),
            dateLabel(subscription.current_period_end),
            subscription.cancel_at_period_end ? "At period end" : "—",
          ] }))}
          empty="No project subscriptions"
        />}
        {directoryResponse.error && !subscriptionResponse.error && subscriptions.length > 0 && <Warning message="Project names could not be loaded." />}
      </Panel>
      <Panel title="Billing review requests" id="billing">
        {billingResponse.error ? <Warning message="Billing requests could not be loaded." /> : <Records
          caption="Company billing review requests"
          columns={["Company", "Project", "Request", "Status", "Requested", "Reviewed", "Action"]}
          rows={billingRequests.map((request) => ({ id: request.id, cells: [
            companiesById.get(request.company_id)?.name ?? "—",
            projectsById.get(request.project_id)?.name ?? "—",
            titleLabel(request.request_type),
            <Status key="status" value={request.status} />,
            dateLabel(request.requested_at),
            dateLabel(request.reviewed_at),
            request.status === "pending" ? (
              <form key="review" action={reviewBillingRequest}>
                <input type="hidden" name="requestId" value={request.id} />
                <button className="button button-ghost">Mark as reviewed</button>
              </form>
            ) : "—",
          ] }))}
          empty="No billing review requests"
        />}
      </Panel>
      <Panel title="Notifications" id="notifications">
        {notificationResponse.error ? <Warning /> : <Records
          caption="Recent platform notifications"
          columns={["Notification", "Details", "Received", "Status", "Action"]}
          rows={notifications.map((notice) => {
            const kind = notice.type === "website_demo_requested" ? "demo" : notice.type === "website_contact_submitted" ? "contact" : null;
            const title = notice.title || titleLabel(notice.type);
            return { id: notice.id, cells: [
              kind ? <Link key="lead" href={`/owner/leads?kind=${kind}`}>{title}</Link> : title,
              notice.body,
              dateLabel(notice.created_at),
              <Status key="status" value={notice.read_at ? "read" : "unread"} />,
              notice.read_at ? "—" : (
                <form key="read" action={markPlatformNoticeRead}>
                  <input type="hidden" name="notificationId" value={notice.id} />
                  <button className="button button-ghost">Mark as read</button>
                </form>
              ),
            ] };
          })}
          empty="No platform notifications"
        />}
      </Panel>
    </main>
  );
}
