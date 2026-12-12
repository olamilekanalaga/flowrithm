import type { ReviewGateVisit } from "./manual-gate-data";

// Additional fictional source records give the review a dated history without backdating
// records entered by the reviewer. No visitor names or contact fields are needed here.
export const reviewVisitorSessions = [{
  id: "VIS-DEMO-01", registeredAt: "2026-12-14T08:52:00Z", departedAt: null, recordedBy: "Casey Reed",
}];

export const reviewHistoricalGateVisits: readonly ReviewGateVisit[] = [
  {
    id: "G-0458", reference: "G-0458", plate: "EF26 ABC", purpose: "Equipment collection", activity: "equipment-collection",
    gate: "Gate 1", supplier: "Example Equipment Hire", assetId: "EL-008", arrivedAt: "2026-12-14T08:20:00Z",
    departedAt: "2026-12-14T09:40:00Z", arrivalActor: "Ellis Rowe", departureActor: "Ellis Rowe", example: true,
    photos: [], equipmentPhotos: [], photoCount: 1, equipmentPhotoCount: 1,
  },
  {
    id: "G-0455", reference: "G-0455", plate: "AB26 FGH", purpose: "Equipment collection", activity: "equipment-collection",
    gate: "Gate 1", supplier: "Example Equipment Hire", assetId: "EL-007", arrivedAt: "2026-12-13T11:10:00Z",
    departedAt: "2026-12-13T11:55:00Z", arrivalActor: "Casey Reed", departureActor: "Casey Reed", example: true,
    photos: [], equipmentPhotos: [], photoCount: 1, equipmentPhotoCount: 1,
  },
  {
    id: "G-0454", reference: "G-0454", plate: "LM26 FGH", purpose: "Sharp sand delivery", activity: "material-delivery",
    gate: "Gate 2", arrivedAt: "2026-12-13T10:05:00Z", departedAt: "2026-12-13T10:44:00Z",
    arrivalActor: "Ellis Rowe", departureActor: "Ellis Rowe", example: true,
    photos: [], equipmentPhotos: [], photoCount: 1, equipmentPhotoCount: 0,
  },
  {
    id: "G-0449", reference: "G-0449", plate: "MN26 PQR", purpose: "Material delivery", activity: "material-delivery",
    gate: "Gate 2", arrivedAt: "2026-12-12T08:19:00Z", departedAt: "2026-12-12T08:43:00Z",
    arrivalActor: "Casey Reed", departureActor: "Casey Reed", example: true,
    photos: [], equipmentPhotos: [], photoCount: 0, equipmentPhotoCount: 0, exception: "Vehicle photograph unavailable in this review record.",
  },
];

export const reviewOrderEntries = [
  { reference: "PO-1042", date: "2026-12-12", actor: "Riley Shah" },
  { reference: "PO-1043", date: "2026-12-13", actor: "Riley Shah" },
  { reference: "PO-1044", date: "2026-12-14", actor: "Riley Shah" },
  { reference: "PO-1048", date: "2026-12-14", actor: "Taylor Brook" },
  { reference: "PO-1046", date: "2026-12-14", actor: "Riley Shah" },
  { reference: "PO-1047", date: "2026-12-14", actor: "Riley Shah" },
];

export const reviewEquipmentLifecycle = [
  { asset: "PL-014", hire: "H-014", startedAt: "2026-12-11T10:00:00Z", offHireAt: "2026-12-14T08:15:00Z", collectedAt: null },
  { asset: "CP-011", hire: "H-014", startedAt: "2026-12-14T08:00:00Z", offHireAt: null, collectedAt: null },
];
export const reviewEquipmentRepairEvents = [
  { id: "repair-pl014-14", asset: "PL-014", date: "2026-12-14", invoiceMinor: null },
  { id: "repair-pl014-11", asset: "PL-014", date: "2026-12-11", invoiceMinor: null },
];
export const reviewCollectionWindows = [
  { asset: "EL-008", visit: "G-0458", supplier: "Example Equipment Hire",
    offHire: "2026-12-12T16:00:00Z", due: "2026-12-14T09:00:00Z" },
  { asset: "EL-007", visit: "G-0455", supplier: "Example Equipment Hire",
    offHire: "2026-12-12T09:00:00Z", due: "2026-12-13T11:30:00Z" },
];

export const reviewInvoiceTiming = {
  primary: { date: "2026-12-14", recordedBy: "Avery Foster", paymentMinor: null },
  capstone: { date: "2026-12-14", invoicedMinor: 960_000 },
};
