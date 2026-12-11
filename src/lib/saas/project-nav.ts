const resources = {
  orders: "Orders",
  gate: "Vehicles",
  receipts: "Receipts",
  invoices: "Invoices",
  reconciliation: "Reconciliation",
} as const;

export type ProjectResource = keyof typeof resources;

const sections: Record<string, ProjectResource[]> = {
  company_admin: ["orders", "gate", "receipts", "invoices", "reconciliation"],
  site_manager: ["orders", "gate", "receipts"],
  procurement: ["orders"],
  traffic_marshal: ["gate"],
  supervisor: ["receipts"],
  finance: ["invoices", "reconciliation"],
  commercial: ["orders", "invoices", "reconciliation"],
};

export function projectResources(role: string) {
  return (sections[role] ?? []).map(id => ({ id, label: resources[id] }));
}
