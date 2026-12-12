export const evidenceBucket = "flowgrithm-operational-evidence";
export const maximumEvidenceBytes = 800_000;

export type EvidenceRecordType = "visit" | "equipment";

const uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
export const recordIdPattern = new RegExp(`^${uuid}$`);
export const evidenceFilePattern = new RegExp(`^${uuid}\\.(jpg|png|webp)$`);

export function isEvidenceRecordType(value: string): value is EvidenceRecordType {
  return value === "visit" || value === "equipment";
}

export function evidenceContentType(fileName: string) {
  if (fileName.endsWith(".png")) return "image/png";
  if (fileName.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}
