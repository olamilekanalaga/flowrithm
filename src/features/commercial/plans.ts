export const coreFeatures = [
  "Purchase orders and delivery scheduling",
  "Site management, allocations and in-app reminders",
  "Gate operations, photo evidence and visitors",
  "Equipment hire, off-hire and collections",
  "Finance, reconciliation and reports",
  "Project invitations and company administration",
] as const;

export const askFeatures = [
  "Natural-language questions and source records",
  "Conversational record preparation and confirmation",
  "Operational and financial analysis",
  "Photo attachments and contextual suggestions",
] as const;

export const coreLaunchPrice = { amount_minor: 2500, currency: "GBP" } as const;
export const initialAiPackage = { amount_minor: 2500, currency: "GBP", credits: 2500 } as const;
