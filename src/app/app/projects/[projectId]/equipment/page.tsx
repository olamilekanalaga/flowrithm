import { EquipmentPage, type GateEquipmentQuery } from "@/features/saas-gate-equipment/pages";

export default async function Equipment({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<GateEquipmentQuery>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  return <EquipmentPage projectId={projectId} query={query} />;
}
