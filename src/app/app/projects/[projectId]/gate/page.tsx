import { GatePage, type GateEquipmentQuery } from "@/features/saas-gate-equipment/pages";

export default async function Gate({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<GateEquipmentQuery>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  return <GatePage projectId={projectId} query={query} />;
}
