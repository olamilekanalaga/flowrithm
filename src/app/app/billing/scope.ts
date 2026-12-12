import { notFound } from "next/navigation";
import { requireUser } from "@/lib/saas/access";

type Company = { id: string; name: string };

export async function companyBillingScope(value?: string | string[]) {
  const { client, user } = await requireUser();
  const memberships = await client.from("company_memberships").select("company_id")
    .eq("user_id", user.id).eq("role", "company_admin").eq("status", "approved");
  if (memberships.error || !memberships.data?.length) notFound();

  const response = await client.from("companies").select("id,name")
    .in("id", memberships.data.map(({ company_id }) => company_id)).eq("status", "approved").order("name");
  if (response.error || !response.data?.length) notFound();

  const companies: Company[] = response.data;
  const company = value === undefined ? companies[0] : companies.find(item => item.id === value);
  if (!company) notFound();
  return { client, user, company, companies };
}
