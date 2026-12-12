import Link from "next/link";
import { Card, EmptyState, Notice, PageTitle } from "@/components/ui";
import type { AllocationWorkspace } from "@/features/saas-bulk-allocation/model";
import { DailyEventAlerts } from "@/features/saas/daily-intelligence/event-alerts";
import { ProjectNotificationClock } from "@/features/saas/project-realtime";
import { requireProject } from "@/lib/saas/access";
import { canOpenProjectResource } from "@/lib/saas/project-nav";
import { getProjectReminderCounts } from "@/lib/saas/project-signals";

export const metadata = { title: "Project notifications" };

const eventTypes = {
  delivery_scheduled: { label: "Delivery scheduled", source: "op_loads", destinations: ["site-management", "orders"] },
  routing_missing: { label: "Delivery scheduled without instructions", source: "op_loads", destinations: ["site-management"] },
  delivery_published: { label: "Delivery instructions published", source: "op_loads", destinations: ["gate", "site-management", "orders"] },
  routing_changed: { label: "Approved delivery instructions changed", source: "op_loads", destinations: ["gate", "site-management", "orders"] },
  unexpected_in: { label: "Unexpected inbound visit", source: "op_visits", destinations: ["gate", "site-management"] },
  unexpected_out: { label: "Unexpected outbound visit", source: "op_visits", destinations: ["gate", "site-management"] },
  unexpected_routing_published: { label: "Unexpected visit instructions published", source: "op_visits", destinations: ["gate", "site-management"] },
  receipt_approved: { label: "Goods receipt approved", source: "op_receipts", destinations: ["receipts", "orders", "finance"] },
  equipment_movement: { label: "Equipment movement recorded", source: "op_equipment_assets", destinations: ["equipment"] },
  equipment_collection_scheduled: { label: "Equipment collection scheduled", source: "op_equipment_assets", destinations: ["equipment"] },
  equipment_collected: { label: "Equipment collected", source: "op_equipment_assets", destinations: ["equipment"] },
  hire_registered: { label: "Hired equipment registered", source: "op_equipment_assets", destinations: ["equipment"] },
  off_hire_requested: { label: "Equipment off-hire requested", source: "op_equipment_assets", destinations: ["equipment"] },
  off_hire_effective: { label: "Equipment off-hire confirmed", source: "op_equipment_assets", destinations: ["equipment"] },
} as const;

const reminderTypes = {
  routing_due: { label: "Routing due today or earlier", destinations: ["site-management"] },
  routing_tomorrow: { label: "Routing due tomorrow", destinations: ["site-management"] },
  expected_tomorrow: { label: "Expected tomorrow", destinations: ["gate", "site-management", "orders"] },
  overdue_delivery: { label: "Overdue deliveries", destinations: ["gate", "site-management", "orders"] },
  unexpected_routing: { label: "Unexpected visits awaiting instructions", destinations: ["site-management", "gate"] },
  unlinked_material_visits: { label: "Unlinked material visits", destinations: ["gate", "site-management"] },
  awaiting_receipt: { label: "Arrivals awaiting receipt approval", destinations: ["receipts", "site-management"] },
  awaiting_effective_off_hire: { label: "Off-hire requests awaiting confirmation", destinations: ["equipment"] },
  overdue_collection: { label: "Overdue equipment collections", destinations: ["equipment"] },
  collection_today: { label: "Equipment collections due today", destinations: ["equipment"] },
  collection_tomorrow: { label: "Equipment collections expected tomorrow", destinations: ["equipment"] },
  awaiting_collection: { label: "Equipment awaiting collection", destinations: ["equipment"] },
  awaiting_invoice: { label: "Accepted receipts awaiting invoice", destinations: ["invoices", "finance"] },
  invoice_exception: { label: "Invoice lines with discrepancies", destinations: ["reconciliation", "finance"] },
  invoice_payment_due: { label: "Invoice lines with outstanding balance", destinations: ["finance", "invoices"] },
} as const;

