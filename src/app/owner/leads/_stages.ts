export const leadStages = [
  ["new", "New"],
  ["demo_completed", "Demo completed"],
  ["company_registered", "Company registered"],
  ["company_approved", "Company approved"],
  ["subscription_activated", "Subscription activated"],
  ["paying_customer", "Paying customer"],
  ["closed", "Closed"],
] as const;

export const leadKinds = [
  ["demo", "Demo request"],
  ["contact", "Contact enquiry"],
] as const;

export function isLeadStage(value: unknown) {
  return typeof value === "string" && leadStages.some(([stage]) => stage === value);
}

export function leadKindLabel(value: string) {
  return leadKinds.find(([kind]) => kind === value)?.[1] ?? "Enquiry";
}
