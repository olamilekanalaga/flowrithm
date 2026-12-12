import { FinanceWorkspace } from "@/features/saas-finance";

export default async function ProjectFinancePage({ params, searchParams }: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  return <FinanceWorkspace projectId={projectId} query={query} />;
}
