import type { Delivery, PurchaseOrder } from "@/lib/models";

interface BudgetBaseline {
  category: string;
  budget: number;
  actual: number;
}

const northbankBudget: BudgetBaseline[] = [
  { category: "Materials", budget: 115000, actual: 27200 },
  { category: "Plant and services", budget: 85000, actual: 12800 },
  { category: "Other project costs", budget: 60000, actual: 8000 },
];

export function demoProjectBudget(projectId: string) {
  return projectId === "project-northbank" ? northbankBudget : [];
}

export function deliveryDraftQuantity(delivery: Delivery, order: PurchaseOrder) {
  if (order.reference === "PO-1042" && delivery.reference === "L-01" && delivery.quantity === 20) return 18;
  return delivery.quantity;
}
