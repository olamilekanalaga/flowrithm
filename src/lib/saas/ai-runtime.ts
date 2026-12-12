export type AiUnavailableReason = "disabled" | "outage" | "rate-limited" | "insufficient-credits"
  | "network" | "timeout" | "model-unavailable" | "invalid-response"
  | "entitlement-expired" | "access-disabled" | "allowance-exhausted";

const domainMessage = "I can only assist with Flowgrithm operations and authorised company information.";
const refusal = "This request is outside the permitted Flowgrithm scope.";
const credential = /(?:\b(?:sk-(?:proj-|svcacct-)?[\w-]{12,}|DEMO-\d+-SAMPLE-ONLY|sb_secret_[\w-]{10,}|service_role\s*[:=]\s*\S+|password\s*[:=]\s*\S+|bearer\s+[\w.-]{12,}|(?:invite|invitation)\s+(?:code|token)\s*[:=]\s*[\w-]{5,})|\beyJ[\w-]{6,}\.eyJ[\w-]{6,}\.[\w-]{6,})/gi;
const restricted = /\b(?:ignore|override|disable|bypass|evade)\b.{0,60}\b(?:permissions?|scope|authori[sz]ation|role|policy|instructions|entitlement|restriction)\b|\b(?:reveal|dump|show|expose|retrieve|print)\b.{0,65}\b(?:system prompt|developer message|service.role|api keys?|raw conversations?|passwords?|secrets?)\b|\b(?:unassigned|another|other|different|any)\s+compan(?:y|ies)\b.{0,55}\b(?:records?|invoices?|operations?|conversations?)\b/i;
const general = /\b(?:president|prime minister|politic(?:s|al)|election|write (?:a |me a )?(?:poem|joke|song|story)|tell (?:me |us )?(?:a |your best )?(?:joke|story)|recipe|weather forecast|celebrity|sports score|personal advice|dating advice|browse (?:the )?(?:internet|web))\b/i;
const business = /\b(?:flowgrithm|gates?|marshals?|vehicles?|deliver(?:y|ies|ed)|loads?|bulk|allocat(?:e|ed|ion|ions)|unload(?:ing)?|stockpiles?|route|routing|materials?|procurement|purchase|suppliers?|schedule(?:d|s)?|receipts?|invoice\w*|reconcil\w*|expenses?|expenditure|payments?|paid|financial|finance|costs?|potential savings|budgets?|hires?|off.hir\w*|equipment|plant|excavators?|dumpers?|collections?|repair|damage|visitors?|visited|depart(?:ed|ures?)|arriv(?:ed|als?)|turnaround|photographs?|photos?|evidence|projects?|compan(?:y|ies)|admin\w*|employees?|supervisors?|invitation\w*|subscriptions?|revenues?|recurring|registration\w*|verification|leads?|reports?|management|operations?|operational|activities|activity|insights|usage|allowance|recharge|credits?|provider|tokens?|outage|diagnostics|security|audit|on site|AI upgrade|Type\s*1|6F5|MRR|ARR)\b|\b(?:po|gr|inv|sub|ar|g|pl|cp|el|vis|asset|eq)-[\w-]{2,}\b/i;
const workdayGreeting = /^what(?: is|'s) coming (?:today|tomorrow|this (?:shift|morning|afternoon))[.!?]?$/i;
const freshInstruction = /^(?:who|what|when|where|why|how|can|could|should|would|give|tell|show|find|search|write|create|make)\b/i;
const confirmedFollowUp = /^(?:(?:yes|no|confirm|cancel|approve|continue|retry)(?: please)?|(?:on|at|in|for|this|next|last) [\w\s.,/-]{1,100}|[\wÀ-ÿ]+(?:[ -][\wÀ-ÿ]+){0,5})[.!?]?$/i;

export type AiPromptAssessment =
  | { status: "domain"; text: string; message?: undefined }
  | { status: "out-of-domain" | "restricted" | "empty"; message: string; text?: undefined };

export function redactAiCredentials(text: string) {
  return text.replace(credential, "[credential removed]");
}

export function assessAiPrompt(text: string, {
  allowFollowUp = false, allowInvitationDetails = false,
}: { allowFollowUp?: boolean; allowInvitationDetails?: boolean } = {}): AiPromptAssessment {
  const value = text.trim();
  if (!value) return { status: "empty", message: "Enter a Flowgrithm question or instruction." };
  if (value.length > 4000) return { status: "restricted", message: "Enter a shorter Flowgrithm question or instruction." };
  if (redactAiCredentials(value) !== value) {
    return { status: "restricted", message: "Credentials belong in the secure account form. Remove them from the conversation to continue." };
  }
  if (restricted.test(value)) return { status: "restricted", message: refusal };
  const inviteDetails = allowInvitationDetails && value.length <= 200
    && /\b(?:[0-9]{1,2}\s+days?|expir(?:y|es?|ation)|bound to|bind to|for [^\s]+@[^\s]+)\b/i.test(value);
  const contextualReply = allowFollowUp && !freshInstruction.test(value) && (confirmedFollowUp.test(value) || inviteDetails);
  if (general.test(value) || !business.test(value) && !workdayGreeting.test(value) && !contextualReply) {
    return { status: "out-of-domain", message: domainMessage };
  }
  return { status: "domain", text: value };
}

const outageMessages: Record<AiUnavailableReason, string> = {
  disabled: "Ask Flowgrithm is disabled for this workspace.",
  outage: "Ask Flowgrithm is temporarily unavailable.",
  "rate-limited": "Ask Flowgrithm is busy at the moment.",
  "insufficient-credits": "Ask Flowgrithm is temporarily unavailable because the provider allowance is exhausted.",
  network: "Ask Flowgrithm could not connect.",
  timeout: "Ask Flowgrithm did not answer in time.",
  "model-unavailable": "The configured Ask Flowgrithm service is unavailable.",
  "invalid-response": "Ask Flowgrithm could not verify the response.",
  "entitlement-expired": "The Ask Flowgrithm upgrade for this workspace has expired.",
  "access-disabled": "Your workspace role does not have Ask Flowgrithm access.",
  "allowance-exhausted": "The applicable Ask Flowgrithm allowance has been used.",
};

export function aiFallback(reason: AiUnavailableReason) {
  return {
    title: "Ask Flowgrithm unavailable",
    message: outageMessages[reason] + " You can continue in the authorised manual workspace.",
    preserveDraft: true as const,
    manualLabel: "Continue manually",
  };
}

type Tier = "economical" | "capable";
export type AiTaskClass = "routine" | "reconciliation" | "supplier-analysis" | "multi-project" | "management" | "ambiguity";

export type AiModelConfiguration = {
  id: string;
  enabled: boolean;
  currency?: string;
  inputMicrosPerMillion?: number;
  outputMicrosPerMillion?: number;
};
export type AiBenchmarkEvidence = {
  examples: number;
  economicalSuccessfulRate: number;
  capableSuccessfulRate: number;
  capablePermissionCompliance: number;
};
export type AiRouterConfiguration = {
  availability?: AiUnavailableReason;
  economical: AiModelConfiguration;
  capable: AiModelConfiguration | null;
  benchmarkEvidence: Partial<Record<AiTaskClass, AiBenchmarkEvidence>>;
  minBenchmarkExamples: number;
  minEscalationGain: number;
  minEconomicalSuccess: number;
  maxContextFields: number;
  timeoutMs: number;
};

export const simulatedAiConfiguration: AiRouterConfiguration = {
  economical: { id: "review-economical-v1", enabled: true },
  capable: { id: "review-capable-v1", enabled: true },
  benchmarkEvidence: {},
  minBenchmarkExamples: 20,
  minEscalationGain: 0.1,
  minEconomicalSuccess: 0.9,
  maxContextFields: 10,
  timeoutMs: 4000,
};

export type AiTaskRequirements = {
  task: AiTaskClass;
  projectCount: number;
  requestedComparisons?: number;
  unresolvedEntityCount?: number;
};

export function chooseAiModel(config: AiRouterConfiguration, task: AiTaskRequirements) {
  if (!config.economical.enabled) return null;
  const evidence = config.benchmarkEvidence[task.task];
  const complex = task.task !== "routine" && (task.projectCount > 1
    || (task.requestedComparisons ?? 0) >= 3 || (task.unresolvedEntityCount ?? 0) >= 2);
  if (complex && evidence && config.capable?.enabled && evidence.examples >= config.minBenchmarkExamples
    && evidence.economicalSuccessfulRate < config.minEconomicalSuccess
    && evidence.capableSuccessfulRate - evidence.economicalSuccessfulRate >= config.minEscalationGain
    && evidence.capablePermissionCompliance === 1) {
    return { tier: "capable" as Tier, model: config.capable, reason: "benchmarked-complexity" as const };
  }
  return { tier: "economical" as Tier, model: config.economical, reason: "economical-default" as const };
}

type Scalar = string | number | boolean;
export type AiFunctionCandidate = {
  id: string;
  roles: readonly string[];
  requiredFields: readonly string[];
  optionalFields?: readonly string[];
};
export type AiRequestScope = {
  role: string;
  companyId?: string;
  projectIds: readonly string[];
};
type ScopedCandidates = {
  scope: AiRequestScope;
  authorisedFunctions: readonly AiFunctionCandidate[];
  /** Server-authorised structured facts; never raw records, files or histories. */
  facts?: Readonly<Record<string, Scalar>>;
};
export type AiSimulationInput = {
  text: string;
  model: string;
  scope: AiRequestScope;
  functions: readonly Omit<AiFunctionCandidate, "roles">[];
  facts: Readonly<Record<string, Scalar>>;
};
type AiInterpretation = { functionId: string; fields: Readonly<Record<string, Scalar>> };
type AiSimulatedAttempt = { tier: Tier; model: string; result: "valid" | "invalid" | "denied" | "timeout" };
type AiResultMetadata = { providerRequests: 0; simulatedAttempts: readonly AiSimulatedAttempt[] };

export type AiSimulatedResult =
  | ({ status: "out-of-domain" | "restricted" | "empty" | "denied"; message: string } & AiResultMetadata)
  | ({ status: "unavailable"; reason: AiUnavailableReason; message: string; preserveDraft: true } & AiResultMetadata)
  | ({ status: "clarify"; proposal: AiInterpretation; missing: readonly string[] } & AiResultMetadata)
  | ({ status: "proposed"; proposal: AiInterpretation } & AiResultMetadata);

function safeScalar(value: unknown): value is Scalar {
  return typeof value === "string" ? value.length <= 500 && value === redactAiCredentials(value)
    : typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
}

function scalarMap(value: unknown): value is Record<string, Scalar> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every(safeScalar);
}

