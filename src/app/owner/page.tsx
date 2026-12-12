import Link from "next/link";
import { requireOwner } from "@/lib/saas/access";
import { endPlatformSubscription, markPlatformNoticeRead } from "./actions";
import { dateLabel, Feedback, moneyLabel, Panel, Records, Status, titleLabel, Warning } from "./_ui";

type Company = { id: string; name: string; registration_number: string; contact_name: string; contact_email: string; status: string };
type Application = { id: string; company_id: string; status: string; created_at: string };
type Subscription = {
  id: string; company_id: string; project_id: string; status: string; provider: string;
  current_period_end: string | null; cancel_at_period_end: boolean; amount_minor: number; currency: string;
};
type Notification = { id: string; title: string; body: string; type: string; read_at: string | null; created_at: string };
type ProjectSummary = { id: string; company_id: string; name: string };

const results = {
  invalid: { text: "Select a valid record.", error: true },
  "notice-failed": { text: "The notification could not be marked as read.", error: true },
  "subscription-failed": { text: "The development subscription could not be updated.", error: true },
  "subscription-saved": { text: "Development subscription updated." },
  "billing-disabled": { text: "Development billing is disabled for this database.", error: true },
};

function SubscriptionActions({ subscription }: { subscription: Subscription }) {
  if (process.env.NODE_ENV !== "development" || subscription.provider !== "demo"
    || !["active", "trialing", "past_due", "cancelling"].includes(subscription.status)) return "—";
  return (
    <details>
      <summary className="text-link cursor-pointer">Cancellation options</summary>
      <form className="stack py-2" action={endPlatformSubscription}>
        <input type="hidden" name="projectId" value={subscription.project_id} />
        <label className="field">End development subscription
          <select name="operation" required defaultValue="">
            <option value="" disabled>Choose when</option>
            {!subscription.cancel_at_period_end && <option value="schedule">At period end</option>}
            <option value="end">Immediately</option>
          </select>
        </label>
        <button className="button button-secondary">Confirm cancellation</button>
      </form>
    </details>
  );
}

export default async function OwnerPage({ searchParams }: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const { client } = await requireOwner();
  const { result } = await searchParams;
  const now = new Date().toISOString();
  const [companyResponse, applicationResponse, subscriptionResponse, notificationResponse, pendingCount, activeCount] = await Promise.all([
    client.from("companies").select("id,name,registration_number,contact_name,contact_email,status", { count: "exact" }).order("created_at", { ascending: false }).limit(50),
    client.from("company_applications").select("id,company_id,status,created_at").order("status").order("created_at", { ascending: false }).limit(50),
    client.from("subscriptions").select("id,company_id,project_id,status,provider,current_period_end,cancel_at_period_end,amount_minor,currency").order("created_at", { ascending: false }).limit(50),
    client.from("notifications").select("id,title,body,type,read_at,created_at").eq("scope", "platform").order("created_at", { ascending: false }).limit(50),
    client.from("company_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
    client.from("subscriptions").select("id", { count: "exact", head: true }).in("status", ["active", "trialing", "cancelling"])
      .lte("current_period_start", now).gt("current_period_end", now),
  ]);

  const companies: Company[] = companyResponse.data ?? [];
  const applications: Application[] = applicationResponse.data ?? [];
  const subscriptions: Subscription[] = subscriptionResponse.data ?? [];
  const notifications: Notification[] = notificationResponse.data ?? [];
  const projectIds = [...new Set(subscriptions.map((subscription) => subscription.project_id))];
  const directoryResponse = projectIds.length
    ? await client.rpc("platform_project_directory").in("id", projectIds)
    : { data: [], error: null };
  const directory: ProjectSummary[] = directoryResponse.data ?? [];
  const companiesById = new Map(companies.map((company) => [company.id, company]));
  const projectsById = new Map(directory.map((project) => [project.id, project]));
  const requestedCompanyIds = [...new Set([
    ...applications.map((application) => application.company_id),
    ...subscriptions.map((subscription) => subscription.company_id),
  ])].filter((id) => !companiesById.has(id));
  if (requestedCompanyIds.length) {
    const { data } = await client.from("companies").select("id,name,registration_number,contact_name,contact_email,status").in("id", requestedCompanyIds);
    for (const company of (data ?? []) as Company[]) companiesById.set(company.id, company);
  }

  return (
    <main className="site-container">
      <header className="page-heading">
        <div><p className="eyebrow">Private platform workspace</p><h1>Owner dashboard</h1></div>
        <nav className="actions" aria-label="Owner dashboard sections">
          <a href="#registrations">Registrations</a>
          <a href="#subscriptions">Subscriptions</a>
          <a href="#notifications">Notifications</a>
        </nav>
      </header>
      <Feedback value={result} messages={results} />
      <div className="metrics" aria-label="Platform summary">
        <div className="metric"><p>Companies</p><strong>{companyResponse.count ?? "—"}</strong></div>
        <div className="metric"><p>Pending registrations</p><strong>{pendingCount.count ?? "—"}</strong></div>
        <div className="metric"><p>Active subscriptions</p><strong>{activeCount.count ?? "—"}</strong></div>
      </div>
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
      <Panel title="Companies">
        {companyResponse.error ? <Warning /> : <Records
          caption="Recently registered companies"
          columns={["Company", "Company number", "Contact", "Work email", "Status"]}
          rows={companies.map((company) => ({ id: company.id, cells: [
            company.name, company.registration_number, company.contact_name, company.contact_email, <Status key="status" value={company.status} />,
          ] }))}
          empty="No companies registered"
        />}
      </Panel>
      <Panel title="Project subscriptions" id="subscriptions">
        {subscriptionResponse.error ? <Warning /> : <Records
          caption="Recent project subscriptions"
          columns={["Company", "Project", "Status", "Provider", "Amount", "Period ends", "Cancellation", "Action"]}
          rows={subscriptions.map((subscription) => ({ id: subscription.id, cells: [
            companiesById.get(subscription.company_id)?.name ?? "—",
            projectsById.get(subscription.project_id)?.name ?? "—",
            <Status key="status" value={subscription.status} />,
            titleLabel(subscription.provider),
            moneyLabel(subscription.amount_minor, subscription.currency),
            dateLabel(subscription.current_period_end),
            subscription.cancel_at_period_end ? "At period end" : "—",
            <SubscriptionActions key="action" subscription={subscription} />,
          ] }))}
          empty="No project subscriptions"
        />}
        {directoryResponse.error && !subscriptionResponse.error && subscriptions.length > 0 && <Warning message="Project names could not be loaded." />}
      </Panel>
      <Panel title="Notifications" id="notifications">
        {notificationResponse.error ? <Warning /> : <Records
          caption="Recent platform notifications"
          columns={["Notification", "Details", "Received", "Status", "Action"]}
          rows={notifications.map((notice) => ({ id: notice.id, cells: [
            notice.title || titleLabel(notice.type),
            notice.body,
            dateLabel(notice.created_at),
            <Status key="status" value={notice.read_at ? "read" : "unread"} />,
            notice.read_at ? "—" : (
              <form key="read" action={markPlatformNoticeRead}>
                <input type="hidden" name="notificationId" value={notice.id} />
                <button className="button button-ghost">Mark as read</button>
              </form>
            ),
          ] }))}
          empty="No platform notifications"
        />}
      </Panel>
    </main>
  );
}
