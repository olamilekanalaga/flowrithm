"use client";

import { useSyncExternalStore } from "react";
import { allocationGroups, allocationLocations, recordAllocationArrival } from "./bulk-allocation-data";
import { reviewHistoricalGateVisits } from "./daily-intelligence-supplements";
import type { ReviewPhotoAttachment } from "./photo-attachments";

export const reviewGateActivities = [
  { value: "material-delivery", label: "Material delivery" },
  { value: "material-collection", label: "Material collection" },
  { value: "equipment-delivery", label: "Equipment delivery" },
  { value: "equipment-collection", label: "Equipment collection" },
  { value: "equipment-service", label: "Equipment service" },
  { value: "service-visit", label: "Service visit" },
] as const;

export type ReviewGateActivity = (typeof reviewGateActivities)[number]["value"];

type AllocationSelection = { groupId: string; locationId: string; quantity: number };
type GateArrivalInput = {
  plate: string;
  purpose: string;
  actor: string;
  photos: readonly ReviewPhotoAttachment[];
  activity?: ReviewGateActivity;
  gate?: string;
  supplier?: string;
  note?: string;
  assetId?: string;
  equipmentPhotos?: readonly ReviewPhotoAttachment[];
  exception?: string;
  expectedReference?: string;
  allocation?: AllocationSelection;
};

type GateDepartureInput = {
  exitGate: string; note?: string; assetId?: string; photos?: readonly ReviewPhotoAttachment[]; exception?: string;
};

type SavedAllocation = AllocationSelection & {
  title: string;
  unit: typeof allocationGroups[number]["unit"];
  reference?: string;
  location?: string;
  instructions?: string;
  version?: number;
};

export type ReviewGateVisit = {
  id: string;
  reference: string;
  plate: string;
  purpose: string;
  activity: ReviewGateActivity;
  gate: string;
  supplier?: string;
  note?: string;
  assetId?: string;
  expectedReference?: string;
  allocation?: SavedAllocation;
  arrivedAt: string;
  arrivalActor: string;
  departedAt?: string;
  departureActor?: string;
  exitGate?: string;
  departureNote?: string;
  departureException?: string;
  departureAssetId?: string;
  departurePhotoCount?: number;
  departurePhotos?: readonly ReviewPhotoAttachment[];
  exception?: string;
  example?: boolean;
  photoCount: number;
  equipmentPhotoCount: number;
  photos: readonly ReviewPhotoAttachment[];
  equipmentPhotos: readonly ReviewPhotoAttachment[];
};

type GateResult = { ok: true; visit: ReviewGateVisit } | { ok: false; error: string };
type GateMetadata = Omit<ReviewGateVisit, "photos" | "equipmentPhotos" | "departurePhotos">;

const initialVisits: readonly ReviewGateVisit[] = [
  {
    id: "G-0463", reference: "G-0463", plate: "CD26 EFG", purpose: "Equipment service", activity: "equipment-service",
    gate: "Gate 1", arrivedAt: "2026-12-14T09:15:00Z", arrivalActor: "Casey Reed", example: true,
    photos: [], equipmentPhotos: [], photoCount: 0, equipmentPhotoCount: 0,
  },
  {
    id: "G-0462", reference: "G-0462", plate: "AB26 CDE", purpose: "6F5 delivery", activity: "material-delivery",
    gate: "Gate 1", supplier: "Example Aggregates", expectedReference: "PO-1042", arrivedAt: "2026-12-14T08:26:00Z",
    arrivalActor: "Casey Reed", example: true, photos: [], equipmentPhotos: [], photoCount: 0, equipmentPhotoCount: 0,
  },
  ...reviewHistoricalGateVisits,
];

const storageKey = "flowgrithm-review-gate-metadata-v1";
let visits: readonly ReviewGateVisit[] = initialVisits;
let cached = false;
let clockOrigin: { system: number; review: number } | undefined;
const listeners = new Set<() => void>();
const demoTime = Date.parse("2026-12-14T09:25:00.000Z");
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/London" });

