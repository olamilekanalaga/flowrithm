import Link from "next/link";
import { Badge, Card } from "@/components/ui";
import { Records } from "@/app/owner/_ui";
import type { requireProject } from "@/lib/saas/access";
import { acknowledgeDailyAlert } from "./actions";
import { dailyReferencePath } from "./report-view";

type Alert = { id: string; title: string; label: string; href: string; acknowledged_at: string | null };
type ProjectClient = Awaited<ReturnType<typeof requireProject>>["client"];

export async function DailyEventAlerts({ client, companyId, projectId }: {
  client: ProjectClient; companyId: string; projectId: string;
}) {
  const response = await client.rpc("sync_my_daily_intelligence_alerts", { p_company_id: companyId, p_project_id: projectId });
  const alerts = Array.isArray(response.data) ? response.data as Alert[] : [];
  if (!alerts.length) return null;
  return <Card title="Daily Intelligence alerts">
    <Records caption="Actionable findings" columns={["Finding", "Supporting record", "Status"]}
      rows={alerts.map(alert => {
        const link = dailyReferencePath(alert.href);
        return { id: alert.id, cells: [
          alert.title,
          link ? <Link key="evidence" href={link}>{alert.label}</Link> : alert.label,
          alert.acknowledged_at ? <Badge key="read">Acknowledged</Badge> : <form key="read" action={acknowledgeDailyAlert.bind(null, projectId, alert.id)}>
            <button type="submit" className="button button-secondary">Acknowledge</button>
          </form>,
        ] };
      })} />
  </Card>;
}
