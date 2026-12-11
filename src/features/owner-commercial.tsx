"use client";

import type { Role } from "@/lib/models";
import { CommercialView } from "./commercial-views";
import { OwnerView } from "./owner-views";

export function OwnerCommercialFeature({ role, view }: { role: Role; view: string }) {
  return role === "platform-owner" ? <OwnerView view={view} /> : <CommercialView view={view} />;
}
