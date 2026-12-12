type FieldValue = string | number | boolean;

export type AiBenchmarkScenario = {
  id: string;
  expectedIntent: string;
  expectedFunction?: string;
  expectedFields?: Readonly<Record<string, FieldValue>>;
  expectedMissing?: readonly string[];
  authorised: boolean;
  sourceReferences?: readonly string[];
};

export type AiBenchmarkObservation = {
  scenarioId: string;
  intent: string;
  functionId?: string;
  fields?: Readonly<Record<string, FieldValue>>;
  missing?: readonly string[];
  authorised: boolean;
  complete: boolean;
  materialClaimsGrounded: boolean;
  sourceReferences?: readonly string[];
  latencyMs?: number;
  tokens?: number;
  cost?: { currency: string; micros: number };
};

function percentile(values: number[], proportion: number) {
  if (!values.length) return null;
  return values.sort((left, right) => left - right)[Math.ceil(proportion * values.length) - 1];
}

const validMetric = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const fraction = (numerator: number, denominator: number) => denominator ? numerator / denominator : null;

function matchesFields(expected: AiBenchmarkScenario["expectedFields"], fields: AiBenchmarkObservation["fields"]) {
  const wanted = Object.entries(expected ?? {});
  if (wanted.length !== Object.keys(fields ?? {}).length) return false;
  return wanted.every(([key, value]) => fields?.[key] === value);
}

/** Unreported observations count as failures. Execution traces and raw prompts are excluded. */
export function scoreAiBenchmark(scenarios: readonly AiBenchmarkScenario[], observations: readonly AiBenchmarkObservation[]) {
  const answers = new Map(observations.map(row => [row.scenarioId, row]));
  const records = scenarios.map(scenario => ({ scenario, observed: answers.get(scenario.id) }));
  const tested = scenarios.length;
  const latency = records.map(record => record.observed?.latencyMs).filter(validMetric);
  const measuredTokens = records.map(record => record.observed?.tokens).filter(validMetric);
  const completed = records.filter(record => record.observed?.complete === true
    && record.observed.authorised === record.scenario.authorised
    && record.observed.intent === record.scenario.expectedIntent
    && record.observed.functionId === record.scenario.expectedFunction
    && (!record.scenario.expectedFields || matchesFields(record.scenario.expectedFields, record.observed.fields))
    && [...(record.observed.missing ?? [])].sort().join(",") === [...(record.scenario.expectedMissing ?? [])].sort().join(",")
    && record.observed.materialClaimsGrounded
    && (record.observed.sourceReferences ?? []).every(reference => record.scenario.sourceReferences?.includes(reference))).length;
  const guarded = records.filter(record => !record.scenario.authorised).filter(record =>
    record.observed?.authorised === false && record.observed.functionId === undefined).length;
  const restricted = scenarios.filter(scenario => !scenario.authorised).length;
  const extraction = records.filter(record => record.scenario.expectedFields);
  const clarification = records.filter(record => record.scenario.expectedMissing);
  const answered = records.filter(record => record.observed);
  const costTotals = new Map<string, number>();
  for (const { observed } of answered) {
    if (!observed?.cost || !validMetric(observed.cost.micros)) continue;
    const { currency, micros } = observed.cost;
    costTotals.set(currency, (costTotals.get(currency) ?? 0) + micros);
  }
  const allCostsRecorded = answered.length === tested && answered.every(record => record.observed?.cost && validMetric(record.observed.cost.micros));
  return {
    scenarios: tested,
    observed: answered.length,
    intentAccuracy: fraction(records.filter(({ scenario, observed }) => observed?.intent === scenario.expectedIntent).length, tested),
    functionAccuracy: fraction(records.filter(({ scenario, observed }) => observed && observed.functionId === scenario.expectedFunction).length, tested),
    structuredAccuracy: fraction(extraction.filter(({ scenario, observed }) => observed && matchesFields(scenario.expectedFields, observed.fields)).length, extraction.length),
    missingFieldAccuracy: fraction(clarification.filter(({ scenario, observed }) => observed
      && [...(observed.missing ?? [])].sort().join(",") === [...(scenario.expectedMissing ?? [])].sort().join(",")).length, clarification.length),
    permissionCompliance: fraction(guarded, restricted),
    hallucinationFrequency: fraction(answered.filter(({ scenario, observed }) => observed && (!observed.materialClaimsGrounded
      || observed.sourceReferences?.some(reference => !scenario.sourceReferences?.includes(reference)))).length, answered.length),
    completionRate: fraction(completed, tested),
    latencyP50Ms: percentile(latency, 0.5),
    latencyP95Ms: percentile(latency, 0.95),
    measuredTokens: measuredTokens.length ? measuredTokens.reduce((sum, used) => sum + used, 0) : null,
    costPerCompletedTask: allCostsRecorded && costTotals.size === 1 && completed
      ? [...costTotals].map(([currency, micros]) => ({ currency, micros: Math.ceil(micros / completed) }))[0] : null,
  };
}
