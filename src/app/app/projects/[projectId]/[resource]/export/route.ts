import { sessionUser } from "@/lib/saas/access";
import { operationalCsv, operationalResource, readOperationalRecords } from "@/features/saas-operations-data";

export async function GET(_request: Request, context: {
  params: Promise<{ projectId: string; resource: string }>;
}) {
  const { projectId, resource: requestedResource } = await context.params;
  const resource = operationalResource(requestedResource);
  if (!resource) return new Response("Not found", { status: 404 });
  const session = await sessionUser();
  if (!session) return new Response("Sign in required", { status: 401 });
  try {
    const rows = await readOperationalRecords(session.client, projectId, resource);
    if (!rows) return new Response("Not found", { status: 404 });
    return new Response(operationalCsv(rows, resource), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="flowgrithm-' + resource + '.csv"',
        "Content-Type": "text/csv; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Project records are temporarily unavailable.", { status: 503 });
  }
}
