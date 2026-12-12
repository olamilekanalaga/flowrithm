"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireProject } from "@/lib/saas/access";
import { formText } from "@/lib/saas/forms";

export async function saveVisitor(projectId: string, operation: "arrival" | "departure", form: FormData) {
  const { client, role } = await requireProject(projectId);
  if (role !== "traffic_marshal" || (operation !== "arrival" && operation !== "departure")) notFound();
  const path = "/app/projects/" + projectId + "/visitors";
  const visitId = formText(form, "visit_id");
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(visitId)) redirect(path + "?error=invalid");
  const name = formText(form, "name");
  const organisation = formText(form, "organisation");
  const purpose = formText(form, "purpose");
  const person = formText(form, "person_visiting");
  const registration = formText(form, "vehicle_registration").toUpperCase().replace(/\s+/g, " ");
  if (operation === "arrival" && (!name || name.length > 120 || organisation.length > 120 || !purpose || purpose.length > 200
    || person.length > 120 || (registration && !/^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$/.test(registration)))) {
    redirect(path + "?error=invalid");
  }

  const { error } = await client.rpc("record_project_visitor", {
    target_project_id: projectId,
    target_visit_id: visitId,
    operation,
    ...(operation === "arrival" ? {
      visitor_name: name, visitor_organisation: organisation, visit_purpose: purpose,
      visitor_person: person, visitor_registration: registration,
    } : {}),
  });
  if (error) {
    const status = error.code === "42501" ? "permission" : /^(22|23)/.test(error.code) ? "invalid" : "unavailable";
    redirect(path + "?error=" + status);
  }
  revalidatePath(path);
  redirect(path + "?saved=" + operation);
}