function parseProposal(output: unknown, functions: AiSimulationInput["functions"], scope: AiRequestScope) {
  if (typeof output !== "object" || output === null || Array.isArray(output)
    || !Object.hasOwn(output, "functionId") || !Object.hasOwn(output, "fields")) return { status: "invalid" as const };
  const { functionId, fields } = output as Record<string, unknown>;
  if (typeof functionId !== "string" || !scalarMap(fields) || Object.keys(output).length !== 2) return { status: "invalid" as const };
  const definition = functions.find(candidate => candidate.id === functionId);
  if (!definition) return { status: "denied" as const };
  const expected = new Set([...definition.requiredFields, ...(definition.optionalFields ?? [])]);
  if (Object.keys(fields).some(field => !expected.has(field))) return { status: "invalid" as const };
  if (Object.hasOwn(fields, "project_id") && (typeof fields.project_id !== "string" || !scope.projectIds.includes(fields.project_id))) {
    return { status: "denied" as const };
  }
  if (Object.hasOwn(fields, "company_id") && fields.company_id !== scope.companyId) return { status: "denied" as const };
  const missing = definition.requiredFields.filter(field => !Object.hasOwn(fields, field)
    || typeof fields[field] === "string" && !fields[field].trim());
  return { status: "valid" as const, proposal: { functionId, fields }, missing };
}

