"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/saas/access";
import { uuid } from "../_inputs";
import { isLeadStage } from "./_stages";

export async function updateLeadStage(leadId: string, form: FormData) {
  const { client } = await requireOwner();
  const id = uuid(leadId);
  if (!id) redirect("/owner/leads");

  const path = `/owner/leads/${id}`;
  const stage = form.get("stage");
  if (typeof stage !== "string" || !isLeadStage(stage)) redirect(path + "?result=invalid");

  const { error } = await client.rpc("update_website_lead_stage", { p_lead_id: id, p_stage: stage });
  if (error) redirect(path + "?result=failed");

  revalidatePath("/owner");
  revalidatePath("/owner/leads");
  revalidatePath(path);
  redirect(path + "?result=saved");
}
