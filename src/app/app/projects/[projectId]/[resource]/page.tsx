import { notFound } from "next/navigation";
import { SaasProcurement, SaasSiteManagement } from "@/features/saas-procurement";
import { SaasOperations } from "@/features/saas-operations";
import { requireProject } from "@/lib/saas/access";
import { canOpenProjectResource } from "@/lib/saas/project-nav";

export default async function OperationalRecords({ params, searchParams }: {
  params: Promise<{ projectId: string; resource: string }>;
  searchParams: Promise<{ error?: string; saved?: string; record?: string }>;
}) {
  const [{ projectId, resource }, query] = await Promise.all([params, searchParams]);
  const { role } = await requireProject(projectId);
  if (!canOpenProjectResource(role, resource)) notFound();
  if (resource === "orders") return <SaasProcurement projectId={projectId} query={query} />;
  if (resource === "site-management") return <SaasSiteManagement projectId={projectId} query={query} />;
  return <SaasOperations projectId={projectId} resource={resource} query={query} />;
}
