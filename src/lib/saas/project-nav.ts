const resources = {
  "site-management": "Site Management",
  allocation: "Allocations",
  orders: "Orders",
  gate: "Vehicles",
  visitors: "Visitors",
  equipment: "Equipment",
  receipts: "Receipts",
  finance: "Finance",
  invoices: "Invoices",
  reconciliation: "Reconciliation",
  notifications: "Notifications",
  "daily-intelligence": "Daily Intelligence",
  "ai-usage": "My AI usage",
} as const;

export type ProjectResource = keyof typeof resources;

const sections: Record<string, ProjectResource[]> = {
  company_admin: ["site-management", "allocation", "orders", "gate", "visitors", "equipment", "finance", "invoices", "reconciliation"],
  site_manager: ["site-management", "allocation", "gate", "visitors", "equipment"],
  procurement: ["orders", "equipment"],
  traffic_marshal: ["gate", "visitors", "equipment"],
  supervisor: ["site-management", "allocation", "gate", "visitors", "equipment"],
  finance: ["finance", "invoices", "reconciliation", "equipment"],
  commercial: ["finance", "orders", "invoices", "reconciliation", "equipment"],
};

export function projectResources(role: string) {
  const authorised = sections[role];
  const destinations: ProjectResource[] = authorised ? [authorised[0], "daily-intelligence", ...authorised.slice(1), "notifications", "ai-usage"] : [];
  return destinations.map(id => ({ id, label: resources[id] }));
}

export function canOpenProjectResource(role: string, resource: string) {
  return projectResources(role).some(item => item.id === resource)
    || (resource === "receipts" && ["company_admin", "site_manager", "supervisor"].includes(role));
}
