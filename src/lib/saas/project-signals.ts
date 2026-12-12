import "server-only";

import { createHash } from "node:crypto";
import type { serverClient } from "./supabase";

type ProjectClient = Awaited<ReturnType<typeof serverClient>>;

export async function getProjectRevision(client: ProjectClient, projectId: string): Promise<string | null> {
  const { data, error } = await client.from("project_revisions")
    .select("audience, revision")
    .eq("project_id", projectId)
    .order("audience");

  if (error) return null;
  const revisions = data.map(row => [row.audience, row.revision]);
  return createHash("sha256").update(JSON.stringify(revisions)).digest("hex");
}

export type ProjectReminderCount = { kind: string; total: number };

export async function getProjectReminderCounts(client: ProjectClient, projectId: string): Promise<ProjectReminderCount[] | null> {
  const { data, error } = await client.rpc("project_reminder_counts", { target_project_id: projectId });
  return error ? null : data;
}
