import { formatDate } from "@/lib/calculations";
import type { Load, OrderItem, Receipt, RoutingVersion } from "./saas-operations-data";
import type { PriorRouting } from "./saas-routing-approval";

const describe = (value: string) => value.normalize("NFKC").toLocaleLowerCase("en-GB").trim().replace(/\s+/g, " ");
const milliunits = (quantity: number) => Math.round(quantity * 1000);

export function latestPublishedRouting(versions: RoutingVersion[]) {
  const latest = new Map<string, RoutingVersion>();
  for (const version of versions) {
    const current = latest.get(version.load_id);
    if (!current || version.version > current.version) latest.set(version.load_id, version);
  }
  return latest;
}

export function rankedRoutingSuggestions(
  target: Load, loads: Map<string, Load>, approved: Map<string, RoutingVersion>,
): PriorRouting[] {
  const groups = new Map<string, { version: RoutingVersion; reference: string; count: number }>();
  const detail = describe(target.material);
  for (const version of approved.values()) {
    const source = loads.get(version.load_id);
    if (!source?.approved_at || source.id === target.id || source.activity_type !== target.activity_type
        || describe(source.material) !== detail) continue;
    const signature = JSON.stringify([version.gate, version.unloading_location, version.marshal_instructions, version.site_contact]);
    const group = groups.get(signature);
    if (!group) {
      groups.set(signature, { version, reference: source.reference, count: 1 });
    } else {
      group.count++;
      if (version.published_at > group.version.published_at) {
        group.version = version;
        group.reference = source.reference;
      }
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || b.version.published_at.localeCompare(a.version.published_at))
    .slice(0, 3)
    .map(({ version, reference, count }) => ({
      id: version.id,
      label: reference + " · " + formatDate(version.published_at) + " · " + count + (count === 1 ? " prior schedule" : " prior schedules"),
      gate: version.gate, unloading_location: version.unloading_location, marshal_instructions: version.marshal_instructions,
      site_contact: version.site_contact,
    }));
}

export function orderLineFulfilment(items: OrderItem[], loads: Load[], receipts: Receipt[]) {
  const completed = new Set(receipts.map(receipt => receipt.load_id));
  const accepted = new Map<string, number>();
  const scheduled = new Map<string, number>();
  for (const receipt of receipts) {
    accepted.set(receipt.item_id, (accepted.get(receipt.item_id) ?? 0) + milliunits(receipt.accepted_quantity));
  }
  for (const load of loads) {
    if (completed.has(load.id)) continue;
    scheduled.set(load.item_id, (scheduled.get(load.item_id) ?? 0) + milliunits(load.quantity));
  }
  return new Map(items.map(item => {
    const received = accepted.get(item.id) ?? 0;
    const awaiting = scheduled.get(item.id) ?? 0;
    const remaining = Math.max(milliunits(item.quantity) - received, 0);
    return [item.id, {
      received: received / 1000,
      remaining: remaining / 1000,
      awaiting: awaiting / 1000,
      toSchedule: Math.max(remaining - awaiting, 0) / 1000,
    }] as const;
  }));
}
