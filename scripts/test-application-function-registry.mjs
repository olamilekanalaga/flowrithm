import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  applicationConversationMode, applicationFunctions, getProviderFunctionSpecs,
} from "../src/lib/saas/application-functions.ts";

const migrations = new URL("../supabase/migrations/", import.meta.url);
const migrationText = readdirSync(migrations)
  .filter(file => file.endsWith(".sql"))
  .map(file => readFileSync(new URL(file, migrations), "utf8")).join("\n");
const publicRpcs = new Set([...migrationText.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(/gi)]
  .map(result => result[1]));
const allIds = Object.keys(applicationFunctions);

for (const [id, definition] of Object.entries(applicationFunctions)) {
  assert.equal(definition.id, id);
  assert(definition.roles.length > 0, `${id} must identify authorised roles`);
  const fields = [...definition.requiredFields, ...definition.optionalFields];
  assert.equal(fields.length, new Set(fields).size, `${id} fields overlap`);
  const binding = definition.implementation;
  if (binding.kind === "rpc") {
    assert(publicRpcs.has(binding.name), `${id} references unknown RPC ${binding.name}`);
    for (const alternate of binding.alternatives ?? []) assert(publicRpcs.has(alternate.name), `${id} references unknown alternate ${alternate.name}`);
  }
  if (applicationConversationMode(id) === "propose") assert.equal(definition.confirmation, "explicit", id);
}

const modes = [
  ["sign_in", "secure-form"], ["confirm_email", "secure-form"], ["generate_employee_invitation", "secure-form"],
  ["generate_employee_invitation_batch", "secure-form"], ["redeem_employee_invitation", "secure-form"],
  ["register_visitor", "secure-form"], ["read_restricted_ai_investigation", "restricted-manual"],
  ["retrieve_restricted_ai_investigation_audit", "restricted-manual"], ["prepare_company_admin_invitation_review", "review-only"],
  ["prepare_new_project_membership_review", "review-only"], ["allocate_delivery_locations", "review-only"],
  ["activate_development_subscription", "manual"], ["save_website_ai_pricing", "secure-form"],
  ["retrieve_daily_project_report", "read"], ["record_supplier_invoice", "propose"], ["reconcile_invoice", "propose"],
];
for (const [id, expected] of modes) assert.equal(applicationConversationMode(id), expected, id);

const requested = (role, scope, authorisedFunctionIds = allIds) =>
  getProviderFunctionSpecs({ role, scope, authorisedFunctionIds });
const ids = tools => tools.map(tool => tool.id);

assert.deepEqual(requested("traffic_marshal", "project", []), []);
assert.deepEqual(requested("traffic_marshal", "project", ["mark_notification_read", "unknown_key", "__proto__"]), []);
assert.deepEqual(requested("public", "public"), []);
assert.deepEqual(ids(requested("company_admin", "project", ["retrieve_gate_visits", "retrieve_gate_visits"])), ["retrieve_gate_visits"]);
const gate = ids(requested("traffic_marshal", "project"));
assert(gate.includes("record_vehicle_arrival") && gate.includes("retrieve_gate_expected") && gate.includes("retrieve_visitor_totals"));
assert(!gate.includes("retrieve_financial_reconciliation") && !gate.includes("record_payment")
  && !gate.includes("retrieve_equipment_hire_terms") && !gate.includes("retrieve_procurement_orders"));

const site = ids(requested("supervisor", "project"));
assert(site.includes("publish_site_instructions") && site.includes("record_goods_receipt"));
assert(!site.includes("set_site_management_permissions") && !site.includes("record_supplier_invoice"));
const procurement = ids(requested("procurement", "project"));
assert(procurement.includes("add_purchase_order_line") && procurement.includes("save_equipment_hire_terms"));
assert(!procurement.includes("retrieve_visitor_totals") && !procurement.includes("retrieve_financial_reconciliation"));
const finance = ids(requested("finance", "project"));
assert(finance.includes("record_supplier_invoice") && finance.includes("record_payment") && finance.includes("retrieve_financial_reconciliation"));
assert(!finance.includes("retrieve_visitor_totals") && !finance.includes("register_visitor"));
const commercial = ids(requested("commercial", "project"));
assert(commercial.includes("retrieve_financial_reconciliation") && !commercial.includes("record_payment"));

const company = ids(requested("company_admin", "company"));
assert(company.includes("create_project") && company.includes("retrieve_daily_company_report"));
assert(!company.includes("retrieve_platform_ai_usage") && !company.includes("update_project_access"));
assert(!ids(requested("company_admin", "project")).includes("retrieve_daily_company_report"));
const owner = ids(requested("platform_owner", "platform"));
assert(owner.includes("retrieve_platform_ai_usage") && owner.includes("retrieve_ai_security_diagnostics"));
assert(!owner.includes("read_restricted_ai_investigation") && !owner.includes("retrieve_financial_reconciliation"));
assert(!ids(requested("platform_owner", "project")).includes("retrieve_gate_visits"));

const safeFields = /pass(word)?|token|secret|credential|api_key|service_role|transcript|raw_|photo|email|phone|vehicle_plate|vehicle_registration|driver_name|(^|_)request_id$|submission_key|company_id|project_id|confirmed/i;
const providerSpecs = Object.values(applicationFunctions).flatMap(definition => definition.roles.flatMap(role =>
  requested(role, definition.scope, [definition.id])));
for (const tool of providerSpecs) {
  assert(!Object.hasOwn(tool, "implementation"), `${tool.id} exposed a binding`);
  assert(!Object.hasOwn(tool, "affectedEntities"), `${tool.id} exposed table information`);
  for (const field of [...tool.requiredFields, ...tool.optionalFields]) {
    assert(!safeFields.test(field), `${tool.id} exposed prohibited field ${field}`);
  }
}
assert.equal(applicationFunctions.generate_employee_invitation_batch.implementation.name, "create_project_invitation_batch");
assert.equal(applicationFunctions.prepare_new_project_membership_review.implementation.kind, "review-only");
assert(!providerSpecs.some(tool => tool.id === "generate_employee_invitation_batch"));

console.log(`Registry parity passed across ${allIds.length} functions, with existing SQL bindings and role-, scope- and credential-safe provider projections.`);
