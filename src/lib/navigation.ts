import type { Role } from "./models";

export const roleNames: Record<Role, string> = {
  "main-manager": "Main Manager",
  "site-manager": "Site Manager",
  procurement: "Procurement",
  "traffic-marshal": "Traffic Marshal",
  supervisor: "Supervisor",
  finance: "Finance",
  commercial: "Commercial / Quantity Surveyor",
  "platform-owner": "Private Platform Owner",
};

export const roleSummaries: Record<Role, string> = {
  "main-manager": "Company projects, subscriptions and employee approvals",
  "site-manager": "Expected deliveries, unloading approvals and exceptions",
  procurement: "Suppliers, purchase orders and load schedules",
  "traffic-marshal": "Expected and unexpected vehicle visits",
  supervisor: "Goods receiving, delivered quantities and exceptions",
  finance: "Invoices, three-way matching and payment records",
  commercial: "Budget, expenditure and forecasting concepts",
  "platform-owner": "Companies, subscriptions and SaaS notifications",
};

export const rolePaths: Role[] = Object.keys(roleNames) as Role[];
export function isRole(value: string): value is Role {
  return Object.prototype.hasOwnProperty.call(roleNames, value);
}
export function roleLink(role: Role, view = "dashboard") {
  return `/demo/${role}/${view}`;
}

export type NavItem = { label: string; view: string; aliases?: string[] };
export const roleNav: Record<Role, NavItem[]> = {
  "main-manager": [
    { label: "Company", view: "dashboard", aliases: ["projects", "project", "create-project"] },
    { label: "Subscriptions", view: "subscriptions" },
    { label: "Employee approvals", view: "approvals", aliases: ["review-employee", "registration-link"] },
    { label: "Company overview", view: "company-overview" }
  ],
  "site-manager": [
    { label: "Project dashboard", view: "dashboard" },
    { label: "Expected deliveries", view: "deliveries", aliases: ["expected-deliveries", "routing", "routing-approval"] },
    { label: "Outstanding orders", view: "outstanding", aliases: ["outstanding-orders"] },
    { label: "Exceptions", view: "exceptions" },
    { label: "Project records", view: "records", aliases: ["project-records"] }
  ],
  procurement: [
    { label: "Purchase orders", view: "dashboard", aliases: ["orders", "orderDetail", "newOrder", "schedule"] },
    { label: "Suppliers", view: "suppliers", aliases: ["supplier", "supplierNew"] },
    { label: "Outstanding", view: "outstanding" },
    { label: "Completed", view: "completed" }
  ],
  "traffic-marshal": [
    { label: "Gate", view: "dashboard", aliases: ["gate", "load", "arrival", "unexpected", "scan"] },
    { label: "Vehicles on site", view: "onSite" },
    { label: "Visit history", view: "history", aliases: ["historyRecord"] },
    { label: "Plant & services", view: "plant" }
  ],
  supervisor: [
    { label: "Receiving", view: "dashboard", aliases: ["receiving", "receipt"] },
    { label: "Receipt history", view: "history" }
  ],
  finance: [
    { label: "Finance", view: "dashboard" },
    { label: "Supplier invoices", view: "invoices", aliases: ["register"] },
    { label: "Reconciliation", view: "reconcile", aliases: ["trace", "resolve"] },
    { label: "Payments", view: "payments", aliases: ["payment"] },
    { label: "Budget & spend", view: "budget" }
  ],
  commercial: [
    { label: "Commercial", view: "dashboard" },
    { label: "Budget", view: "budget" },
    { label: "Commitments", view: "commitments" },
    { label: "Forecast concept", view: "forecast" },
    { label: "Inventory concept", view: "inventory" },
    { label: "Intelligence", view: "intelligence" }
  ],
  "platform-owner": [
    { label: "Business overview", view: "dashboard", aliases: ["overview"] },
    { label: "Companies", view: "companies", aliases: ["company"] },
    { label: "Subscriptions", view: "subscriptions" },
    { label: "Payments", view: "payments", aliases: ["payment-failure"] },
    { label: "Notifications", view: "notifications" },
    { label: "Cancellations", view: "cancellations", aliases: ["cancel", "cancel-effective"] }
  ]
};
