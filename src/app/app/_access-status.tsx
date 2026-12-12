import type { ReactNode } from "react";
import { Records } from "@/app/owner/_ui";
import { Card, Notice, PageTitle } from "@/components/ui";

export function AccessStatus({ applications, loadError = false, actions }: {
  applications: { id: string; cells: ReactNode[] }[];
  loadError?: boolean;
  actions: ReactNode;
}) {
  return <main className="access-content">
    <PageTitle title="Access status" />
    {loadError && <Notice title="Workspace status could not be loaded." tone="negative" />}
    {applications.length > 0 ? <Card title="Applications">
      <Records caption="Applications" columns={["Application", "Requested role", "Status", "Review note"]} rows={applications} />
    </Card> : <Card title="No assigned workspace">Open your project invitation or register your company.</Card>}
    <div className="actions">{actions}</div>
  </main>;
}
