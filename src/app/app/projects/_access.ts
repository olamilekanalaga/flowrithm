import { notFound } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { employeeRoles } from "@/lib/saas/forms";

export function allowedEmployeeRoles(companyAdmin: boolean) {
  return Object.entries(employeeRoles).filter(([role]) => companyAdmin || role !== "site_manager");
}

export async function requireProjectManagement(projectId: string) {
  const access = await requireProject(projectId);
  if (!access.companyAdmin && access.role !== "site_manager") notFound();
  return access;
}