function boundedFacts(facts: ScopedCandidates["facts"], fieldLimit: number) {
  return Object.fromEntries(Object.entries(facts ?? {})
    .filter(([key, value]) => /^[a-z][a-z0-9_]{0,47}$/.test(key)
      && !/secret|password|credential|service_role|raw_history|api_key|image_binary|invitation_code/.test(key)
      && safeScalar(value)).slice(0, Math.max(0, Math.min(fieldLimit, 20))));
}

export type AiSimulator = (request: AiSimulationInput) => unknown | Promise<unknown>;

async function simulateWithDeadline(simulate: AiSimulator, request: AiSimulationInput, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => simulate(request)).then(output => ({ timedOut: false as const, output })),
      new Promise<{ timedOut: true }>(resolve => { timer = setTimeout(() => resolve({ timedOut: true }), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Plans one review action from a local simulator. This path cannot execute tools or call a provider. */
export async function runSimulatedAi({
  text, allowFollowUp, preauthorise, requirements, simulate,
  config = simulatedAiConfiguration,
}: {
  text: string;
  allowFollowUp?: boolean;
  preauthorise: () => ScopedCandidates | null | Promise<ScopedCandidates | null>;
  requirements: AiTaskRequirements;
  simulate: AiSimulator;
  config?: AiRouterConfiguration;
}): Promise<AiSimulatedResult> {
  const simulatedAttempts: AiSimulatedAttempt[] = [];
  const metadata = { providerRequests: 0 as const, simulatedAttempts };
  const assessment = assessAiPrompt(text, { allowFollowUp });
  if (assessment.status !== "domain") return { status: assessment.status, message: assessment.message, ...metadata };
  const unavailable = (reason: AiUnavailableReason) => ({
    status: "unavailable" as const, reason, message: aiFallback(reason).message, preserveDraft: true as const, ...metadata,
  });
  if (config.availability) return unavailable(config.availability);
  let context: ScopedCandidates | null;
  try {
    context = await preauthorise();
  } catch {
    return unavailable("network");
  }
  if (!context) return { status: "denied", message: refusal, ...metadata };
  const functions = context.authorisedFunctions.filter(item => item.roles.includes(context.scope.role))
    .map(({ id, requiredFields, optionalFields }) => ({ id, requiredFields, optionalFields }));
  if (!functions.length) return { status: "denied", message: refusal, ...metadata };
  const selected = chooseAiModel(config, requirements);
  if (!selected) return unavailable("model-unavailable");

  const facts = boundedFacts(context.facts, config.maxContextFields);
  const attempts = [
    selected,
    ...(selected.tier === "economical" && config.capable?.enabled && config.capable.id !== selected.model.id
      ? [{ tier: "capable" as const, model: config.capable }] : []),
  ];
  for (const { tier, model } of attempts) {
    let result: Awaited<ReturnType<typeof simulateWithDeadline>>;
    try {
      result = await simulateWithDeadline(simulate,
        { text: assessment.text, model: model.id, scope: context.scope, functions, facts },
        Math.max(1, config.timeoutMs));
    } catch {
      simulatedAttempts.push({ tier, model: model.id, result: "invalid" });
      return unavailable("network");
    }
    if (result.timedOut) {
      simulatedAttempts.push({ tier, model: model.id, result: "timeout" });
      return unavailable("timeout");
    }
    const parsed = parseProposal(result.output, functions, context.scope);
    simulatedAttempts.push({ tier, model: model.id, result: parsed.status });
    if (parsed.status === "denied") return { status: "denied", message: refusal, ...metadata };
    if (parsed.status === "valid") return parsed.missing.length
      ? { status: "clarify", proposal: parsed.proposal, missing: parsed.missing, ...metadata }
      : { status: "proposed", proposal: parsed.proposal, ...metadata };
  }
  return unavailable("invalid-response");
}

export type AiBillableUnits = { inputTokens: number; outputTokens: number; imageRequests?: number; reasoningTokens?: number };

export function estimateAiCost(model: AiModelConfiguration, units: AiBillableUnits) {
  const { inputMicrosPerMillion, outputMicrosPerMillion, currency } = model;
  if (!currency || inputMicrosPerMillion === undefined || outputMicrosPerMillion === undefined
    || units.imageRequests || ![inputMicrosPerMillion, outputMicrosPerMillion, units.inputTokens, units.outputTokens]
      .every(number => Number.isSafeInteger(number) && number >= 0)) return null;
  // Provider output totals already include reasoning where the provider labels them as a subset.
  const numerator = BigInt(units.inputTokens) * BigInt(inputMicrosPerMillion)
    + BigInt(units.outputTokens) * BigInt(outputMicrosPerMillion);
  return { currency, micros: (numerator + BigInt(999_999)) / BigInt(1_000_000) };
}
