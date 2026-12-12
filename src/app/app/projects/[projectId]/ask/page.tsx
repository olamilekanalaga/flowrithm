import Link from "next/link";
import { PageTitle } from "@/components/ui";
import { WalletAskWorkspace } from "@/features/saas/ai-wallet/ask-workspace";
import { getEmployeeAccessRequest, getEmployeeWallet } from "@/features/saas/ai-wallet/server-data";
import { requireProject } from "@/lib/saas/access";
import { walletAskTestEnabled } from "@/lib/saas/wallet-ask-mode";
import { requestEmployeeWalletAccess } from "../ai-usage/actions";

export const metadata = { title: "Ask Flowgrithm" };

export default async function ProjectAskPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { client, project, user } = await requireProject(projectId);
  const [wallet, request] = await Promise.all([
    getEmployeeWallet(client, project.company_id, projectId),
    getEmployeeAccessRequest(client, project.company_id, projectId),
  ]);

  return <div className="stack">
    <PageTitle title="Ask Flowgrithm" subtitle={project.name} action={
      <Link className="button button-secondary" href={`/app/projects/${projectId}/ai-usage`}>My AI usage</Link>
    } />
    <WalletAskWorkspace key={user.id + ":" + projectId} projectId={projectId} userId={user.id} wallet={wallet} request={request}
      requestAccess={requestEmployeeWalletAccess.bind(null, projectId)} testMode={walletAskTestEnabled()} />
  </div>;
}
