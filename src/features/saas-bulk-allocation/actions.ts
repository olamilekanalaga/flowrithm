"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireProject } from "@/lib/saas/access";

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const read = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const allocationPath = (projectId: string) => `/app/projects/${projectId}/allocation`;

export async function publishAllocation(projectId: string, form: FormData) {
  const { client, role } = await requireProject(projectId);
  if (!["company_admin", "site_manager", "supervisor"].includes(role)) notFound();
  const path = allocationPath(projectId);
  const version = read(form, "version");
  let portions: unknown;
  try {
    portions = JSON.parse(read(form, "portions"));
  } catch {
    redirect(path + "?error=invalid");
  }
  if (!/^\d{1,9}$/.test(version) || !Array.isArray(portions)) redirect(path + "?error=invalid");
  const replaced = form.getAll("replace").map(String);
  if (replaced.some(value => !uuid.test(value))) redirect(path + "?error=invalid");
  const { error } = await client.rpc("publish_bulk_routing_batch", {
    p_project_id: projectId,
    p_expected_version: Number(version),
    p_confirmed: read(form, "confirmed") === "yes",
    p_portions: portions,
    p_replace_portions: replaced,
  });
  if (error) {
    const reason = error.code === "40001" ? "stale" : error.code === "42501" ? "forbidden" : "invalid";
    redirect(path + "?error=" + reason);
  }
  revalidatePath(`/app/projects/${projectId}`, "layout");
  redirect(path + "?saved=1");
}

export async function recordAllocationActual(projectId: string, visitId: string, eventId: string, form: FormData) {
  const { client, role } = await requireProject(projectId);
  if (role !== "traffic_marshal" || !uuid.test(visitId) || !uuid.test(eventId)) notFound();
  const path = allocationPath(projectId) + "/gate?visit=" + visitId;
  const rawQuantity = read(form, "actual_quantity");
  const portion = read(form, "portion");
  const count = read(form, "count_vehicle") === "yes";
  if ((rawQuantity && !/^\d{1,7}(?:\.\d{1,3})?$/.test(rawQuantity)) || (portion && !uuid.test(portion))) {
    redirect(path + "&error=invalid");
  }
  const { data, error } = await client.rpc("record_gate_bulk_allocation_use", {
    p_project_id: projectId,
    p_visit_id: visitId,
    p_event_id: eventId,
    p_portion_id: portion || null,
    p_observed_quantity: rawQuantity ? Number(rawQuantity) : null,
    p_observed_unit: read(form, "actual_unit") || null,
    p_actual_location: read(form, "actual_location") || null,
    p_count_vehicle: count,
  });
  if (error || !data) redirect(path + "&error=" + (error?.code === "42501" ? "forbidden" : "invalid"));
  revalidatePath(`/app/projects/${projectId}`, "layout");
  redirect(path + "&result=" + encodeURIComponent(String(data.result)));
}
