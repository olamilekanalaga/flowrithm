"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/saas/access";
import { formText, uuid } from "./_inputs";

export async function reviewRegistration(registrationId: string, form: FormData) {
  const { client } = await requireOwner();
  const applicationId = uuid(registrationId);
  if (!applicationId) redirect("/owner?result=invalid");
  const path = `/owner/registrations/${applicationId}`;
  const decision = form.get("decision");
  const note = formText(form, "note", 500);
  if ((decision !== "approve" && decision !== "reject") || note === null || (decision === "reject" && !note)) {
    redirect(`${path}?result=invalid`);
  }

  const { error } = await client.rpc("decide_company_registration", {
    p_application_id: applicationId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) redirect(`${path}?result=failed`);

  revalidatePath("/owner");
  revalidatePath(path);
  redirect(`${path}?result=saved`);
}

export async function markPlatformNoticeRead(form: FormData) {
  const { client } = await requireOwner();
  const notificationId = uuid(form.get("notificationId"));
  if (!notificationId) redirect("/owner?result=invalid#notifications");
  const notice = await client.from("notifications").select("id").eq("id", notificationId).eq("scope", "platform").maybeSingle();
  if (notice.error || !notice.data) redirect("/owner?result=notice-failed#notifications");
  const { error } = await client.rpc("mark_notification_read", { p_notification_id: notificationId });
  if (error) redirect("/owner?result=notice-failed#notifications");

  revalidatePath("/owner");
  redirect("/owner#notifications");
}

export async function reviewBillingRequest(form: FormData) {
  const { client } = await requireOwner();
  const requestId = uuid(form.get("requestId"));
  if (!requestId) redirect("/owner?result=invalid#billing");
  const { error } = await client.rpc("review_company_billing_request", { p_request_id: requestId });
  if (error) redirect("/owner?result=billing-review-failed#billing");

  revalidatePath("/owner");
  revalidatePath("/app/billing");
  redirect("/owner?result=billing-reviewed#billing");
}
