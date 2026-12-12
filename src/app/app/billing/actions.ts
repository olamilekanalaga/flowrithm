"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { uuid } from "@/app/owner/_inputs";
import { requireCompanyAdmin } from "@/lib/saas/access";
import { authPath } from "@/lib/saas/forms";

export async function requestBillingReview(companyId: string, form: FormData) {
  if (!uuid(companyId)) notFound();
  const { client } = await requireCompanyAdmin(companyId);
  const projectId = uuid(form.get("projectId"));
  const requestType = form.get("requestType");
  const resultPath = (result: string, request?: string) => authPath("/app/billing", {
    company: companyId, result, ...(request ? { request } : {}),
  }) + "#billing-requests";

  if (!projectId || (requestType !== "renewal" && requestType !== "cancellation")) {
    redirect(resultPath("invalid"));
  }

  const { data, error } = await client.rpc("request_company_billing_review", {
    p_company_id: companyId,
    p_project_id: projectId,
    p_request_type: requestType,
  });
  if (error?.code === "42501") notFound();
  const requestId = typeof data === "string" ? uuid(data) : null;
  if (error || !requestId) redirect(resultPath(error?.code === "55000" ? "unavailable" : "failed"));

  revalidatePath("/app/billing");
  revalidatePath("/owner");
  redirect(resultPath("requested", requestId));
}
