import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { Card, EmptyState, Notice } from "@/components/ui";
import { requireProject } from "@/lib/saas/access";
import { evidenceBucket, evidenceContentType, maximumEvidenceBytes, recordIdPattern, type EvidenceRecordType } from "@/lib/saas/operational-evidence";
import { EvidenceInput } from "./evidence-input";

type RecordProps = { projectId: string; recordType: EvidenceRecordType; recordId: string; feedback?: string };
type Photo = { file_name: string; captured_at: string; captured_by: string };

const timestamp = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
});

function canUpload(role: string, type: EvidenceRecordType) {
  return ["company_admin", "site_manager", "supervisor", "traffic_marshal"].includes(role)
    || (type === "equipment" && role === "procurement");
}

async function imageExtension(file: File) {
  const bytes = Buffer.from(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

async function addPhoto(projectId: string, recordType: EvidenceRecordType, recordId: string, form: FormData) {
  "use server";
  const base = `/app/projects/${projectId}/${recordType === "visit" ? "gate" : "equipment"}?record=${recordId}`;
  const { client, role } = await requireProject(projectId);
  const photo = form.get("photo");
  if (!canUpload(role, recordType) || !recordIdPattern.test(recordId)
    || !(photo instanceof File) || photo.size === 0 || photo.size > maximumEvidenceBytes) redirect(base + "&photo=error");
  const extension = await imageExtension(photo);
  if (!extension) redirect(base + "&photo=error");
  const fileName = `${randomUUID()}.${extension}`;
  const { error } = await client.storage.from(evidenceBucket).upload(
    `${projectId}/${recordType}/${recordId}/${fileName}`,
    photo,
    { contentType: evidenceContentType(fileName), cacheControl: "0", upsert: false },
  );
  redirect(base + (error ? "&photo=error" : "&photo=saved"));
}

export async function EvidencePanel({ projectId, recordType, recordId, feedback }: RecordProps) {
  const { client, role } = await requireProject(projectId);
  const [photos, active] = await Promise.all([
    client.rpc("project_record_evidence", { p_project_id: projectId, p_record_type: recordType, p_record_id: recordId }),
    client.rpc("can_write_project", { p_project_id: projectId }),
  ]);
  const items = (photos.data ?? []) as Photo[];
  return <Card title="Photos">
    <div className="stack">
      {feedback === "saved" && <Notice title="Photo saved." tone="positive" />}
      {feedback === "error" && <Notice title="Photo could not be saved." tone="negative" />}
      {photos.error ? <Notice title="Photos are unavailable." tone="warning" /> : items.length ? (
        <div className="table-scroll" role="region" aria-label="Photo evidence" tabIndex={0}>
          <table aria-label="Photo evidence">
            <thead><tr><th scope="col">Photo</th><th scope="col">Added by</th><th scope="col">Added</th></tr></thead>
            <tbody>{items.map((photo, index) => <tr key={photo.file_name}>
              <td><a href={`/app/projects/${projectId}/evidence/${recordType}/${recordId}/${photo.file_name}`}>View photo {index + 1}</a></td>
              <td>{photo.captured_by}</td>
              <td>{timestamp.format(new Date(photo.captured_at))}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : <EmptyState title="No photos recorded" />}
      {!photos.error && active.data === true && canUpload(role, recordType) && (
        <form className="stack" action={addPhoto.bind(null, projectId, recordType, recordId)}>
          <EvidenceInput />
        </form>
      )}
    </div>
  </Card>;
}
