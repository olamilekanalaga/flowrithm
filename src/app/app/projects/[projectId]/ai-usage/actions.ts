"use server";

import { revalidatePath } from "next/cache";
import { requireProject } from "@/lib/saas/access";
import type { EmployeeAccessActionState } from "@/features/saas/ai-wallet/model";

export async function requestEmployeeWalletAccess(projectId: string): Promise<EmployeeAccessActionState> {
  const { client, project } = await requireProject(projectId);
  const { data, error } = await client.rpc("request_ai_wallet_access", { p_company_id: project.company_id, p_project_id: project.id });
  if (error || !data || (data.status !== "pending" && data.status !== "restored")) {
    return { error: "Could not request additional AI access. Check your wallet status and try again." };
  }
  const base = `/app/projects/${project.id}`;
  revalidatePath(base + "/ai-usage");
  revalidatePath(base + "/ask");
  return { request: data };
}
