import { uuid } from "@/app/owner/_inputs";
import { dateLabel, Feedback, LinkButton, moneyLabel, Panel, Records, Status, Warning } from "@/app/owner/_ui";
import { Metrics } from "@/components/ui";
import { authPath } from "@/lib/saas/forms";
import { isRegistrationReview } from "@/lib/saas/guided-review";
import { stripeTestBillingConfigured } from "@/lib/saas/stripe-test";
import { GuidedBilling } from "./_guided-billing";
import { requestBillingReview } from "./actions";
import { TestCheckout } from "./checkout";
import { companyBillingScope } from "./scope";

type Project = { id: string; name: string; status: string };
type Subscription = {
  project_id: string;
  status: string;
  provider: string;
  amount_minor: number;
  currency: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};
type Bill = { currency: string; total_minor: number | string; project_count: number | string };
type Review = {
  id: string;
  project_id: string;
  request_type: "renewal" | "cancellation";
  status: "pending" | "reviewed";
  requested_at: string;
  reviewed_at: string | null;
};
type HistoryRecord = {
  id: string;
  project_id: string | null;
  reference: string | null;
  amount_minor: number;
  currency: string;
  status: string;
  occurred_at: string;
};
type BillingQuery = { company?: string | string[]; result?: string | string[]; request?: string | string[] };

const messages = {
  invalid: { text: "Choose a project and a billing request.", error: true },
  unavailable: { text: "This request is unavailable. Check the subscription and pending requests below.", error: true },
  failed: { text: "The billing request could not be saved. Try again.", error: true },
};

function requestLabel(type: Review["request_type"]) {
  return type === "renewal" ? "Renewal" : "Cancellation";
}

