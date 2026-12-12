"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { uuid } from "@/app/owner/_inputs";
import { requireCompanyAdmin } from "@/lib/saas/access";
import { authPath, formText } from "@/lib/saas/forms";

export async function submitIntegrationEnquiry(companyId: string, form: FormData) {
  if (!uuid(companyId)) notFound();
  const { client } = await requireCompanyAdmin(companyId);
  const resultPath = (result: string) => authPath("/app/billing/integrations", { company: companyId, result });
  const requestId = uuid(form.get("requestId"));
  const sites = form.getAll("siteId").map(uuid);
  const provider = formText(form, "provider");
  const requirement = formText(form, "requirement");
  const requiredData = formText(form, "requiredData");
  const expectedUsage = formText(form, "expectedUsage");
  const contactName = formText(form, "contactName");
  const contactEmail = formText(form, "contactEmail");

  if (!requestId || sites.length > 50 || sites.some(site => !site) || provider.length < 2 || provider.length > 120
    || requirement.length < 2 || requirement.length > 1500 || requiredData.length < 2 || requiredData.length > 1500
    || expectedUsage.length < 2 || expectedUsage.length > 500 || contactName.length < 2 || contactName.length > 120
    || contactEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) redirect(resultPath("invalid"));

  const { error } = await client.rpc("submit_company_integration_enquiry", {
    p_company_id: companyId, p_request_id: requestId, p_provider_name: provider, p_business_requirement: requirement,
    p_required_data: requiredData, p_expected_usage: expectedUsage, p_contact_name: contactName,
    p_contact_email: contactEmail, p_project_ids: sites,
  });
  if (error) redirect(resultPath(error.code === "PT429" ? "throttled"
    : error.code === "22023" || error.code === "42501" ? "invalid" : "failed"));

  revalidatePath("/owner/leads");
  revalidatePath("/app/billing/integrations");
  redirect(resultPath("sent"));
}
