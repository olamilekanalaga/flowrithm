export const gatePhotoLimit = 4;

// Keep four photos and form data within the default 1 MB server action limit.
export const gatePhotoBytes = 190_000;

export type GatePhotoKind = "vehicle" | "equipment_identification";
export type GateEvidenceOperation = "record_gate_arrival" | "record_gate_departure";