export function getReviewGateVisits() {
  if (typeof window === "undefined") return initialVisits;
  if (!cached) {
    cached = true;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const records = JSON.parse(saved) as GateMetadata[];
        const recorded = new Set(records.map(record => record.id));
        visits = [...records.map(record => ({ ...record, photos: [], equipmentPhotos: [], departurePhotos: [] })),
          ...reviewHistoricalGateVisits.filter(record => !recorded.has(record.id))];
      }
    } catch {
      // A restricted or older browser can still use the in-memory review.
    }
  }
  return visits;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useReviewGateVisits() {
  return useSyncExternalStore(subscribe, getReviewGateVisits, () => initialVisits);
}

function save(next: readonly ReviewGateVisit[]) {
  visits = next;
  if (typeof window !== "undefined") {
    try {
      const serialisable = visits.map(({ photos, equipmentPhotos, departurePhotos, ...details }) => {
        void photos;
        void equipmentPhotos;
        void departurePhotos;
        return details;
      });
      window.sessionStorage.setItem(storageKey, JSON.stringify(serialisable));
    } catch {
      // Files remain in memory, including when session storage is unavailable.
    }
  }
  for (const listener of listeners) listener();
}

export function reviewGateClock() {
  const system = Date.now();
  const last = getReviewGateVisits().reduce((latest, visit) => {
    const recorded = Date.parse(visit.departedAt ?? visit.arrivedAt);
    return Number.isFinite(recorded) ? Math.max(latest, recorded) : latest;
  }, demoTime);
  clockOrigin ??= { system, review: last };
  return new Date(Math.max(last, clockOrigin.review + system - clockOrigin.system));
}

export function timeOfGateVisit(timestamp: string) {
  return time.format(new Date(timestamp));
}

export function toAskGateVisit(visit: ReviewGateVisit) {
  return {
    id: visit.id, reference: visit.reference, plate: visit.plate, purpose: visit.purpose,
    arrival: timeOfGateVisit(visit.arrivedAt),
    departure: visit.departedAt ? timeOfGateVisit(visit.departedAt) : undefined,
    date: visit.arrivedAt.slice(0, 10),
    exception: visit.exception,
    departureException: visit.departureException,
    gate: visit.gate,
    exitGate: visit.exitGate,
    arrivedAt: visit.arrivedAt,
    departedAt: visit.departedAt,
    activity: visit.activity,
    assetId: visit.assetId,
    departureAssetId: visit.departureAssetId,
    expectedReference: visit.expectedReference,
    photoCount: visit.photoCount,
    equipmentPhotoCount: visit.equipmentPhotoCount,
    departurePhotoCount: visit.departurePhotoCount,
  };
}

export function isEquipmentActivity(activity: ReviewGateActivity) {
  return activity.startsWith("equipment-");
}

