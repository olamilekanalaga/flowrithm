import { notFound } from "next/navigation";
import { SaasOperations } from "@/features/saas-operations";
import { requireProject } from "@/lib/saas/access";
import { projectResources } from "@/lib/saas/project-nav";

export default async function OperationalRecords({ params, searchParams }: {
  params: Promise<{ projectId: string; resource: string }>;
  searchParams: Promise<{ error?: string; saved?: string; record?: string }>;
}) {
  const [{ projectId, resource }, query] = await Promise.all([params, searchParams]);
  const { role } = await requireProject(projectId);
  if (!projectResources(role).some(item => item.id === resource)) notFound();
  return <SaasOperations projectId={projectId} resource={resource} query={query} />;
}
