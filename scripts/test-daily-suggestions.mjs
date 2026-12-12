import assert from "node:assert/strict";
import {
  dailyEntitlementScope, dailyQuestion, dailySuggestionForRole, resolveDailyAskLink, validDailyReportDate,
} from "../src/features/review/daily-suggestion-registry.ts";
import { rankAiSuggestions } from "../src/features/review/ai-suggestions-ranking.ts";

assert.equal(validDailyReportDate("2026-12-14"), true);
assert.equal(validDailyReportDate("2026-02-30"), false);
assert.equal(validDailyReportDate("14/12/2026"), false);
assert.equal(validDailyReportDate("2026-12-14<script>"), false);
assert.equal(dailySuggestionForRole("gate", "finance-reconcile-now"), undefined);
assert.equal(dailySuggestionForRole("owner", "__proto__"), undefined);

const date = "2026-12-13";
const gate = resolveDailyAskLink("gate", "gate-onsite-vehicles", date, "alderbank-works");
assert.deepEqual(gate, { id: "gate-onsite-vehicles", date, projectId: "alderbank-works", scope: "role" });
assert.equal(dailyQuestion(gate), "Which vehicles are still on site?");
assert.equal(resolveDailyAskLink("gate", gate.id, date, "capstone-vistry"), undefined);
assert.equal(resolveDailyAskLink("gate", gate.id, date, "all"), undefined);
assert.equal(resolveDailyAskLink("finance", "finance-reconcile-now", date, "foundry"), undefined);
assert.equal(resolveDailyAskLink("gate", "finance-reconcile-now", date, "alderbank-works"), undefined);
assert.equal(resolveDailyAskLink("gate", "investigate-other-tenant", date, "alderbank-works"), undefined);
assert.equal(resolveDailyAskLink("gate", gate.id, "2026-02-30", "alderbank-works"), undefined);
assert.equal(resolveDailyAskLink("gate", gate.id, date, "alderbank-works", "company"), undefined);

const personal = resolveDailyAskLink("gate", gate.id, date, "alderbank-works", "personal");
assert.equal(personal.scope, "personal");
assert.equal(resolveDailyAskLink("owner", "owner-pending-registrations", date, undefined, "personal"), undefined);
assert.equal(dailyEntitlementScope("owner", undefined), "platform");
assert.equal(dailyEntitlementScope("owner", "alderbank-works"), undefined);
const aggregate = resolveDailyAskLink("company", "company-project-variances", date, "all");
assert.equal(dailyEntitlementScope("company", aggregate.projectId), "company");
assert.equal(dailyEntitlementScope("company", "capstone-vistry"), "capstone-vistry");
assert.equal(resolveDailyAskLink("company", aggregate.id, date, "foundry"), undefined);

const cases = [
  { id: "gate-onsite-vehicles", role: "gate", prompt: dailyQuestion(gate), requireFact: true, verifiedContext: { label: "2 open vehicle visits", count: 2 } },
  { id: "gate-incomplete-visits", role: "gate", prompt: "Incomplete Gate records", requireFact: true, verifiedContext: { label: "Templated label discarded", count: 0 } },
  { id: "finance-reconcile-now", role: "finance", prompt: "Finance reconciliation", requireFact: true, verifiedContext: { label: "6 invoice discrepancies", count: 6 } },
];
assert.deepEqual(rankAiSuggestions({ role: "gate", candidates: cases, now: new Date(date) }), [
  { id: gate.id, prompt: dailyQuestion(gate), context: "2 open vehicle visits" },
]);
console.log("Daily suggestions regression passed for role, tenant/project scope, company aggregate, personal scope, date validation and verified ranking.");
