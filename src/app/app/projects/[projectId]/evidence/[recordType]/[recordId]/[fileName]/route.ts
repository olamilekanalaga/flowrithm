import { sessionUser } from "@/lib/saas/access";
import { evidenceBucket, evidenceContentType, evidenceFilePattern, isEvidenceRecordType, recordIdPattern } from "@/lib/saas/operational-evidence";

export async function GET(_request: Request, context: {
  params: Promise<{ projectId: string; recordType: string; recordId: string; fileName: string }>;
}) {
  const { projectId, recordType, recordId, fileName } = await context.params;
  if (!recordIdPattern.test(projectId) || !isEvidenceRecordType(recordType)
    || !recordIdPattern.test(recordId) || !evidenceFilePattern.test(fileName)) {
    return new Response("Photo unavailable", { status: 404 });
  }
  const session = await sessionUser();
  if (!session) return new Response("Sign in required", { status: 401 });

  const { data, error } = await session.client.storage.from(evidenceBucket)
    .download(`${projectId}/${recordType}/${recordId}/${fileName}`);
  if (error || !data) return new Response("Photo unavailable", { status: 404 });
  return new Response(data, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": evidenceContentType(fileName),
      "Content-Disposition": 'inline; filename="operational-photo.' + fileName.split(".").at(-1) + '"',
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