const destinations: Record<string, string> = {
  "site-management": "Site Management",
  orders: "Orders",
  gate: "Vehicles",
  receipts: "Receipts",
  finance: "Finance",
  invoices: "Invoices",
  reconciliation: "Reconciliation",
  equipment: "Equipment",
};

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

type EventType = keyof typeof eventTypes;
type EventRow = { id: string; entity_id: string; kind: EventType; created_at: string };
type OverdueRow = { id: string; reference: string; scheduled_date: string; scheduled_for: string | null };

function ViewLink({ base, role, options }: { base: string; role: string; options: readonly string[] }) {
  const destination = options.find(option => canOpenProjectResource(role, option));
  return destination ? <Link href={base + "/" + destination}>{destinations[destination]}</Link> : "—";
}

export default async function ProjectNotificationsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { project, client, role, user } = await requireProject(projectId);
  const base = "/app/projects/" + projectId;
  const [recent, overdue, counts, allocation, walletNotices] = await Promise.all([
    client.from("project_operational_notices").select("id, entity_id, kind, created_at")
      .eq("project_id", projectId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50),
    client.rpc("project_overdue_deliveries", { target_project_id: projectId }),
    getProjectReminderCounts(client, projectId),
    canOpenProjectResource(role, "site-management") ? client.rpc("bulk_routing_workspace", { p_project_id: projectId }) : null,
    client.from("notifications").select("id,type,title,created_at")
      .eq("recipient_user_id", user.id).eq("company_id", project.company_id).eq("project_id", projectId).eq("scope", "personal")
      .in("type", role === "company_admin" ? ["ai_wallet_access_requested", "ai_wallet_access_restored"] : ["ai_wallet_access_restored"])
      .order("created_at", { ascending: false }).limit(20),
  ]);
  const events = (recent.data ?? []).filter(row => Object.hasOwn(eventTypes, row.kind)) as EventRow[];
  const overdueRows = (overdue.data ?? []) as OverdueRow[];
  const reminders = (counts ?? []).flatMap(({ kind, total }) => Object.hasOwn(reminderTypes, kind)
    ? [{ kind, total, ...reminderTypes[kind as keyof typeof reminderTypes] }]
    : []);
  const allocationCounts = (allocation?.data as AllocationWorkspace | null)?.reminders;
  const allocationReminders = allocationCounts ? [
    ["Schedules with no allocation or routing", allocationCounts.missing],
    ["Partially allocated schedules", allocationCounts.partial],
    ["Tomorrow's schedules with an unallocated balance", allocationCounts.tomorrow_missing],
    ["Actual amounts above approved allocations", allocationCounts.excess],
    ["Published bulk routing revisions", allocationCounts.revised],
    ["Actual movements without confirmed allocation", allocationCounts.unallocated_actuals],
  ].filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0) : [];
  const groupedIds = Map.groupBy(events, event => eventTypes[event.kind].source);
  const linkedRecords = await Promise.all([...groupedIds].map(async ([source, records]) => {
    const ids = [...new Set(records.map(record => record.entity_id))];
    const { data } = await client.from(source).select("id, reference").eq("project_id", projectId).in("id", ids);
    return data ?? [];
  }));
  const references = new Map(linkedRecords.flat().map(record => [String(record.id), String(record.reference)]));

  return <div className="stack">
    <ProjectNotificationClock />
    <PageTitle title="Notifications" subtitle={project.name} action={<Link className="button button-secondary" href={base + "/daily-intelligence"}>Daily Intelligence</Link>} />
    <DailyEventAlerts client={client} companyId={project.company_id} projectId={project.id} />
    {!!walletNotices.data?.length && <Card title="AI access notifications">
      <div className="table-scroll" role="region" aria-label="AI access notifications" tabIndex={0}>
        <table aria-label="AI access notifications">
          <thead><tr><th scope="col">Notification</th><th scope="col">Recorded</th><th scope="col">Open</th></tr></thead>
          <tbody>{walletNotices.data.map(notice => <tr key={notice.id}>
            <th scope="row">{notice.title}</th>
            <td><time dateTime={notice.created_at}>{dateTime.format(new Date(notice.created_at))}</time></td>
            <td>{notice.type === "ai_wallet_access_requested"
              ? <Link href={`/app/billing/ai?company=${project.company_id}`}>AI Wallet and Billing</Link>
              : <Link href={base + "/ask"}>Ask Flowgrithm</Link>}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </Card>}
    <Card title="Reminders">
      {counts === null ? <Notice title="Reminders are unavailable" tone="negative" />
        : !reminders.length ? <EmptyState title="No reminders" />
          : <div className="table-scroll" role="region" aria-label="Current project reminders" tabIndex={0}>
            <table aria-label="Current project reminders">
              <thead><tr><th scope="col">Reminder</th><th scope="col">Count</th><th scope="col">Open</th></tr></thead>
              <tbody>{reminders.map(reminder => <tr key={reminder.kind}>
                <th scope="row">{reminder.label}</th>
                <td>{reminder.total}</td>
                <td><ViewLink base={base} role={role} options={reminder.destinations} /></td>
              </tr>)}</tbody>
            </table>
          </div>}
    </Card>
    {!!allocationReminders.length && <Card title="Bulk routing reminders">
      <div className="table-scroll" role="region" aria-label="Bulk routing reminders" tabIndex={0}>
        <table aria-label="Bulk routing reminders">
          <thead><tr><th scope="col">Reminder</th><th scope="col">Count</th><th scope="col">Open</th></tr></thead>
          <tbody>{allocationReminders.map(([label, count]) => <tr key={label}>
            <th scope="row">{label}</th><td>{count}</td><td><Link href={base + "/allocation"}>Bulk routing</Link></td>
          </tr>)}</tbody>
        </table>
      </div>
    </Card>}
    {(overdue.error || overdueRows.length > 0) && <Card title="Overdue delivery records">
      {overdue.error ? <Notice title="Overdue deliveries are unavailable" tone="negative" />
        : <div className="table-scroll" role="region" aria-label="Overdue deliveries" tabIndex={0}>
            <table aria-label="Overdue deliveries">
              <thead><tr><th scope="col">Delivery</th><th scope="col">Scheduled</th><th scope="col">Open</th></tr></thead>
              <tbody>{overdueRows.map(row => <tr key={row.id}>
                <th scope="row">{row.reference}</th>
                <td>{row.scheduled_for
                  ? <time dateTime={row.scheduled_for}>{dateTime.format(new Date(row.scheduled_for))} UTC</time>
                  : <time dateTime={row.scheduled_date}>{dateOnly.format(new Date(row.scheduled_date))}</time>}</td>
                <td><ViewLink base={base} role={role} options={["gate", "site-management", "orders"]} /></td>
              </tr>)}</tbody>
            </table>
          </div>}
    </Card>}
    <Card title="Recent activity">
      {recent.error ? <Notice title="Project activity is unavailable" tone="negative" />
        : !events.length ? <EmptyState title="No project activity yet" />
          : <div className="table-scroll" role="region" aria-label="Project activity" tabIndex={0}>
            <table aria-label="Project activity">
              <thead><tr><th scope="col">Notification</th><th scope="col">Reference</th><th scope="col">Recorded</th><th scope="col">Open</th></tr></thead>
              <tbody>{events.map(event => <tr key={event.id}>
                <th scope="row">{eventTypes[event.kind].label}</th>
                <td>{references.get(event.entity_id) ?? "—"}</td>
                <td><time dateTime={event.created_at}>{dateTime.format(new Date(event.created_at))} UTC</time></td>
                <td><ViewLink base={base} role={role} options={eventTypes[event.kind].destinations} /></td>
              </tr>)}</tbody>
            </table>
          </div>}
    </Card>
  </div>;
}
