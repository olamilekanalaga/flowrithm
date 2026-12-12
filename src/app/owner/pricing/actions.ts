"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/saas/access";
import { formText } from "../_inputs";

export async function saveWebsitePricing(plan: "core" | "ask", form: FormData) {
  const { client } = await requireOwner();
  const entered = formText(form, "amount", 12);
  const match = entered?.match(/^(?:(\d{1,8})(?:\.(\d{1,2}))?|\.(\d{1,2}))$/);
  const published = form.get("published");
  if (entered === null || (entered && !match) || (published !== null && published !== "yes")) {
    redirect("/owner/pricing?result=invalid");
  }

  const amountMinor = match ? Number(match[1] ?? 0) * 100 + Number((match[2] ?? match[3] ?? "").padEnd(2, "0")) : null;
  if ((amountMinor === null && published === "yes") || (amountMinor !== null && amountMinor > 2_147_483_647)) {
    redirect("/owner/pricing?result=invalid");
  }

  if (plan !== "core" && plan !== "ask") redirect("/owner/pricing?result=invalid");
  const operation = plan === "ask" ? "save_website_ai_pricing" : "save_website_pricing";
  const { error } = await client.rpc(operation, { p_amount_minor: amountMinor, p_published: published === "yes" });
  if (error) redirect("/owner/pricing?result=failed");

  revalidatePath("/owner/pricing");
  revalidatePath("/pricing");
  redirect("/owner/pricing?result=saved");
}
