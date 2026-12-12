export const orderActivityLabels = {
  materials: "Materials",
  material_collection: "Material collection",
  equipment_hire: "Equipment hire",
  equipment_delivery: "Equipment delivery",
  equipment_collection: "Equipment collection",
  welfare: "Welfare",
  repair: "Repair",
  maintenance: "Maintenance",
  other_service: "Other services",
} as const;

export type OrderActivityType = keyof typeof orderActivityLabels;
