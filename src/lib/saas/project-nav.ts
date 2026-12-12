const resources = {
  "site-management": "Site Management",
  orders: "Orders",
  gate: "Vehicles",
  visitors: "Visitors",
  equipment: "Equipment",
  receipts: "Receipts",
  finance: "Finance",
  invoices: "Invoices",
  reconciliation: "Reconciliation",
  notifications: "Notifications",
} as const;

export type ProjectResource = keyof typeof resources;

const sections: Record<string, ProjectResource[]> = {
  company_admin: ["site-management", "orders", "gate", "visitors", "equipment", "finance", "invoices", "reconciliation"],
  site_manager: ["site-management", "gate", "visitors", "equipment"],
  procurement: ["orders", "equipment"],
  traffic_marshal: ["gate", "visitors", "equipment"],
  supervisor: ["site-management", "gate", "visitors", "equipment"],
  finance: ["finance", "invoices", "reconciliation", "equipment"],
  commercial: ["finance", "orders", "invoices", "reconciliation", "equipment"],
};

export function projectResources(role: string) {
  const authorised = sections[role];
  const destinations: ProjectResource[] = authorised ? [...authorised, "notifications"] : [];
  return destinations.map(id => ({ id, label: resources[id] }));
}

export function canOpenProjectResource(role: string, resource: string) {
  return projectResources(role).some(item => item.id === resource)
    || (resource === "receipts" && ["company_admin", "site_manager", "supervisor"].includes(role));
}
