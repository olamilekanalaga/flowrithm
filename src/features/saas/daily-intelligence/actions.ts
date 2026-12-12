"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCompanyAdmin, requireOwner, requireProject } from "@/lib/saas/access";
import { dailyReportArgs, resolveReportDay, type DailyReportQuery } from "./report";

async function reportContext(query: DailyReportQuery) {
  if ((query.scope === "personal" || query.scope === "project") && query.projectId) {
    const { client, project } = await requireProject(query.projectId);
    return {
      client, query: { ...query, companyId: project.company_id },
      path: `/app/projects/${project.id}/daily-intelligence`,
    };
  }
  if (query.scope === "company" && query.companyId && !query.projectId) {
    const { client } = await requireCompanyAdmin(query.companyId);
    return { client, query, path: "/app/projects/daily-intelligence" };
  }
  if (query.scope === "platform" && !query.projectId && !query.companyId) {
    const { client } = await requireOwner();
    return { client, query, path: "/owner/daily-intelligence" };
  }
  redirect("/app/projects");
}

function returnToReport(context: Awaited<ReturnType<typeof reportContext>>, result: string): never {
  const args = new URLSearchParams({ date: resolveReportDay(context.query.day), result });
  if (context.query.scope === "personal") args.set("scope", "personal");
  if (context.query.scope === "company" && context.query.companyId) args.set("company", context.query.companyId);
  redirect(context.path + "?" + args + "#report-options");
}

const cadences = new Set(["off", "daily", "end_of_shift", "weekly", "monthly"]);

export async function saveDailySchedule(query: DailyReportQuery, form: FormData) {
  const context = await reportContext(query);
  const cadence = String(form.get("cadence") ?? "");
  const time = String(form.get("time") ?? "");
  const timezone = String(form.get("timezone") ?? "");
  const weekday = Number(form.get("weekday"));
  const monthDay = Number(form.get("monthDay"));
  if (!cadences.has(cadence) || (cadence === "end_of_shift" && context.query.scope !== "personal") || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    || !["Europe/London", "UTC"].includes(timezone)
    || !Number.isInteger(weekday) || weekday < 1 || weekday > 7
    || !Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31) returnToReport(context, "invalid");
  const { error } = await context.client.rpc("save_daily_intelligence_schedule", {
    p_scope: context.query.scope,
    p_company_id: context.query.companyId ?? null,
    p_project_id: context.query.projectId ?? null,
    p_cadence: cadence,
    p_local_time: time,
    p_timezone: timezone,
    p_weekday: weekday,
    p_month_day: monthDay,
    p_rule_alerts: form.get("alerts") === "on",
  });
  revalidatePath(context.path);
  returnToReport(context, error ? "unavailable" : "saved");
}

export async function prepareDailyInterpretation(query: DailyReportQuery) {
  const context = await reportContext(query);
  const { data, error } = await context.client.rpc("daily_intelligence_version", {
    ...dailyReportArgs({ ...context.query, day: resolveReportDay(context.query.day) }),
    p_prepare_draft: true,
  });
  revalidatePath(context.path);
  returnToReport(context, error || !data?.interpretation ? "unavailable" : "prepared");
}

export async function acknowledgeDailyAlert(projectId: string, alertId: string) {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(alertId)) return;
  const { client, project } = await requireProject(projectId);
  await client.rpc("acknowledge_daily_intelligence_alert", { p_alert_id: alertId });
  revalidatePath(`/app/projects/${project.id}/notifications`);
}