export function recordReviewGateArrival(input: GateArrivalInput): GateResult {
  const existing = getReviewGateVisits();
  const plate = input.plate.trim().toUpperCase().replace(/\s+/g, " ");
  const purpose = input.purpose.trim();
  const actor = input.actor.trim();
  const exception = input.exception?.trim() || undefined;
  const activity = input.activity ?? "material-delivery";
  const assetId = input.assetId?.trim() || undefined;
  const photos = input.photos.filter(photo => photo.status === "ready");
  const equipmentPhotos = (input.equipmentPhotos ?? []).filter(photo => photo.status === "ready");
  if (!/^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$/.test(plate)) return { ok: false, error: "Enter the registration plate manually." };
  if (!purpose || !actor) return { ok: false, error: "Choose the activity and recording actor." };
  if (input.exception !== undefined && !exception) return { ok: false, error: "Enter the reason this record is incomplete." };
  if (!exception && !photos.length) return { ok: false, error: "Attach at least one ready vehicle photo." };
  if (!exception && isEquipmentActivity(activity) && (!assetId || !equipmentPhotos.length)) {
    return { ok: false, error: "Enter the equipment identifier and attach a ready identification photo." };
  }
  if (existing.some(visit => !visit.departedAt && visit.plate.replace(/[ -]/g, "") === plate.replace(/[ -]/g, ""))) {
    return { ok: false, error: "A vehicle with this registration is already on site." };
  }

  let allocation: SavedAllocation | undefined;
  let gate = input.gate?.trim() || "Gate 1";
  if (input.allocation) {
    const group = allocationGroups.find(item => item.id === input.allocation?.groupId);
    if (!group) return { ok: false, error: "Choose an approved activity group." };
    const outcome = recordAllocationArrival({
      ...input.allocation,
      registration: plate,
      evidence: exception ? "exception" : "photo",
      evidenceLabel: photos.length ? `${photos.length} vehicle ${photos.length === 1 ? "photo" : "photos"}` : undefined,
      exceptionReason: exception,
    });
    if (!outcome.ok) return outcome;
    gate = outcome.arrival.gate;
    allocation = {
      ...input.allocation, title: group.material, unit: group.unit, reference: outcome.arrival.reference,
      instructions: outcome.arrival.instructions, version: outcome.arrival.allocationVersion,
      location: allocationLocations.find(item => item.id === outcome.arrival.locationId)?.name,
    };
  }

  const next = existing.reduce((latest, visit) => Math.max(latest, Number(visit.id.slice(2)) || 0), 463) + 1;
  const reference = "G-" + String(next).padStart(4, "0");
  const visit: ReviewGateVisit = {
    id: reference, reference, plate, purpose, activity, gate, arrivedAt: reviewGateClock().toISOString(),
    arrivalActor: actor, photos, equipmentPhotos, photoCount: photos.length, equipmentPhotoCount: equipmentPhotos.length,
    supplier: input.supplier?.trim() || undefined, note: input.note?.trim() || undefined, assetId,
    expectedReference: input.expectedReference, allocation, exception,
  };
  save([visit, ...existing]);
  return { ok: true, visit };
}

export function hasReviewCollectionIdentification(visit: ReviewGateVisit, assetId: string) {
  return Boolean(assetId.trim() && visit.assetId?.toUpperCase() === assetId.trim().toUpperCase()
    && visit.equipmentPhotos.some(photo => photo.status === "ready"));
}

export function recordReviewGateDeparture(id: string, actor: string, input: GateDepartureInput): GateResult {
  const existing = getReviewGateVisits();
  const open = existing.find(visit => visit.id === id && !visit.departedAt);
  if (!open || !actor.trim()) return { ok: false, error: "Choose a vehicle still on site." };
  const exitGate = input.exitGate.trim();
  const exception = input.exception?.trim();
  const assetId = input.assetId?.trim().toUpperCase();
  const photos = (input.photos ?? []).filter(photo => photo.status === "ready");
  if (!exitGate || exitGate.length > 100) return { ok: false, error: "Enter the exit gate." };
  if (input.exception !== undefined && (!exception || exception.length > 280)) {
    return { ok: false, error: "Enter the reason collection evidence is incomplete." };
  }
  if (assetId && assetId.length > 80) return { ok: false, error: "Enter a valid equipment identifier." };
  if (open.activity === "equipment-collection" && !exception
    && (!assetId || (!photos.length && !hasReviewCollectionIdentification(open, assetId)))) {
    return { ok: false, error: "Confirm the collected equipment identifier and attach an identification photo, or record an evidence exception." };
  }
  const visit: ReviewGateVisit = {
    ...open, departedAt: reviewGateClock().toISOString(), departureActor: actor.trim(), exitGate,
    departureNote: input.note?.trim().slice(0, 500), departureException: exception,
    departureAssetId: assetId, departurePhotos: photos, departurePhotoCount: photos.length,
  };
  save(existing.map(row => row.id === id ? visit : row));
  return { ok: true, visit };
}