function History({ title, records, projects, payment, error }: {
  title: string; records: HistoryRecord[]; projects: Map<string, string>; payment?: boolean; error: boolean;
}) {
  return <Panel title={title}>
    {error ? <Warning /> : <Records caption={title}
      columns={[payment ? "Payment date" : "Invoice date", "Reference", "Project", "Amount", "Status"]}
      rows={records.map((record) => ({ id: record.id, cells: [
        dateLabel(record.occurred_at), record.reference ?? "—", record.project_id ? projects.get(record.project_id) ?? "—" : "Company-wide",
        moneyLabel(record.amount_minor, record.currency),
        <Status key="status" value={payment && record.status === "succeeded" ? "paid" : record.status} />,
      ] }))}
      empty={payment ? "No subscription payments have been recorded." : "No subscription invoices have been recorded."}
    />}
  </Panel>;
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<BillingQuery> }) {
  if (isRegistrationReview()) return <GuidedBilling />;

  const query = await searchParams;
  const { client, company, companies } = await companyBillingScope(query.company);
  const testBilling = stripeTestBillingConfigured();

  const historyFields = "id,project_id,reference,amount_minor,currency,status,occurred_at";
  const [projectResponse, subscriptionResponse, billResponse, reviewResponse, pendingResponse, paymentResponse, invoiceResponse, aiResponse] = await Promise.all([
    client.from("projects").select("id,name,status").eq("company_id", company.id).order("name"),
    client.from("subscriptions").select("project_id,status,provider,amount_minor,currency,current_period_end,cancel_at_period_end").eq("company_id", company.id),
    client.rpc("company_monthly_bill", { p_company_id: company.id }),
    client.from("billing_review_requests").select("id,project_id,request_type,status,requested_at,reviewed_at")
      .eq("company_id", company.id).order("requested_at", { ascending: false }).limit(100),
    client.from("billing_review_requests").select("id,project_id,request_type").eq("company_id", company.id).eq("status", "pending"),
    client.from("subscription_billing_records").select(historyFields).eq("company_id", company.id)
      .eq("record_type", "payment").order("occurred_at", { ascending: false }).limit(100),
    client.from("subscription_billing_records").select(historyFields).eq("company_id", company.id)
      .eq("record_type", "invoice").order("occurred_at", { ascending: false }).limit(100),
    client.rpc("company_ai_usage", { p_company_id: company.id }),
  ]);

  const aiUsage = aiResponse.data as { messages: number; active_users: number; completed_actions: number } | null;
  const projects: Project[] = projectResponse.data ?? [];
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]));
  const subscriptions: Subscription[] = subscriptionResponse.data ?? [];
  const subscriptionsByProject = new Map(subscriptions.map((subscription) => [subscription.project_id, subscription]));
  const bills: Bill[] = Array.isArray(billResponse.data) ? billResponse.data : [];
  const reviews = (reviewResponse.data ?? []) as Review[];
  const pending = (pendingResponse.data ?? []) as Pick<Review, "id" | "project_id" | "request_type">[];
  const pendingByProject = new Map(pending.map((request) => [request.project_id, request]));
  const confirmed = query.result === "requested" && typeof query.request === "string" && uuid(query.request)
    ? reviews.find((request) => request.id === query.request)
    : undefined;
  const submitRequest = requestBillingReview.bind(null, company.id);
  // Snapshot once for all period comparisons on this request.
  const now = new Date();

  return <main className="site-container stack">
    <header className="page-heading">
      <div><h1>Billing</h1><p className="page-subtitle">{company.name}</p></div>
      <nav className="actions" aria-label="Company billing sections">
        <LinkButton href={authPath("/app/billing/ai", { company: company.id })}>AI Wallet and Billing</LinkButton>
        <LinkButton href={authPath("/app/billing/integrations", { company: company.id })}>External integrations</LinkButton>
        <LinkButton href="/app/projects">Projects</LinkButton>
      </nav>
    </header>
    {companies.length > 1 && <form className="toolbar" action="/app/billing" method="get">
      <label className="field">Company
        <select name="company" defaultValue={company.id}>
          {companies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button className="button button-secondary">View company billing</button>
    </form>}
    <Panel title="Monthly company bill">
      {billResponse.error ? <Warning /> : <Records caption="Monthly company bill"
        columns={["Currency", "Billable projects", "Monthly total"]}
        rows={bills.map((bill) => ({ id: bill.currency, cells: [bill.currency.toUpperCase(), bill.project_count, moneyLabel(Number(bill.total_minor), bill.currency)] }))}
        empty="No active project charges are recorded."
      />}
    </Panel>
    <Panel title="Project subscriptions">
      <p className="subtle">Renewal and cancellation requests go to the platform team for review.</p>
      {projectResponse.error || subscriptionResponse.error || pendingResponse.error ? <Warning /> : <Records
        caption="Project subscriptions"
        columns={["Project", "Subscription status", "Monthly rate", "Period ends", "Cancellation", "Billing review"]}
        rows={projects.map((project) => {
          const subscription = subscriptionsByProject.get(project.id);
          const request = pendingByProject.get(project.id);
          const ended = subscription?.current_period_end ? new Date(subscription.current_period_end) <= now : false;
          const scheduledCancellation = subscription?.cancel_at_period_end || subscription?.status === "cancelling";
          const status = subscription && ended && ["active", "trialing", "cancelling"].includes(subscription.status)
            ? "expired" : subscription?.status;
          const eligible = project.status === "active" && subscription && status !== "incomplete";
          const cancel = eligible && !ended && !scheduledCancellation && status !== "cancelled" && status !== "expired";
          const canSubscribe = testBilling && project.status === "active" && (!status || status === "incomplete" || status === "cancelled" || status === "expired");
          return { id: project.id, cells: [
            project.name,
            status ? <Status key="status" value={status} /> : "No subscription",
            subscription ? subscription.provider === "demo" ? "Development subscription" : moneyLabel(subscription.amount_minor, subscription.currency) : "—",
            dateLabel(subscription?.current_period_end),
            scheduledCancellation && !ended ? "Scheduled at period end" : "—",
            request ? <span key="pending" className="badge badge-warning">{requestLabel(request.request_type)} pending review</span>
              : canSubscribe ? <TestCheckout key={project.id} kind="core" companyId={company.id} projectId={project.id}
                enabled={testBilling}>Subscribe in test mode</TestCheckout>
              : eligible ? <form key="actions" action={submitRequest} className="actions">
                <input type="hidden" name="projectId" value={project.id} />
                <button className="button button-secondary" name="requestType" value="renewal" aria-label={`Request renewal for ${project.name}`}>Request renewal</button>
                {cancel && <button className="button button-secondary" name="requestType" value="cancellation" aria-label={`Request cancellation for ${project.name}`}>Request cancellation</button>}
              </form> : "—",
          ] };
        })}
        empty="Create a project to see its subscription status here."
      />}
    </Panel>
    <Panel title="Ask Flowgrithm">
      {aiUsage ? <Metrics label="Company AI usage this cycle" items={[
        { label: "Messages", value: aiUsage.messages },
        { label: "Active users", value: aiUsage.active_users },
        { label: "Completed actions", value: aiUsage.completed_actions },
      ]} /> : <p className="subtle">AI usage records are unavailable.</p>}
      <p className="subtle">Optional, company-paid access for selected projects.</p>
      <LinkButton href="/pricing">Compare plans</LinkButton>
    </Panel>
    <Panel title="Billing requests" id="billing-requests">
      <Feedback value={query.result} messages={messages} />
      {confirmed && <p className="notice notice-positive" role="status">
        {requestLabel(confirmed.request_type)} request {confirmed.status === "pending" ? "submitted. Pending platform review." : "reviewed."}
      </p>}
      {reviewResponse.error ? <Warning /> : <Records caption="Billing requests"
        columns={["Project", "Request", "Submitted", "Status", "Reviewed"]}
        rows={reviews.map((request) => ({ id: request.id, cells: [
          projectNames.get(request.project_id) ?? "—", requestLabel(request.request_type), dateLabel(request.requested_at),
          request.status === "pending" ? <span key="status" className="badge badge-warning">Pending review</span> : <Status key="status" value={request.status} />,
          dateLabel(request.reviewed_at),
        ] }))}
        empty="No renewal or cancellation requests have been submitted."
      />}
    </Panel>
    <History title="Payment history" projects={projectNames} records={paymentResponse.data ?? []} payment error={Boolean(paymentResponse.error)} />
    <History title="Subscription invoices" projects={projectNames} records={invoiceResponse.data ?? []} error={Boolean(invoiceResponse.error)} />
  </main>;
}
