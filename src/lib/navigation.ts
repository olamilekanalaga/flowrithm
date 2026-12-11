import type { Role } from "./models";
import type { DemoSession } from "./session";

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

export const rolePaths: Role[] = Object.keys(roleNames) as Role[];
export function isRole(value: string): value is Role {
  return Object.prototype.hasOwnProperty.call(roleNames, value);
}
export function roleLink(role: Role, view = "dashboard") {
  return `/demo/${role}/${view}`;
}

export function canAccessRole(session: DemoSession | null, role: Role) {
  return session?.mode !== "signed-in" || session.role === role ||
    (session.role === "main-manager" && role === "site-manager");
}

export type NavItem = { label: string; view: string; aliases?: string[] };
export const roleNav: Record<Role, NavItem[]> = {
  "main-manager": [
    { label: "Projects", view: "dashboard", aliases: ["projects", "project", "create-project"] },
    { label: "Subscriptions", view: "subscriptions" },
    { label: "Approvals", view: "approvals", aliases: ["review-employee", "registration-link"] },
    { label: "Reports", view: "company-overview" },
    { label: "Settings", view: "settings", aliases: ["document-settings"] }
  ],
  "site-manager": [
    { label: "Overview", view: "dashboard" },
    { label: "Deliveries", view: "deliveries", aliases: ["expected-deliveries", "routing", "routing-approval"] },
    { label: "Outstanding orders", view: "outstanding", aliases: ["outstanding-orders"] },
    { label: "Exceptions", view: "exceptions" },
    { label: "Reports", view: "records", aliases: ["project-records"] }
  ],
  procurement: [
    { label: "Orders", view: "dashboard", aliases: ["orders", "orderDetail", "newOrder", "schedule"] },
    { label: "Suppliers", view: "suppliers", aliases: ["supplier", "supplierNew"] },
    { label: "Outstanding", view: "outstanding" },
    { label: "Completed", view: "completed" }
  ],
  "traffic-marshal": [
    { label: "Deliveries", view: "dashboard", aliases: ["gate", "load", "arrival", "unexpected", "scan"] },
    { label: "Vehicles", view: "onSite" },
    { label: "History", view: "history", aliases: ["historyRecord"] },
    { label: "Plant & services", view: "plant" }
  ],
  supervisor: [
    { label: "Receipts", view: "dashboard", aliases: ["receiving", "receipt"] },
    { label: "History", view: "history" }
  ],
  finance: [
    { label: "Overview", view: "dashboard" },
    { label: "Invoices", view: "invoices", aliases: ["register"] },
    { label: "Reconciliation", view: "reconcile", aliases: ["trace", "resolve"] },
    { label: "Payments", view: "payments", aliases: ["payment"] },
    { label: "Budget", view: "budget" }
  ],
  commercial: [
    { label: "Overview", view: "dashboard" },
    { label: "Budget", view: "budget" },
    { label: "Commitments", view: "commitments" },
    { label: "Forecast concept", view: "forecast" },
    { label: "Inventory concept", view: "inventory" },
    { label: "Intelligence", view: "intelligence" }
  ],
  "platform-owner": [
    { label: "Overview", view: "dashboard", aliases: ["overview"] },
    { label: "Companies", view: "companies", aliases: ["company"] },
    { label: "Subscriptions", view: "subscriptions" },
    { label: "Payments", view: "payments", aliases: ["payment-failure"] },
    { label: "Notifications", view: "notifications" },
    { label: "Cancellations", view: "cancellations", aliases: ["cancel", "cancel-effective"] }
  ]
};
