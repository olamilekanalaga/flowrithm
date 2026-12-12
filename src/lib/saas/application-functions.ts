/** Capability metadata for conversational review. Database grants and RLS remain authoritative. */
export type ApplicationFunctionRole =
  | "public"
  | "verified_user"
  | "company_admin"
  | "site_manager"
  | "procurement"
  | "traffic_marshal"
  | "supervisor"
  | "finance"
  | "commercial"
  | "platform_owner";

export type ApplicationFunctionScope = "public" | "own-account" | "company" | "project" | "assigned-projects" | "platform";

export type ApplicationFunctionBinding =
  | { kind: "auth"; name: string; alternatives?: readonly string[] }
  | { kind: "rpc"; name: string; operation?: string; grants: readonly ("anon" | "authenticated")[];
      alternatives?: readonly { name: string; operation?: string }[] }
  | { kind: "read"; sources: readonly string[]; grant: "authenticated-rls" }
  | { kind: "application"; entry: string }
  | { kind: "review-only"; source: string }
  | { kind: "none" };

export type ApplicationFunctionDefinition = {
  id: string;
  purpose: string;
  roles: readonly ApplicationFunctionRole[];
  scope: ApplicationFunctionScope;
  requiredFields: readonly string[];
  optionalFields: readonly string[];
  validation: readonly string[];
  evidence: string;
  affectedEntities: readonly string[];
  output: string;
  confirmation: "explicit" | "none";
  errorBehavior: string;
  audit: string;
  implementation: ApplicationFunctionBinding;
};

const auth = (name: string, alternatives?: readonly string[]) => ({ kind: "auth" as const, name, alternatives });
const rpc = (
  name: string, operation?: string, grants: readonly ("anon" | "authenticated")[] = ["authenticated"],
  alternatives?: readonly { name: string; operation?: string }[],
) => ({ kind: "rpc" as const, name, operation, grants, alternatives });
const read = (...sources: string[]) => ({ kind: "read" as const, sources, grant: "authenticated-rls" as const });
const reviewOnly = (source: string) => ({ kind: "review-only" as const, source });

const admins = ["company_admin"] as const;
const gate = ["traffic_marshal"] as const;
const procurement = ["procurement"] as const;
const finance = ["finance"] as const;
const owner = ["platform_owner"] as const;
const verified = ["verified_user"] as const;
const signedOut = ["public"] as const;
const projectManagers = ["company_admin", "site_manager"] as const;
const siteTeam = ["company_admin", "site_manager", "supervisor"] as const;
const financialReaders = ["company_admin", "finance", "commercial"] as const;
const projectMembers = ["company_admin", "site_manager", "procurement", "traffic_marshal", "supervisor", "finance", "commercial"] as const;
const noEvidence = "Validated structured fields.";
const readAudit = "Read-only query of existing records.";
const liveProject = "Require an active entitlement and an assigned role on this project.";
const sourceDenied = "Return an unavailable or out-of-scope result without exposing another tenant’s records.";

export const applicationFunctions = {
  register_company: {
    id: "register_company", purpose: "Register a company and open the customer’s workspace after email verification.", roles: ["public", "verified_user"], scope: "own-account",
    requiredFields: ["registered_name", "registration_number", "representative_name", "work_email", "phone", "registered_address", "postcode"],
    optionalFields: ["password", "password_confirmation"],
    validation: ["Require an eight-character company registration number, valid business contact fields and verified email.", "Create an Auth account with matching passwords if the representative has no account."],
    evidence: "Verified Auth email and representative-entered business details.", affectedEntities: ["companies", "company_applications", "company_registration_details", "company_memberships"],
    output: "Registration ID and access to the new company as Company Admin.", confirmation: "explicit",
    errorBehavior: "Ask for missing or invalid business fields and report a duplicate registration without sharing company records.",
    audit: "company_registration_self_provisioned with the registering user and company IDs.", implementation: rpc("submit_company_registration"),
  },
  sign_in: {
    id: "sign_in", purpose: "Open a verified user’s authorised workspace.", roles: signedOut, scope: "own-account",
    requiredFields: ["email", "password"], optionalFields: ["return_destination"],
    validation: ["Use approved form handling for credentials.", "Allow only configured internal destinations."],
    evidence: "Auth credentials and a verified email account.", affectedEntities: ["Auth session"], output: "Signed-in session and permitted destination.", confirmation: "explicit",
    errorBehavior: "Show a generic credentials error or ask the account holder to verify email.", audit: "Auth provider session event.", implementation: auth("signInWithPassword"),
  },
  confirm_email: {
    id: "confirm_email", purpose: "Verify an Auth link and resume the authorised onboarding flow.", roles: signedOut, scope: "own-account",
    requiredFields: ["verification_token_or_code"], optionalFields: ["return_destination"],
    validation: ["Use the Auth provider’s verified link, single-use code and supported purpose.", "Resume only an approved internal route."],
    evidence: "Auth provider verification token or code.", affectedEntities: ["Auth session"], output: "Verified session and next onboarding step.", confirmation: "explicit",
    errorBehavior: "Show a generic expired or invalid link result.", audit: "Auth provider verification event. Any following registration or redemption has its own audit record.", implementation: auth("verifyOtp", ["exchangeCodeForSession"]),
  },
  sign_out: {
    id: "sign_out", purpose: "End the current local Auth session.", roles: verified, scope: "own-account",
    requiredFields: [], optionalFields: [], validation: ["Use the currently signed-in identity."], evidence: "Current Auth session.",
    affectedEntities: ["Auth session", "invitation context"], output: "Signed-out session and login destination.", confirmation: "explicit",
    errorBehavior: "Route to sign-in if the session has already ended.", audit: "Auth provider sign-out event.", implementation: auth("signOut"),
  },
  request_password_reset: {
    id: "request_password_reset", purpose: "Request an Auth password recovery email.", roles: signedOut, scope: "own-account",
    requiredFields: ["email"], optionalFields: [], validation: ["Use a configured recovery callback and Auth rate limits."], evidence: noEvidence,
    affectedEntities: ["Auth recovery"], output: "Generic recovery submission result.", confirmation: "explicit",
    errorBehavior: "Keep the result generic regardless of whether an account exists.", audit: "Auth provider recovery request.", implementation: auth("resetPasswordForEmail"),
  },
  update_password: {
    id: "update_password", purpose: "Set a new password in the authenticated recovery or account flow.", roles: verified, scope: "own-account",
    requiredFields: ["password", "password_confirmation"], optionalFields: [], validation: ["Passwords must match and satisfy the Auth password policy."],
    evidence: "An authenticated or verified recovery session.", affectedEntities: ["Auth account", "Auth sessions"], output: "Updated password and workspace redirect.", confirmation: "explicit",
    errorBehavior: "Ask for a valid matching password or a renewed recovery link.", audit: "Auth provider password update and other-session revocation.", implementation: auth("updateUser"),
  },
  resolve_employee_invitation: {
    id: "resolve_employee_invitation", purpose: "Check a project invitation and show its named company, project and assigned role.", roles: ["public", "verified_user"], scope: "own-account",
    requiredFields: ["invitation_code"], optionalFields: [], validation: ["Check the code hash, expiry, usage, revocation and assigned role.", "Apply rate limits and an authenticated email restriction where present."],
    evidence: "Possession of the invitation code.", affectedEntities: ["project_invitations"], output: "Minimal valid invitation context.", confirmation: "none",
    errorBehavior: "Use a generic unavailable result for invalid or restricted codes.", audit: "Private rate-limit counters.", implementation: rpc("resolve_project_invitation", undefined, ["anon", "authenticated"]),
  },
  generate_employee_invitation: {
    id: "generate_employee_invitation", purpose: "Issue a single-use invitation for a fixed project role.", roles: projectManagers, scope: "project",
    requiredFields: ["project_id", "assigned_role"], optionalFields: ["employee_email", "expires_at"],
    validation: ["Require access to the active project.", "Only company admins can invite a Site Manager.", "Limit expiry to 30 days and validate optional email."],
    evidence: noEvidence, affectedEntities: ["project_invitations"], output: "Invitation ID and expiry. Show the one-time shareable code only in the authenticated application.", confirmation: "explicit",
    errorBehavior: "Reject unsupported roles, invalid expiry or out-of-scope projects.", audit: "project_invitation_created identifies project and invitation.", implementation: rpc("create_project_invitation"),
  },
  generate_employee_invitation_batch: {
    id: "generate_employee_invitation_batch", purpose: "Request an atomic batch of fixed-role project invitations through the secure application form.",
    roles: admins, scope: "project", requiredFields: ["project_id", "assigned_role", "invitation_count", "request_id"],
    optionalFields: ["employee_email", "expires_at"],
    validation: ["Require an approved company admin, an active same-company project subscription, an eligible role and 1–20 invitations.",
      "Bind an email only for one invitation. Deduplicate each actor’s request ID without replaying plaintext."],
    evidence: "Reviewed project, eligible role, quantity and optional recipient.", affectedEntities: ["project_invitations", "invitation batch metadata"],
    output: "Invitation IDs and expiry. Show newly issued invitation codes once in the authenticated application.",
    confirmation: "explicit", errorBehavior: "Ask for a valid count or role. A duplicate returns an already-processed error and no codes.",
    audit: "Record the actor, project and invitation batch without plaintext tokens.", implementation: rpc("create_project_invitation_batch"),
  },
  prepare_company_admin_invitation_review: {
    id: "prepare_company_admin_invitation_review", purpose: "Illustrate a company-wide administrator invitation draft in the fictional workspace.",
    roles: admins, scope: "company", requiredFields: ["company_id", "assigned_role"], optionalFields: ["employee_email", "expires_at"],
    validation: ["Restrict the sample to Company Admin and show its company-wide effect before confirmation. A project invitation cannot grant Company Admin."],
    evidence: "Fictional company and proposed administrative role.", affectedEntities: ["Review company invitation draft"],
    output: "Clearly fictional invitation sample for UI review.", confirmation: "explicit",
    errorBehavior: "Show that no real company-wide invitation service is connected.", audit: "Local fictional action only.",
    implementation: reviewOnly("Company Admin invitation review flow"),
  },
  prepare_new_project_membership_review: {
    id: "prepare_new_project_membership_review", purpose: "Illustrate an existing employee receiving a first assignment to a different project in the same company.",
    roles: admins, scope: "company", requiredFields: ["company_id", "employee_id", "destination_project_id", "assigned_role"], optionalFields: [],
    validation: ["Verify the fictional employee belongs to the company and the separate destination project and eligible role are explicit.",
      "Keep the original assignment. The existing live update_project_access service changes only an existing membership."],
    evidence: "Fictional employee record, source membership and destination selection.", affectedEntities: ["Review project memberships"],
    output: "Fictional destination assignment with the original membership retained.", confirmation: "explicit",
    errorBehavior: "Ask for the employee, eligible role or destination. In the live app use a role-bound invitation for a new assignment.",
    audit: "Local fictional action only.", implementation: reviewOnly("Cross-project assignment review flow"),
  },
  redeem_employee_invitation: {
    id: "redeem_employee_invitation", purpose: "Grant the fixed project role after verified acceptance of an invitation.", roles: verified, scope: "project",
    requiredFields: ["invitation_code"], optionalFields: [], validation: ["Validate existing invitation, verified email, email restriction and revocation cutoff in the same transaction.", "Use the role stored on the invitation."],
    evidence: "Valid invitation and verified Auth account.", affectedEntities: ["project_memberships", "project_invitations", "notifications"],
    output: "Joined project or existing-access result.", confirmation: "explicit",
    errorBehavior: "Return unavailable for expired, revoked, consumed or wrong-email invitations.", audit: "project_invitation_redeemed with invitation ID and role.", implementation: rpc("redeem_project_invitation"),
  },
  revoke_invitation: {
    id: "revoke_invitation", purpose: "Invalidate a project invitation and revoke any current assignment granted by it.", roles: projectManagers, scope: "project",
    requiredFields: ["invitation_id"], optionalFields: [], validation: ["Verify project ownership and authority over the assigned role.", "Restrict Site Manager revocation to a company admin."],
    evidence: "Current invitation and linked project grant.", affectedEntities: ["project_invitations", "project_memberships", "employee_applications", "notifications"],
    output: "Revoked invitation ID and immediate project access change if applicable.", confirmation: "explicit",
    errorBehavior: "Reject an out-of-scope invitation or role.", audit: "project_invitation_revoked with invitation and linked membership IDs.", implementation: rpc("revoke_project_invitation"),
  },
  assign_project_membership: {
    id: "assign_project_membership", purpose: "Change the role on an existing project assignment or restore an eligible assignment.", roles: admins, scope: "project",
    requiredFields: ["membership_id", "assigned_role"], optionalFields: [],
    validation: ["Require company administration for the membership’s project.", "Roles are project-scoped and the actor cannot edit their own assignment.", "Require a fresh invitation when the linked invitation was revoked."],
    evidence: "Existing project membership and proposed role.", affectedEntities: ["project_memberships", "employee_applications", "notifications"],
    output: "Updated membership ID and effective role.", confirmation: "explicit", errorBehavior: "Reject unavailable assignments and ask for a new invitation after linked revocation.",
    audit: "project_role_updated or project_access_restored, previous and current role/status.", implementation: rpc("update_project_access"),
  },
  revoke_project_membership: {
    id: "revoke_project_membership", purpose: "Remove an employee’s active assignment for one project.", roles: admins, scope: "project",
    requiredFields: ["membership_id"], optionalFields: [],
    validation: ["Require company administration for this assignment.", "Supply the existing role and disabled flag to the checked RPC so it applies the revoke cutoff."],
    evidence: "Existing membership, including company/project identity.", affectedEntities: ["project_memberships", "employee_applications", "notifications"],
    output: "Revoked membership ID and immediate project access change.", confirmation: "explicit",
    errorBehavior: "Reject unassigned, self or unauthorised membership changes.", audit: "project_access_revoked with previous and current assignment status.", implementation: rpc("update_project_access"),
  },
  review_legacy_employee_application: {
    id: "review_legacy_employee_application", purpose: "Decide a pending employee application retained from the earlier onboarding flow.", roles: projectManagers,
    scope: "project", requiredFields: ["application_id", "decision"], optionalFields: ["assigned_role", "decision_note"],
    validation: ["Review pending legacy applications only.", "Require an eligible role for approval and a note for rejection or requested changes."],
    evidence: "The legacy application in the same project.", affectedEntities: ["employee_applications", "project_memberships", "notifications"],
    output: "Decision status and application ID.", confirmation: "explicit", errorBehavior: "Reject self-review, unavailable applications or ineligible roles.",
    audit: "employee_application_approved, employee_application_rejected or employee_application_changes_requested.", implementation: rpc("decide_employee_application"),
  },
  create_project: {
    id: "create_project", purpose: "Create an explicitly named workspace for the registered company.", roles: admins, scope: "company",
    requiredFields: ["company_id", "project_name", "location"], optionalFields: [],
    validation: ["Require an approved company and an authorised company administrator.", "Require a distinct project name within the company."],
    evidence: noEvidence, affectedEntities: ["projects"], output: "Project ID and project workspace destination.", confirmation: "explicit",
    errorBehavior: "Report details that need correction or a duplicate project name.", audit: "project_created with company/project and actor IDs.", implementation: rpc("create_project"),
  },
  review_company_registration: {
    id: "review_company_registration", purpose: "Approve or reject a pending company registration.", roles: owner, scope: "platform",
    requiredFields: ["application_id", "decision"], optionalFields: ["decision_note"],
    validation: ["Require a verified platform owner and a pending application.", "Require a rejection note and an independent reviewer."],
    evidence: "Company registration record and protected business contact details.", affectedEntities: ["company_applications", "companies", "company_memberships", "notifications"],
    output: "Company ID and recorded decision.", confirmation: "explicit", errorBehavior: "Report a missing decision note or an already reviewed application.",
    audit: "company_registration_approved or company_registration_rejected with decision actor and application.", implementation: rpc("decide_company_registration"),
  },
  retrieve_project_records: {
    id: "retrieve_project_records", purpose: "Read one authorised project and its permitted record types.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id", "record_type"], optionalFields: ["record_reference", "date_range", "status"],
    validation: ["Resolve a single project and check record-specific role permissions.", "Use only verified, assigned project scope."],
    evidence: "Scoped source records and applicable policy.", affectedEntities: ["projects", "project operational records"],
    output: "Authorised records and source references.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("projects", "project_operations_permissions", "project-scoped operational tables"),
  },
  retrieve_gate_expected: {
    id: "retrieve_gate_expected", purpose: "Show published activities and approved unloading instructions for Gate.", roles: gate, scope: "project",
    requiredFields: ["project_id", "working_date"], optionalFields: ["activity_reference", "supplier"],
    validation: ["Use the gate-safe projection and the approved allocation state.", "Restrict results to the selected project and date."],
    evidence: "Approved scheduled loads and active allocation portions.", affectedEntities: ["op_gate_schedulable_loads", "op_bulk_routing_portions"],
    output: "Expected activities, routing and available quantities.", confirmation: "none", errorBehavior: "Show empty results for unpublished or unavailable routing. Ask for a date or reference if needed.",
    audit: readAudit, implementation: read("op_gate_schedulable_loads", "gate_bulk_routing_for_load"),
  },
  create_supplier: {
    id: "create_supplier", purpose: "Create a supplier record for procurement within a project.", roles: procurement, scope: "project",
    requiredFields: ["project_id", "supplier_name"], optionalFields: [], validation: [liveProject, "Validate a non-empty supplier name and project uniqueness."],
    evidence: noEvidence, affectedEntities: ["op_suppliers"], output: "Supplier ID.", confirmation: "explicit", errorBehavior: "Ask for a valid supplier name and handle duplicate names.",
    audit: "create_supplier with project and supplier IDs.", implementation: rpc("record_project_operation", "create_supplier"),
  },
  create_purchase_order: {
    id: "create_purchase_order", purpose: "Record a supplier order and its first order line.", roles: procurement, scope: "project",
    requiredFields: ["project_id", "supplier_id", "order_reference", "activity_type", "material", "quantity", "unit", "unit_price"],
    optionalFields: ["specification"], validation: [liveProject, "Require a supplier from this project, a distinct reference, a supported activity, positive quantity and valid price."],
    evidence: "Supplier and entered order-line terms.", affectedEntities: ["op_orders", "op_order_items"], output: "Created order ID.", confirmation: "explicit",
    errorBehavior: "Ask for missing order fields or report a duplicate reference.", audit: "create_order with actor, project and order ID.", implementation: rpc("record_project_operation", "create_order"),
  },
  schedule_activity: {
    id: "schedule_activity", purpose: "Schedule a load against one order line.", roles: procurement, scope: "project",
    requiredFields: ["project_id", "order_item_id", "activity_reference", "quantity", "scheduled_date"],
    optionalFields: ["driver_name", "vehicle_registration"], validation: [liveProject, "Use a date-only schedule and a valid quantity in the order line’s unit.", "Preserve order/item/project relationships."],
    evidence: "Purchase order and item reference.", affectedEntities: ["op_loads"], output: "Scheduled load ID, date and routing awaiting approval.", confirmation: "explicit",
    errorBehavior: "Reject wrong-project items, incomplete dates and invalid or duplicate load references.", audit: "schedule_load with delivery load ID.", implementation: rpc("record_project_operation", "schedule_load"),
  },
  allocate_delivery_locations: {
    id: "allocate_delivery_locations", purpose: "Prepare a draft split of scheduled activity quantities across approved locations.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "activity_references", "locations", "quantities", "distribution_mode"],
    optionalFields: ["gate", "instructions", "site_contact", "sequence_priority"],
    validation: ["Use matching activities and units. Keep positive quantities within unallocated balance.", "A draft stays unavailable to Gate until a confirmed publish."],
    evidence: "Current scheduled programme and allocation balances.", affectedEntities: ["Review allocation drafts"], output: "Editable allocation draft for Site Management.", confirmation: "none",
    errorBehavior: "Ask for unresolved activities, locations or quantities and explain conflicting totals.", audit: "The local draft changes review state only. Published allocations produce a separate server audit record.",
    implementation: reviewOnly("saveAllocationDrafts / stageAllocationProposal"),
  },
  publish_delivery_allocations: {
    id: "publish_delivery_allocations", purpose: "Confirm and publish a versioned group of delivery location instructions.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "expected_version", "confirmed", "portions"], optionalFields: ["replace_portion_ids"],
    validation: [liveProject, "Require routing.approve and a current project revision.", "Validate each scheduled activity, compatible unit, remaining quantity, gate, location, instructions and distribution."],
    evidence: "Reviewed route portions and current allocation revision.", affectedEntities: ["op_bulk_routing_batches", "op_bulk_routing_portions"],
    output: "Published batch, revision and Gate visibility.", confirmation: "explicit",
    errorBehavior: "Refresh stale revisions and reject inconsistent or out-of-scope allocations.", audit: "Published bulk routing audit with actor, project, batch and revision context.", implementation: rpc("publish_bulk_routing_batch"),
  },
  publish_site_instructions: {
    id: "publish_site_instructions", purpose: "Publish or revise approved unloading directions for a scheduled load.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "load_id", "gate", "unloading_location", "marshal_instructions", "site_contact", "confirmed", "expected_routing_version"],
    optionalFields: [],
    validation: [liveProject, "Require routing.approve, the same-project load and the currently expected version."],
    evidence: "Reviewed operational instructions for the marshal.", affectedEntities: ["op_loads", "op_routing_versions"], output: "Published route version for Gate.", confirmation: "explicit",
    errorBehavior: "Ask for missing routing fields or refresh after a stale revision.", audit: "approve_load or revise_load_routing with version and load ID.",
    implementation: rpc("record_project_operation", "approve_load", ["authenticated"], [{ name: "record_project_operation", operation: "revise_load_routing" }]),
  },
  record_gate_allocation_use: {
    id: "record_gate_allocation_use", purpose: "Apply a confirmed vehicle observation to a published allocation portion.", roles: gate, scope: "project",
    requiredFields: ["project_id", "visit_id", "event_id"],
    optionalFields: ["portion_id", "observed_quantity", "observed_unit", "actual_location", "count_vehicle"],
    validation: [liveProject, "Require a saved same-project visit and an eligible published portion.", "Check the unit, remaining balance and sequential priority before consuming."],
    evidence: "Confirmed Gate visit and actual observation or explicit vehicle-count selection.", affectedEntities: ["op_bulk_routing_uses", "op_bulk_routing_portions"],
    output: "Recorded usage and remaining capacity.", confirmation: "explicit",
    errorBehavior: "Keep allocation capacity unchanged on an ineligible route or excessive quantity.", audit: "Gate allocation usage audit with project, visit and portion reference.", implementation: rpc("record_gate_bulk_allocation_use"),
  },
  record_vehicle_arrival: {
    id: "record_vehicle_arrival", purpose: "Record an expected or unexpected operational vehicle arriving at the gate.", roles: gate, scope: "project",
    requiredFields: ["project_id", "vehicle_plate", "gate", "purpose", "evidence_choice"],
    optionalFields: ["load_id", "additional_load_ids", "arrived_at", "driver_name", "supplier", "direction", "vehicle_description", "observed_quantity", "observed_unit", "notes", "vehicle_photos", "equipment_identification_photos", "evidence_exception_reason"],
    validation: [liveProject, "Require a manually entered registration and an eligible same-project scheduled load when linked.", "Check arrival time and observed quantity when supplied."],
    evidence: "Vehicle photo and equipment identification photo when applicable, or an explicit exception reason. The existing server stages verified files through stage_gate_evidence.",
    affectedEntities: ["op_visits", "op_visit_loads", "op_equipment_movements", "operational evidence"],
    output: "Saved visit ID and evidence status.", confirmation: "explicit",
    errorBehavior: "Ask for a plate, eligible activity or evidence. Failed photo preparation leaves the arrival unrecorded.",
    audit: "record_gate_arrival identifies actor, project and visit.", implementation: rpc("write_gate_equipment", "record_gate_arrival"),
  },
  record_vehicle_departure: {
    id: "record_vehicle_departure", purpose: "Close one open operational vehicle visit.", roles: gate, scope: "project",
    requiredFields: ["project_id", "visit_id"], optionalFields: ["departed_at", "departure_gate", "departure_notes", "equipment_identification_photos", "evidence_exception_reason"],
    validation: [liveProject, "Resolve an open same-project visit and a departure time on or after arrival.", "Resolve outstanding equipment identification before closure."],
    evidence: "Open visit and available linked equipment proof, additional identification photos or an explicit exception.",
    affectedEntities: ["op_visits", "op_equipment_movements", "operational evidence"], output: "Closed visit ID, departure and turnaround.", confirmation: "explicit",
    errorBehavior: "Ask which visit to close, report an already departed vehicle or prompt for outstanding evidence.",
    audit: "record_gate_departure identifies actor, project and visit.", implementation: rpc("write_gate_equipment", "record_gate_departure"),
  },
  register_equipment: {
    id: "register_equipment", purpose: "Register an identifiable equipment asset against a project.", roles: ["company_admin", "site_manager", "procurement"], scope: "project",
    requiredFields: ["project_id", "asset_reference", "equipment_name"], optionalFields: ["serial_number", "fleet_number", "hire_reference", "delivery_note_reference", "site_location", "order_id", "supplier", "hired", "notes"],
    validation: [liveProject, "Check a valid asset reference and any linked same-project order."], evidence: "Asset identification and any referenced order or hire record.",
    affectedEntities: ["op_equipment_assets"], output: "Registered equipment asset ID.", confirmation: "explicit",
    errorBehavior: "Ask for identity fields, handle duplicate references or reject an out-of-scope order.", audit: "register_equipment with equipment asset ID.",
    implementation: rpc("write_gate_equipment", "register_equipment"),
  },
  record_equipment_arrival: {
    id: "record_equipment_arrival", purpose: "Record a plant delivery and link identifiable equipment to the vehicle visit.", roles: gate, scope: "project",
    requiredFields: ["project_id", "vehicle_plate", "gate", "equipment_ids", "evidence_choice"],
    optionalFields: ["load_id", "arrived_at", "notes", "vehicle_photos", "equipment_identification_photos", "evidence_exception_reason"],
    validation: [liveProject, "Use the plant-delivery purpose and linked equipment from the same project.", "Validate manual registration and identification evidence."],
    evidence: "Vehicle and tagged equipment photo evidence or a recorded exception.", affectedEntities: ["op_visits", "op_equipment_movements", "operational evidence"],
    output: "Vehicle visit and linked physical equipment arrival.", confirmation: "explicit", errorBehavior: "Ask for the asset reference, activity or missing evidence.",
    audit: "record_gate_arrival with vehicle visit ID and actor details on linked movements.", implementation: rpc("write_gate_equipment", "record_gate_arrival"),
  },
  record_equipment_collection: {
    id: "record_equipment_collection", purpose: "Complete a plant collection when the linked vehicle leaves site.", roles: gate, scope: "project",
    requiredFields: ["project_id", "visit_id"], optionalFields: ["departed_at", "departure_gate", "equipment_identification_photos", "evidence_exception_reason"],
    validation: [liveProject, "Require an open collection visit with the matching assets linked.", "Verify outstanding per-asset identification evidence or an explicit exception."],
    evidence: "Linked collection and identification evidence from this visit.", affectedEntities: ["op_visits", "op_equipment_movements"],
    output: "Completed departure and physical collection status.", confirmation: "explicit",
    errorBehavior: "Ask for the correct collection visit or missing asset evidence.", audit: "record_gate_departure with a vehicle visit ID linked to the equipment movement.",
    implementation: rpc("write_gate_equipment", "record_gate_departure"),
  },
  request_off_hire: {
    id: "request_off_hire", purpose: "Record an off-hire request for delivered hired equipment.", roles: ["company_admin", "site_manager", "procurement"], scope: "project",
    requiredFields: ["project_id", "asset_id"], optionalFields: ["occurred_at"], validation: [liveProject, "Require a same-project hire asset with a completed delivery and no prior request."],
    evidence: "Equipment hire and physical delivery records.", affectedEntities: ["op_equipment_assets"], output: "Off-hire request timestamp and actor.", confirmation: "explicit",
    errorBehavior: "Reject non-hired, undelivered or already requested assets.", audit: "off_hire_equipment with equipment asset ID.", implementation: rpc("write_gate_equipment", "off_hire_equipment"),
  },
  confirm_off_hire: {
    id: "confirm_off_hire", purpose: "Record the effective time of an existing off-hire request.", roles: ["company_admin", "site_manager", "procurement"], scope: "project",
    requiredFields: ["project_id", "asset_id"], optionalFields: ["occurred_at"], validation: [liveProject, "Require an existing request and an effective time on or after the request."],
    evidence: "Existing off-hire request and supplied effective time.", affectedEntities: ["op_equipment_assets"], output: "Effective off-hire time and actor.", confirmation: "explicit",
    errorBehavior: "Ask for an eligible request or valid effective time.", audit: "confirm_off_hire_effective with equipment asset ID.", implementation: rpc("write_gate_equipment", "confirm_off_hire_effective"),
  },
  schedule_equipment_collection: {
    id: "schedule_equipment_collection", purpose: "Set an expected equipment collection date for an asset.", roles: ["company_admin", "site_manager", "procurement"], scope: "project",
    requiredFields: ["project_id", "asset_id", "collection_date_or_published_load"], optionalFields: [],
    validation: [liveProject, "Require an eligible asset and a date or published same-project collection load."],
    evidence: "Equipment asset and expected date or published collection.", affectedEntities: ["op_equipment_assets", "op_loads"],
    output: "Asset with the expected collection date and linked load where applicable.", confirmation: "explicit",
    errorBehavior: "Reject already linked collections or invalid dates and loads.", audit: "schedule_equipment_collection with equipment asset ID.",
    implementation: rpc("write_gate_equipment", "schedule_equipment_collection"),
  },
  record_equipment_damage_or_repair: {
    id: "record_equipment_damage_or_repair", purpose: "Record a damage, repair or service event against equipment.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "asset_id", "event_type", "description"], optionalFields: ["service_visit_id", "outcome", "occurred_at"],
    validation: [liveProject, "Require a same-project asset and an appropriate service visit when a repair or service visit is linked.", "Check the event time."],
    evidence: "Equipment record, observed event details and optional service visit.", affectedEntities: ["op_equipment_events", "op_equipment_assets"],
    output: "Equipment event attached to the asset.", confirmation: "explicit", errorBehavior: "Ask for the event details or reject an invalid asset or visit.",
    audit: "record_equipment_event with equipment asset ID.", implementation: rpc("write_gate_equipment", "record_equipment_event"),
  },
  register_visitor: {
    id: "register_visitor", purpose: "Check in a visitor to the separate visitor register.", roles: gate, scope: "project",
    requiredFields: ["project_id", "visit_submission_id", "visitor_name", "visit_purpose"], optionalFields: ["organisation", "person_visiting", "vehicle_registration"],
    validation: [liveProject, "Require name and purpose, validate optional registration, and reuse an exact submission ID retry."],
    evidence: "Authorised visitor registration details.", affectedEntities: ["project_visitor_visits"], output: "Visitor visit ID and server-recorded arrival.", confirmation: "explicit",
    errorBehavior: "Ask for missing visitor details or reject unauthorised and conflicting submissions.", audit: "visitor_arrival with actor and visit ID.",
    implementation: rpc("record_project_visitor", "arrival"),
  },
  check_out_visitor: {
    id: "check_out_visitor", purpose: "Record the departure of a checked-in visitor.", roles: gate, scope: "project",
    requiredFields: ["project_id", "visitor_visit_id"], optionalFields: [],
    validation: [liveProject, "Resolve an open visitor in this project. An exact retry reuses the recorded checkout."],
    evidence: "Open same-project visitor record.", affectedEntities: ["project_visitor_visits"], output: "Visitor visit ID and recorded departure.", confirmation: "explicit",
    errorBehavior: "Ask which visitor to check out or report that the record is unavailable.", audit: "visitor_departure with actor and visit ID.",
    implementation: rpc("record_project_visitor", "departure"),
  },
  retrieve_visitor_totals: {
    id: "retrieve_visitor_totals", purpose: "Provide aggregate visitor counts within an authorised project.", roles: ["traffic_marshal", "company_admin", "site_manager", "supervisor"], scope: "project",
    requiredFields: ["project_id"], optionalFields: ["date_range", "status"], validation: ["Apply the visitor read policy.", "Select only aggregate totals for conversational results."],
    evidence: "Scoped visitor register.", affectedEntities: ["project_visitor_visits"], output: "Visitor totals and source name.", confirmation: "none",
    errorBehavior: "Use a scoped or unavailable result and keep individual personal details in the dedicated authorised register.", audit: readAudit,
    implementation: read("project_visitor_visits"),
  },
  record_goods_receipt: {
    id: "record_goods_receipt", purpose: "Record delivered, accepted, rejected and short quantities against a linked activity.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "vehicle_visit_id", "receipt_reference", "delivered_quantity", "accepted_quantity", "rejected_quantity"],
    optionalFields: ["load_id", "damage", "evidence_reference", "exception_note"],
    validation: [liveProject, "Require receipts.approve and a same-project visit and load selection.", "Validate quantity arithmetic and uniqueness of the receipt per linked activity."],
    evidence: "Vehicle visit, scheduled line, confirmed quantities and supporting reference where available.",
    affectedEntities: ["op_receipts"], output: "Receipt ID with accepted quantity, shortage and damage record.", confirmation: "explicit",
    errorBehavior: "Ask for missing quantities, the specific activity or evidence and reject inconsistent quantities.", audit: "record_receipt with receipt and project IDs.",
    implementation: rpc("record_project_operation", "record_receipt"),
  },
  record_supplier_invoice: {
    id: "record_supplier_invoice", purpose: "Record an invoice document linked to one or more approved receipt lines.", roles: finance, scope: "project",
    requiredFields: ["project_id", "submission_key", "invoice_reference", "invoice_date", "lines"],
    optionalFields: ["line_equipment_asset_id", "line_repair_event_id"], validation: [liveProject, "Each line needs a distinct approved receipt, quantity, and unit rate in pence.", "Validate any asset or repair references and reject duplicate references."],
    evidence: "Supplier invoice, approved receipt and order for each line.", affectedEntities: ["op_invoice_documents", "op_invoice_document_lines"], output: "Invoice document ID, recorded amount and receipt-linked variance.", confirmation: "explicit",
    errorBehavior: "Ask for any missing line value or approved source and report a duplicate reference.", audit: "invoice_document_recorded with project, actor and invoice ID.",
    implementation: rpc("record_invoice_document"),
  },
  reconcile_invoice: {
    id: "reconcile_invoice", purpose: "Record a supported decision for an unmatched invoice record or grouped document line.", roles: finance, scope: "project",
    requiredFields: ["project_id", "invoice_id", "decision", "details"], optionalFields: ["credit_pence"],
    validation: [liveProject, "Compare ordered, accepted and invoiced values and require a supported resolution with any required credit amount.", "Grouped supplier documents reconcile through their underlying individual invoice lines."],
    evidence: "Invoice, approved receipt, order and agreed discrepancy outcome.", affectedEntities: ["op_invoices", "op_invoice_resolutions"],
    output: "Recorded resolution with links to source records.", confirmation: "explicit",
    errorBehavior: "Ask for missing sources, decision, credit amount or a supported invoice type.", audit: "resolve_invoice with the invoice resolution entity.",
    implementation: rpc("record_project_operation", "resolve_invoice"),
  },
  record_payment: {
    id: "record_payment", purpose: "Record a supplier payment in the invoice ledger.", roles: ["company_admin", "finance"], scope: "project",
    requiredFields: ["project_id", "invoice_or_document_id", "submission_key", "amount_pence", "paid_on", "payment_reference"],
    optionalFields: [],
    validation: [liveProject, "Choose the document or legacy-invoice writer. Validate a positive amount within outstanding balance, payment date and submission idempotency."],
    evidence: "Recorded bank or payment reference and the scoped outstanding invoice.", affectedEntities: ["op_invoice_payments", "op_invoice_document_lines"],
    output: "Payment ledger entry and updated paid/outstanding balance.", confirmation: "explicit",
    errorBehavior: "Reject duplicate submissions, invalid dates and amounts above the outstanding balance.", audit: "Invoice payment audit with actor, invoice and payment record IDs.",
    implementation: rpc("record_invoice_document_payment", undefined, ["authenticated"], [{ name: "record_invoice_payment" }]),
  },
  generate_financial_report: {
    id: "generate_financial_report", purpose: "Prepare a financial snapshot or available CSV export from authorised recorded sources.", roles: financialReaders,
    scope: "assigned-projects", requiredFields: ["report_type", "authorised_project_scope"], optionalFields: ["date_range", "supplier", "export_format"],
    validation: ["Limit project and time ranges to those supported by the selected sources and role.", "Separate ordered, received, invoiced, paid and outstanding measures."],
    evidence: "Scoped purchase orders, approved receipts, invoices, payment ledger and equipment sources.", affectedEntities: ["Finance report views"],
    output: "Source-linked report totals, coverage and supported export link.", confirmation: "none",
    errorBehavior: "Show missing source data as unavailable and ask for a supported scope or report type.", audit: readAudit,
    implementation: read("finance_project_directory", "finance_cost_breakdown", "finance_order_balances", "finance_active_hire_balances", "authorised CSV routes"),
  },
  retrieve_supplier_performance: {
    id: "retrieve_supplier_performance", purpose: "Read recorded equipment collection performance grouped by supplier.", roles: ["company_admin", "site_manager", "supervisor", "commercial"], scope: "project",
    requiredFields: ["project_id"], optionalFields: ["supplier"], validation: ["Check project report permissions and the supplier grouping.", "Distinguish observed, compared and missing interval data."],
    evidence: "Recorded collection movements and off-hire milestones.", affectedEntities: ["op_supplier_collection_performance"],
    output: "Collected, awaiting and late counts with observed collection intervals.", confirmation: "none",
    errorBehavior: "Show unavailable metrics when expected dates or matching records are absent.", audit: readAudit,
    implementation: read("op_supplier_collection_performance", "project reports"),
  },
  export_project_records: {
    id: "export_project_records", purpose: "Open the authorised CSV download for one project and record type.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id", "record_type"], optionalFields: [],
    validation: ["Use the existing export route and its record-specific permission checks. Do not return file bodies to an external model."],
    evidence: "Authorised project resource with an active export route.", affectedEntities: ["project operations exports"],
    output: "Authenticated download link for the requested resource.", confirmation: "none",
    errorBehavior: sourceDenied, audit: "Authenticated read under the export route’s resource policy.",
    implementation: { kind: "application", entry: "Project resource, Gate or equipment CSV route" },
  },
  retrieve_company_billing: {
    id: "retrieve_company_billing", purpose: "Read one registered company’s bill, subscriptions and recorded billing history.", roles: admins, scope: "company",
    requiredFields: ["company_id"], optionalFields: ["project_id"], validation: ["Require company-administrator access and use the selected company’s stored subscription records."],
    evidence: "Scoped subscription, billing review and billing history records.", affectedEntities: ["subscriptions", "subscription_billing_records", "billing_review_requests"],
    output: "Company monthly bill, project status and recorded payment or invoice history.", confirmation: "none",
    errorBehavior: "Show missing payment or subscription records as unavailable or empty.", audit: readAudit,
    implementation: read("company_monthly_bill", "subscriptions", "subscription_billing_records", "billing_review_requests"),
  },
  request_subscription_renewal: {
    id: "request_subscription_renewal", purpose: "Send a project renewal request to the platform review queue.", roles: admins, scope: "company",
    requiredFields: ["company_id", "project_id"], optionalFields: [],
    validation: ["Require company ownership, an eligible subscription and the renewal request type.", "Check for an existing pending request."],
    evidence: "Project subscription and current billing state.", affectedEntities: ["billing_review_requests", "notifications"],
    output: "Pending renewal review request.", confirmation: "explicit",
    errorBehavior: "Report an ineligible subscription or an existing pending request.", audit: "Company billing review requested with project, actor and request type.",
    implementation: rpc("request_company_billing_review", "renewal"),
  },
  request_subscription_cancellation: {
    id: "request_subscription_cancellation", purpose: "Send a project cancellation request to the platform review queue.", roles: admins, scope: "company",
    requiredFields: ["company_id", "project_id"], optionalFields: [],
    validation: ["Require company ownership, a cancellable subscription and the cancellation request type.", "Check for pending or already scheduled cancellation."],
    evidence: "Project subscription and current billing state.", affectedEntities: ["billing_review_requests", "notifications"],
    output: "Pending cancellation review request.", confirmation: "explicit",
    errorBehavior: "Report a duplicate, expired or otherwise ineligible subscription request.", audit: "Company billing review requested with project, actor and request type.",
    implementation: rpc("request_company_billing_review", "cancellation"),
  },
  review_billing_request: {
    id: "review_billing_request", purpose: "Mark a requested renewal or cancellation reviewed in the platform workspace.", roles: owner, scope: "platform",
    requiredFields: ["request_id"], optionalFields: [], validation: ["Require a platform owner and a pending billing review request."],
    evidence: "Company/project billing request record.", affectedEntities: ["billing_review_requests"], output: "Recorded review status.", confirmation: "explicit",
    errorBehavior: "Report a missing or previously reviewed request.", audit: "Billing review audit with actor and request ID.", implementation: rpc("review_company_billing_request"),
  },
  activate_development_subscription: {
    id: "activate_development_subscription", purpose: "Activate a project entitlement in the controlled development environment.", roles: admins, scope: "project",
    requiredFields: ["project_id"], optionalFields: [], validation: ["Require the database’s development billing opt-in, eligible project and authorised billing actor.", "Apply only the demo subscription provider."],
    evidence: "Approved active project and development billing settings.", affectedEntities: ["subscriptions", "notifications"],
    output: "Development subscription and entitlement period.", confirmation: "explicit",
    errorBehavior: "Return disabled or ineligible if the operator setting or provider state prevents activation.", audit: "demo_subscription_activated with project and subscription ID.",
    implementation: rpc("activate_demo_subscription"),
  },
  retrieve_subscription_metrics: {
    id: "retrieve_subscription_metrics", purpose: "Read subscription business metrics in the private platform workspace.", roles: owner, scope: "platform",
    requiredFields: [], optionalFields: ["as_of", "company_id"], validation: ["Require the verified platform-owner session.", "Evaluate the current eligibility of recorded live subscriptions and aggregate by currency."],
    evidence: "Company and subscription registry rows and current billing periods.", affectedEntities: ["companies", "subscriptions"],
    output: "Registered company and active subscription counts, and recorded monthly subscription value when available.", confirmation: "none",
    errorBehavior: "Show empty or unavailable results if the underlying metrics query fails or source values are absent.", audit: readAudit,
    implementation: read("companies registry", "subscriptions", "platform_project_directory"),
  },
  retrieve_owner_leads: {
    id: "retrieve_owner_leads", purpose: "List contact and demo enquiries for the platform owner.", roles: owner, scope: "platform",
    requiredFields: [], optionalFields: ["stage", "lead_type"], validation: ["Require the verified platform-owner session and valid enquiry filters."],
    evidence: "Website lead records.", affectedEntities: ["website_leads"], output: "Scoped lead list and current stage.", confirmation: "none",
    errorBehavior: sourceDenied, audit: readAudit, implementation: read("website_leads", "private owner leads workspace"),
  },
  update_website_lead_stage: {
    id: "update_website_lead_stage", purpose: "Update the follow-up stage of a website enquiry.", roles: owner, scope: "platform",
    requiredFields: ["lead_id", "new_stage"], optionalFields: [], validation: ["Require a verified platform owner, a valid visible lead and a supported stage transition."],
    evidence: "Website enquiry and explicit owner decision.", affectedEntities: ["website_leads"], output: "Updated lead stage.", confirmation: "explicit",
    errorBehavior: "Ask for the lead or a valid stage when missing.", audit: "Lead stage change audit identifies the actor and affected lead.",
    implementation: rpc("update_website_lead_stage"),
  },
  save_website_pricing: {
    id: "save_website_pricing", purpose: "Record the platform owner’s public pricing publication selection.", roles: owner, scope: "platform",
    requiredFields: ["published"], optionalFields: ["amount_minor"], validation: ["Require a verified platform owner and a valid amount when publishing pricing."],
    evidence: "Explicit platform owner pricing decision.", affectedEntities: ["website_pricing"], output: "Updated price and publication setting.", confirmation: "explicit",
    errorBehavior: "Ask for missing or invalid publishable price information.", audit: "Website pricing change audit with owner and publication state.",
    implementation: rpc("save_website_pricing"),
  },
  mark_notification_read: {
    id: "mark_notification_read", purpose: "Mark one accessible application notification read.", roles: ["verified_user", "platform_owner"], scope: "own-account",
    requiredFields: ["notification_id"], optionalFields: [], validation: ["Apply recipient and scope checks for personal, company and platform notifications."],
    evidence: "Visible notification ID.", affectedEntities: ["notifications"], output: "Notification read state.", confirmation: "explicit",
    errorBehavior: sourceDenied, audit: "Read timestamp on the accessible notification.", implementation: rpc("mark_notification_read"),
  },
  retrieve_audit_history: {
    id: "retrieve_audit_history", purpose: "Read the current account’s visible recorded activity.", roles: ["verified_user", "platform_owner"], scope: "own-account",
    requiredFields: [], optionalFields: ["date_range", "entity_type"], validation: ["Use the current actor and audit-log RLS to return only permitted identifiers and summaries."],
    evidence: "Actor-scoped audit records.", affectedEntities: ["audit_logs"], output: "Time, action and accessible record references.", confirmation: "none",
    errorBehavior: "Show an empty history or scope denial when relevant audit records are unavailable.", audit: readAudit, implementation: read("audit_logs", "profile activity"),
  },
  add_purchase_order_line: {
    id: "add_purchase_order_line", purpose: "Add a line to an order before any activity is scheduled.", roles: procurement, scope: "project",
    requiredFields: ["project_id", "order_id", "material", "quantity", "unit", "unit_price"], optionalFields: ["specification"],
    validation: [liveProject, "Lock the same-project order and reject new lines after scheduling has started.", "Validate quantity precision and unit rate."],
    evidence: "Existing order and supplier line details.", affectedEntities: ["op_order_items"], output: "New order-line ID.", confirmation: "explicit",
    errorBehavior: "Refresh the order or ask for missing line values.", audit: "add_order_item with order-line and project IDs.",
    implementation: rpc("record_project_operation", "add_order_item"),
  },
  retrieve_procurement_orders: {
    id: "retrieve_procurement_orders", purpose: "Read authorised orders, scheduled activities, supplier references and receipt-based balances.", roles: procurement, scope: "project",
    requiredFields: ["project_id"], optionalFields: ["order_reference", "supplier", "date_range"],
    validation: ["Limit to the assigned project and approved receipt evidence. Preserve units and separate an absent recorded receipt from a verified zero."],
    evidence: "Purchase orders, scheduled loads and approved receipts.", affectedEntities: ["op_orders", "op_loads", "op_receipts"],
    output: "Ordered, scheduled and approved received quantities with source references.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("procurement workspace", "op_orders", "op_loads", "op_receipts"),
  },
  retrieve_gate_visits: {
    id: "retrieve_gate_visits", purpose: "Read Gate vehicle movements, open visits and evidence exceptions.", roles: [...gate, ...siteTeam], scope: "project",
    requiredFields: ["project_id"], optionalFields: ["date_range", "visit_reference", "status"],
    validation: ["Use the Gate-safe fields for this project. Keep the separate visitor register and commercial prices outside this projection."],
    evidence: "Vehicle visits, approval snapshots and evidence status.", affectedEntities: ["op_visits", "op_visit_loads"],
    output: "Scoped movements and fixed references without evidence files.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("Gate workspace", "op_visits", "op_visit_loads"),
  },
  publish_unexpected_vehicle_instructions: {
    id: "publish_unexpected_vehicle_instructions", purpose: "Publish directions for an open unexpected Gate visit.", roles: siteTeam, scope: "project",
    requiredFields: ["project_id", "visit_id", "destination", "marshal_instructions"], optionalFields: ["site_contact"],
    validation: [liveProject, "Require routing.approve, an open same-project unexpected visit and complete directions. Existing approval cannot be overwritten."],
    evidence: "Open visit and reviewed instructions.", affectedEntities: ["op_visits"], output: "Published Gate instructions on the visit.", confirmation: "explicit",
    errorBehavior: "Ask for the visit and directions or report that the visit is no longer eligible.", audit: "approve_gate_routing with visit ID and actor.",
    implementation: rpc("write_gate_equipment", "approve_gate_routing"),
  },
  match_vehicle_to_activities: {
    id: "match_vehicle_to_activities", purpose: "Link one open Gate visit to its approved scheduled activities.", roles: ["company_admin", "site_manager", "traffic_marshal"], scope: "project",
    requiredFields: ["project_id", "visit_id", "load_ids"], optionalFields: [],
    validation: [liveProject, "Require an open visit and approved same-project lines with compatible purpose and Gate. Preserve accepted history and unique load matching."],
    evidence: "Open visit and selected approved activities.", affectedEntities: ["op_visits", "op_visit_loads"],
    output: "Updated linked activities.", confirmation: "explicit", errorBehavior: "Explain missing, already used or incompatible activity selections.",
    audit: "match_visit_loads with the affected vehicle visit.", implementation: rpc("write_gate_equipment", "match_visit_loads"),
  },
  link_equipment_to_visit: {
    id: "link_equipment_to_visit", purpose: "Attach identified assets to an open equipment delivery or collection.", roles: ["company_admin", "site_manager", "traffic_marshal"], scope: "project",
    requiredFields: ["project_id", "visit_id", "asset_ids"], optionalFields: ["equipment_identification_photos", "evidence_exception_reason"],
    validation: [liveProject, "Validate visit and assets in the same project, eligible movement and chronological delivery-to-collection history."],
    evidence: "Identified assets and their checked identification evidence or an explicitly recorded exception.",
    affectedEntities: ["op_equipment_movements", "operational evidence"], output: "Linked assets and evidence status.", confirmation: "explicit",
    errorBehavior: "Show missing identification, ineligible activity or an existing movement.", audit: "attach_equipment with visit ID and actor.",
    implementation: rpc("write_gate_equipment", "attach_equipment"),
  },
  update_equipment_details: {
    id: "update_equipment_details", purpose: "Update the identifying details for an existing asset.", roles: ["company_admin", "site_manager", "procurement"], scope: "project",
    requiredFields: ["project_id", "asset_id", "equipment_name"], optionalFields: ["serial_number", "fleet_number", "hire_reference", "delivery_note_reference", "site_location", "order_id", "supplier_name", "notes"],
    validation: [liveProject, "Validate same-project asset and purchase order where supplied. Preserve physical movement history."],
    evidence: "Current asset and verified identifying details.", affectedEntities: ["op_equipment_assets"], output: "Updated equipment details.", confirmation: "explicit",
    errorBehavior: "Ask for the asset or report an ineligible order or identifier.", audit: "update_equipment_details with asset ID.",
    implementation: rpc("write_gate_equipment", "update_equipment_details"),
  },
  attach_operational_evidence: {
    id: "attach_operational_evidence", purpose: "Save a photograph on an eligible existing visit or equipment record using the private upload form.",
    roles: [...siteTeam, ...gate, ...procurement], scope: "project",
    requiredFields: ["project_id", "record_type", "record_id", "photo"], optionalFields: [],
    validation: [liveProject, "Apply record-specific attachment permissions. Procurement can attach to equipment only.",
      "Verify filename and file content, reject unsupported or excessive files, and use the private Storage policy."],
    evidence: "Same-project record and human-selected photo.", affectedEntities: ["private operational evidence Storage"],
    output: "Authenticated attachment reference for the operational record.", confirmation: "explicit",
    errorBehavior: "Keep any failed upload out of the record and show a retry.", audit: "Authenticated Storage uploader and timestamp.",
    implementation: { kind: "application", entry: "EvidencePanel private Storage upload" },
  },
  retrieve_equipment_lifecycle: {
    id: "retrieve_equipment_lifecycle", purpose: "Read actual equipment movement, physical state, off-hire and collection status.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id"], optionalFields: ["asset_reference", "collection_status", "date_range"],
    validation: ["Use the authorised operational lifecycle projection. Keep financial terms in their separately authorised function."],
    evidence: "Equipment and Gate movement history.", affectedEntities: ["op_equipment_lifecycle", "op_equipment_events"],
    output: "Physical state and separate lifecycle milestones.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("op_equipment_lifecycle", "op_equipment_events"),
  },
  retrieve_equipment_hire_terms: {
    id: "retrieve_equipment_hire_terms", purpose: "Read scoped hire terms, linked invoice references and supported cost estimates.",
    roles: ["company_admin", "procurement", "finance", "commercial"], scope: "project",
    requiredFields: ["project_id"], optionalFields: ["asset_reference", "hire_status"],
    validation: ["Use the authorised commercial equipment scope. Keep physical movements, contractual hire and any estimated charge distinct."],
    evidence: "Agreed hire terms and attributable invoice links.", affectedEntities: ["op_equipment_hires", "op_equipment_invoice_links"],
    output: "Permitted terms and estimates when their source inputs are present.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("op_equipment_hire_estimates", "op_equipment_invoice_links"),
  },
  save_equipment_hire_terms: {
    id: "save_equipment_hire_terms", purpose: "Record approved terms for one equipment hire.", roles: ["company_admin", "procurement", "finance"], scope: "project",
    requiredFields: ["project_id", "asset_id", "rate_period", "rate_pence", "billing_ends_on"],
    optionalFields: ["agreed_start_at", "minimum_periods", "usage_units", "usage_unit"],
    validation: [liveProject, "Require a same-project hired asset and valid rate and usage terms. Use the approved start or recorded delivery where applicable."],
    evidence: "Equipment record and agreed hire terms.", affectedEntities: ["op_equipment_hires"], output: "Saved terms and recalculated estimate with verified inputs.", confirmation: "explicit",
    errorBehavior: "Ask for missing terms or display unavailable charge when required usage is absent.", audit: "save_hire_terms with equipment asset ID.",
    implementation: rpc("write_gate_equipment", "save_hire_terms"),
  },
  link_equipment_invoice: {
    id: "link_equipment_invoice", purpose: "Associate an already recorded invoice line with a hired asset.", roles: ["company_admin", "finance"], scope: "project",
    requiredFields: ["project_id", "asset_id", "invoice_id"], optionalFields: [],
    validation: [liveProject, "Require the same project and match the purchase order when the asset has an order link. Record one association without changing the invoice."],
    evidence: "Existing asset and valid invoice line.", affectedEntities: ["op_equipment_invoice_links"], output: "Recorded asset-invoice link.", confirmation: "explicit",
    errorBehavior: "Ask for the matching invoice or report that the link is unavailable.", audit: "link_equipment_invoice with equipment asset ID.",
    implementation: rpc("write_gate_equipment", "link_equipment_invoice"),
  },
  retrieve_financial_reconciliation: {
    id: "retrieve_financial_reconciliation", purpose: "Read approved order, receipt, invoice and payment references for a match.", roles: financialReaders, scope: "project",
    requiredFields: ["project_id", "invoice_or_document_reference"], optionalFields: [],
    validation: ["Read a scoped, already recorded invoice and its approved source lines. Calculations and credit status come from the existing finance services."],
    evidence: "Approved goods receipts and invoice, resolution and payment records.", affectedEntities: ["op_invoices", "op_invoice_documents", "op_invoice_payments"],
    output: "Source-linked quantities, unit rates, discrepancies and verified balances.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("finance_invoice_balances", "finance_document_lines", "reconciliation workspace"),
  },
  record_standalone_invoice: {
    id: "record_standalone_invoice", purpose: "Record a standalone supplier invoice against exactly one approved receipt.", roles: finance, scope: "project",
    requiredFields: ["project_id", "receipt_id", "invoice_reference", "invoice_date", "quantity", "unit_price"], optionalFields: [],
    validation: [liveProject, "Require the same-project approved receipt, valid source quantity and rate, and a unique reference."],
    evidence: "Supplier invoice, approved receipt and price.", affectedEntities: ["op_invoices"], output: "Standalone invoice record and source variance.", confirmation: "explicit",
    errorBehavior: "Ask for missing receipt or invoice values or identify a duplicate.", audit: "record_invoice with invoice and project IDs.",
    implementation: rpc("record_project_operation", "record_invoice"),
  },
  retrieve_project_people: {
    id: "retrieve_project_people", purpose: "Review project assignments and a minimal invitation status for authorised management.", roles: projectManagers, scope: "project",
    requiredFields: ["project_id"], optionalFields: ["assigned_role", "assignment_status"],
    validation: ["Apply project directory scope and limit output to permitted project roles and assignment status. Keep invite tokens out of the projection."],
    evidence: "Authorised project directory and invitation status.", affectedEntities: ["project_memberships", "project_invitations"],
    output: "Scoped assignment and invitation metadata.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("project_people_directory", "authorised project invitation metadata"),
  },
  set_site_management_permissions: {
    id: "set_site_management_permissions", purpose: "Set routing approval and receipt approval permissions for an eligible Site Management member.", roles: admins, scope: "project",
    requiredFields: ["project_id", "membership_id", "allow_instructions", "allow_receipts"], optionalFields: [],
    validation: ["Require company administration in the selected project, an approved eligible membership and an explicit grant or removal for each permission."],
    evidence: "Current Site Management assignment and administrator's reviewed changes.", affectedEntities: ["site_management_permissions"],
    output: "Updated routing and receipt approval permissions.", confirmation: "explicit",
    errorBehavior: "Show an ineligible assignment or missing permission choices.", audit: "Site Management permission change with actor and membership.",
    implementation: rpc("set_site_management_permissions"),
  },
  set_employment_requirements: {
    id: "set_employment_requirements", purpose: "Configure the company’s declared employment requirement settings.", roles: admins, scope: "company",
    requiredFields: ["company_id", "required_kinds"], optionalFields: [],
    validation: ["Accept only supported requirement kinds in the authorised company. Document collection remains disabled by the current workflow."],
    evidence: "Reviewed requirement selection.", affectedEntities: ["employment_requirements"], output: "Updated company requirement settings.", confirmation: "explicit",
    errorBehavior: "Ask for valid requirement selections or show the company is unavailable.", audit: "Company employment requirement update.",
    implementation: rpc("set_employment_requirements"),
  },
  renew_development_subscription: {
    id: "renew_development_subscription", purpose: "Renew a development-only demo subscription for the current period.", roles: admins, scope: "project",
    requiredFields: ["project_id", "expected_period_end"], optionalFields: [],
    validation: ["Use the database development-billing switch, demo provider and the expected current period end."],
    evidence: "Current demo entitlement and confirmation in project management.", affectedEntities: ["subscriptions"], output: "Updated demo entitlement period.", confirmation: "explicit",
    errorBehavior: "Reject stale periods, disabled developer billing or live-provider subscriptions.", audit: "Demo subscription renewal audit.",
    implementation: rpc("renew_demo_subscription"),
  },
  end_development_subscription: {
    id: "end_development_subscription", purpose: "Schedule development subscription cancellation at its period end.", roles: admins, scope: "project",
    requiredFields: ["project_id"], optionalFields: [],
    validation: ["Use the demo-only setting and the existing period-end selection in project management. Real-provider cancellation remains a review request."],
    evidence: "Confirmed cancellation for an existing demo entitlement.", affectedEntities: ["subscriptions"], output: "Demo cancellation schedule.", confirmation: "explicit",
    errorBehavior: "Report unavailable demo billing or an ineligible transition.", audit: "Demo subscription cancellation audit.",
    implementation: rpc("end_demo_subscription"),
  },
  retrieve_scope_notifications: {
    id: "retrieve_scope_notifications", purpose: "List notifications visible to the signed-in recipient.", roles: ["verified_user", "platform_owner"], scope: "own-account",
    requiredFields: [], optionalFields: ["unread_only", "date_range"],
    validation: ["Apply notification RLS to personal, project, company and platform items."],
    evidence: "Authorised notification records.", affectedEntities: ["notifications", "project_operational_notices"],
    output: "Permitted alerts and source links.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("notifications", "project_operational_notices"),
  },
  retrieve_daily_activity: {
    id: "retrieve_daily_activity", purpose: "Read a signed-in actor’s own dated Daily Intelligence activity.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id", "report_date"], optionalFields: [],
    validation: ["Use personal report scope for the current user. Recheck membership and source field permissions before any cached read."],
    evidence: "Authorised recorded activity and report version.", affectedEntities: ["daily_intelligence_versions"], output: "Personal figures and supporting references.", confirmation: "none",
    errorBehavior: "Show no recorded activity or an unavailable dated report.", audit: readAudit,
    implementation: read("get_daily_intelligence", "daily_intelligence_version"),
  },
  retrieve_daily_project_report: {
    id: "retrieve_daily_project_report", purpose: "Read the dated project report available to the actor’s department.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id", "report_date"], optionalFields: [],
    validation: ["Limit project, role and date. Recheck the report projection’s source permissions, units and definition version."],
    evidence: "Dated project figures and authorised findings.", affectedEntities: ["daily_intelligence_versions"],
    output: "Metrics, verified findings, source references and relevant next steps.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("get_daily_intelligence", "daily_intelligence_version"),
  },
  retrieve_daily_company_report: {
    id: "retrieve_daily_company_report", purpose: "Read the company’s dated, authorised cross-project report.", roles: admins, scope: "company",
    requiredFields: ["company_id", "report_date"], optionalFields: [],
    validation: ["Require explicit company scope and administrator approval. For Ask, check company-wide AI access separately from project entitlement."],
    evidence: "Verified company and scoped project aggregates.", affectedEntities: ["daily_intelligence_versions"], output: "Dated company metrics and source coverage.", confirmation: "none",
    errorBehavior: "Show unavailable scope without exposing other tenants.", audit: readAudit,
    implementation: read("get_daily_intelligence", "daily_intelligence_version"),
  },
  retrieve_daily_platform_report: {
    id: "retrieve_daily_platform_report", purpose: "Read the dated platform administration report.", roles: owner, scope: "platform",
    requiredFields: ["report_date"], optionalFields: [],
    validation: ["Require the verified platform-owner session. Only aggregate platform metadata and diagnostics."],
    evidence: "Platform subscription, usage and diagnostic summaries.", affectedEntities: ["daily_intelligence_versions"],
    output: "Dated platform metrics and metadata-only findings.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("get_daily_intelligence", "daily_intelligence_version"),
  },
  save_daily_report_preferences: {
    id: "save_daily_report_preferences", purpose: "Save the user’s reporting cadence, local time and rule-alert preference.", roles: [...projectMembers, ...owner], scope: "own-account",
    requiredFields: ["cadence", "local_time", "timezone", "weekday", "month_day", "rule_alerts"], optionalFields: [],
    validation: ["Recheck the viewer’s report scope. Validate cadence and timezone, and allow end-of-shift only for personal scope."],
    evidence: "Reviewed preference and scoped report.", affectedEntities: ["daily_intelligence_schedules"],
    output: "Saved report preferences and next scheduled time.", confirmation: "explicit", errorBehavior: "Report an unavailable scope or invalid scheduling value.",
    audit: "Scoped preference record with actor and update timestamp.", implementation: rpc("save_daily_intelligence_schedule"),
  },
  prepare_daily_interpretation: {
    id: "prepare_daily_interpretation", purpose: "Prepare the currently supported deterministic interpretation draft for a verified report version.", roles: [...projectMembers, ...owner], scope: "own-account",
    requiredFields: ["report_date"], optionalFields: [],
    validation: ["Recheck report and applicable AI entitlement. Use the current authorised report version and draft cache."],
    evidence: "Calculated report, current scope and version fingerprint.", affectedEntities: ["daily_intelligence_versions", "daily_intelligence_interpretations"],
    output: "Existing or newly prepared labelled interpretation draft.", confirmation: "explicit",
    errorBehavior: "Show the Core report if interpretation is unavailable.", audit: "Draft tied to the authorised report version.",
    implementation: rpc("daily_intelligence_version"),
  },
  acknowledge_daily_operational_alert: {
    id: "acknowledge_daily_operational_alert", purpose: "Acknowledge a visible rule-based Daily Intelligence alert.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id", "alert_id"], optionalFields: [],
    validation: ["Require an alert visible to this actor and the same project. Apply the checked acknowledgement service."],
    evidence: "Visible alert and backing operational reference.", affectedEntities: ["daily_intelligence_alerts"],
    output: "Recorded alert acknowledgement.", confirmation: "explicit", errorBehavior: sourceDenied,
    audit: "Alert acknowledgement state tracked per actor.", implementation: rpc("acknowledge_daily_intelligence_alert"),
  },
  update_ai_entitlement_access: {
    id: "update_ai_entitlement_access", purpose: "Enable or disable an existing funded AI entitlement in the company.", roles: admins, scope: "company",
    requiredFields: ["company_id", "enabled"], optionalFields: ["project_id"],
    validation: ["Require company administration and an existing funded entitlement for the exact scope. Do not purchase a plan or alter a payment method."],
    evidence: "Current AI entitlement and reviewed access change.", affectedEntities: ["ai_entitlements"],
    output: "Updated funded AI access state.", confirmation: "explicit", errorBehavior: "Show that funded access is unavailable for the selected scope.",
    audit: "ai_scope_access_updated with actor and entitlement.", implementation: rpc("update_ai_scope_access"),
  },
  update_employee_ai_access: {
    id: "update_employee_ai_access", purpose: "Change an eligible employee’s AI access and optional monthly limit in the authorised scope.", roles: admins, scope: "company",
    requiredFields: ["company_id", "employee_id", "enabled"], optionalFields: ["project_id", "calendar_month_message_limit"],
    validation: ["Require company administration and an eligible employee assignment. Existing company and project policies still apply."],
    evidence: "Current employee assignment, selected scope and reviewed access terms.", affectedEntities: ["ai_employee_access"],
    output: "Updated employee access and optional limit.", confirmation: "explicit", errorBehavior: "Report an unavailable employee or invalid limit.",
    audit: "ai_employee_access_updated with actor and scoped employee ID.", implementation: rpc("update_ai_employee_access"),
  },
  retrieve_own_ai_usage: {
    id: "retrieve_own_ai_usage", purpose: "Summarise the signed-in user’s own AI activity and applicable allowance.", roles: projectMembers, scope: "project",
    requiredFields: ["project_id"], optionalFields: [],
    validation: ["Use the actor and the assigned project. Keep provider costs and margins outside employee usage."],
    evidence: "Actor-scoped usage ledger and allowance windows.", affectedEntities: ["ai_allowance_windows", "AI usage ledger"],
    output: "Messages, actions and available allowance.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("my_ai_usage"),
  },
  retrieve_company_ai_usage: {
    id: "retrieve_company_ai_usage", purpose: "Summarise usage and allowances authorised for this company.", roles: admins, scope: "company",
    requiredFields: ["company_id"], optionalFields: ["project_id", "date_range"],
    validation: ["Require company administration and exact project membership for an optional project selection. Keep platform API cost confidential."],
    evidence: "Authorised company usage aggregates and commercial allowances.", affectedEntities: ["AI usage ledger", "ai_allowance_windows"],
    output: "Company or project activity and funded allowances.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("company_ai_usage"),
  },
  retrieve_platform_ai_usage: {
    id: "retrieve_platform_ai_usage", purpose: "Summarise platform AI usage and recorded provider costs.", roles: owner, scope: "platform",
    requiredFields: ["date_range"], optionalFields: ["company_id", "project_id"],
    validation: ["Require the verified owner and report only authorised platform aggregates. Preserve the distinction between simulated, estimated and reconciled costs."],
    evidence: "Platform usage events and scoped cost records where recorded.", affectedEntities: ["AI provider request and cost records"],
    output: "Aggregated requests, tokens, media units and costs with stated coverage.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("platform_ai_usage"),
  },
  retrieve_ai_security_diagnostics: {
    id: "retrieve_ai_security_diagnostics", purpose: "Review platform AI security events as redacted diagnostic metadata.", roles: owner, scope: "platform",
    requiredFields: [], optionalFields: ["company_id", "project_id", "limit"],
    validation: ["Require verified platform ownership. Return only supported diagnostic metadata and redacted summaries."],
    evidence: "Scoped security and function events.", affectedEntities: ["AI diagnostic events"],
    output: "Redacted events without raw customer conversations.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("platform_ai_diagnostics"),
  },
  request_restricted_ai_investigation: {
    id: "request_restricted_ai_investigation", purpose: "Request audited time-bound access to a specifically scoped conversation investigation.", roles: owner, scope: "platform",
    requiredFields: ["company_id", "project_id", "conversation_id", "reason", "case_reference", "duration_minutes"], optionalFields: [],
    validation: ["Require a designated investigator, AAL2, an existing unexpired same-scope conversation and a justified 5–30 minute access window."],
    evidence: "Auditable case reference and explicitly selected scope.", affectedEntities: ["ai_investigations", "ai_investigation_audit"],
    output: "Pending investigation ID. Access is still subject to independent approval.", confirmation: "explicit", errorBehavior: sourceDenied,
    audit: "Restricted investigation request with scope, actor and reason.", implementation: rpc("request_ai_investigation"),
  },
  decide_restricted_ai_investigation: {
    id: "decide_restricted_ai_investigation", purpose: "Approve or deny a pending restricted investigation.", roles: owner, scope: "platform",
    requiredFields: ["investigation_id", "decision"], optionalFields: [],
    validation: ["Require designated approver and AAL2. Disallow self-approval and expired or already decided requests."],
    evidence: "Pending investigation and independent human decision.", affectedEntities: ["ai_investigations", "ai_investigation_audit"],
    output: "Audited decision and bounded expiry for approvals.", confirmation: "explicit", errorBehavior: sourceDenied,
    audit: "Restricted investigation approval or denial.", implementation: rpc("decide_ai_investigation"),
  },
  revoke_restricted_ai_investigation: {
    id: "revoke_restricted_ai_investigation", purpose: "Revoke an active or pending restricted investigation.", roles: owner, scope: "platform",
    requiredFields: ["investigation_id"], optionalFields: [],
    validation: ["Require AAL2 and authorised requester or approver. Serialize against an investigation read."],
    evidence: "Existing investigation and reviewed revocation.", affectedEntities: ["ai_investigations", "ai_investigation_audit"],
    output: "Recorded revocation.", confirmation: "explicit", errorBehavior: sourceDenied,
    audit: "Restricted investigation revocation.", implementation: rpc("revoke_ai_investigation"),
  },
  read_restricted_ai_investigation: {
    id: "read_restricted_ai_investigation", purpose: "Open bounded, redacted transcript content in the dedicated authenticated investigator interface.", roles: owner, scope: "platform",
    requiredFields: ["investigation_id"], optionalFields: ["before", "limit"],
    validation: ["Require the designated AAL2 investigator who received independent approval. Recheck expiry, scope and retention and audit the content read atomically."],
    evidence: "Unexpired case approval and matching conversation.", affectedEntities: ["ai_conversation_messages", "ai_investigation_audit"],
    output: "Redacted content in the restricted human interface only.", confirmation: "explicit", errorBehavior: sourceDenied,
    audit: "Restricted read includes message IDs, scope and access expiry.", implementation: rpc("read_ai_investigation"),
  },
  retrieve_restricted_ai_investigation_audit: {
    id: "retrieve_restricted_ai_investigation_audit", purpose: "Review restricted-case metadata and audit history in the designated interface.", roles: owner, scope: "platform",
    requiredFields: [], optionalFields: ["company_id", "project_id", "investigation_id"],
    validation: ["Check designated investigation role, AAL2 and access to the specific case. Keep restricted transcript content separate."],
    evidence: "Investigation request or approval records and read audit.", affectedEntities: ["ai_investigations", "ai_investigation_audit"],
    output: "Authorised case metadata and audit history.", confirmation: "none", errorBehavior: sourceDenied,
    audit: readAudit, implementation: read("platform_ai_investigations", "platform_ai_investigation_history"),
  },
  save_website_ai_pricing: {
    id: "save_website_ai_pricing", purpose: "Update the public price and publication state of the optional AI add-on.", roles: owner, scope: "platform",
    requiredFields: ["published"], optionalFields: ["amount_minor"],
    validation: ["Require verified platform ownership and a positive supported price before publishing. Only the public price record changes."],
    evidence: "Owner-approved publication and price selection.", affectedEntities: ["website_ai_pricing"],
    output: "Updated public display setting.", confirmation: "explicit",
    errorBehavior: "Ask for a valid price or publication state.", audit: "Website AI pricing audit with actor and publication state.",
    implementation: rpc("save_website_ai_pricing"),
  },
  submit_website_enquiry: {
    id: "submit_website_enquiry", purpose: "Submit a contextual contact enquiry or demo request through the public website form.", roles: signedOut, scope: "public",
    requiredFields: ["lead_type", "full_name", "company_name", "work_email"], optionalFields: ["phone", "job_title", "preferred_date", "message"],
    validation: ["Require form validation and anti-abuse checks. Keep public contact details and free text out of an external model."],
    evidence: "User-reviewed website enquiry.", affectedEntities: ["website_leads"], output: "Accepted enquiry state.", confirmation: "explicit",
    errorBehavior: "Show missing fields, rate limits or submission unavailability.", audit: "Website enquiry stored with type and submission time.",
    implementation: rpc("submit_website_lead", undefined, ["anon", "authenticated"]),
  },
  explain_missing_fields: {
    id: "explain_missing_fields", purpose: "Identify what must be provided before an ambiguous or incomplete request can proceed.",
    roles: ["public", "verified_user", "company_admin", "site_manager", "traffic_marshal", "procurement", "supervisor", "finance", "commercial", "platform_owner"],
    scope: "own-account", requiredFields: ["requested_intent"], optionalFields: ["provided_fields", "authorised_candidates"],
    validation: ["Check missing required fields and evidence for the matched function.", "Ask the person to select among authorised matches when references are ambiguous.", "Keep inferred values out of a confirmation until checked."],
    evidence: "Supplied conversational details and any permitted lookup results.", affectedEntities: [], output: "Specific questions or an unavailable result.", confirmation: "none",
    errorBehavior: "Return missing input, ambiguous target or unsupported intent without selecting unrelated records.", audit: "Input clarification only.", implementation: { kind: "none" },
  },
} as const satisfies Record<string, ApplicationFunctionDefinition>;

export type ApplicationFunctionId = keyof typeof applicationFunctions;

export type ApplicationConversationMode = "read" | "propose" | "secure-form" | "restricted-manual" | "review-only" | "manual";

const providerFieldPolicy: Partial<Record<ApplicationFunctionId, readonly string[]>> = {
  retrieve_gate_expected: ["working_date", "activity_reference", "supplier"],
  retrieve_gate_visits: ["date_range", "visit_reference", "status"],
  record_vehicle_arrival: ["purpose", "direction", "observed_quantity", "observed_unit"],
  record_vehicle_departure: ["departed_at", "departure_gate"],
  record_equipment_arrival: ["arrived_at"],
  record_equipment_collection: ["departed_at", "departure_gate"],
  match_vehicle_to_activities: [],
  link_equipment_to_visit: [],
  retrieve_equipment_lifecycle: ["asset_reference", "collection_status", "date_range"],
  register_equipment: ["asset_reference", "equipment_name", "hired"],
  update_equipment_details: ["equipment_name", "site_location"],
  request_off_hire: ["occurred_at"],
  confirm_off_hire: ["occurred_at"],
  schedule_equipment_collection: ["collection_date_or_published_load"],
  record_equipment_damage_or_repair: ["event_type", "outcome", "occurred_at"],
  retrieve_equipment_hire_terms: ["asset_reference", "hire_status"],
  save_equipment_hire_terms: ["rate_period", "rate_pence", "minimum_periods", "billing_ends_on", "agreed_start_at", "usage_units", "usage_unit"],
  link_equipment_invoice: [],
  retrieve_visitor_totals: ["date_range", "status"],
  create_supplier: ["supplier_name"],
  create_purchase_order: ["order_reference", "activity_type", "material", "quantity", "unit", "unit_price"],
  add_purchase_order_line: ["material", "quantity", "unit", "unit_price"],
  schedule_activity: ["activity_reference", "quantity", "scheduled_date"],
  retrieve_procurement_orders: ["order_reference", "supplier", "date_range"],
  publish_delivery_allocations: [],
  publish_site_instructions: ["gate", "unloading_location"],
  publish_unexpected_vehicle_instructions: ["destination"],
  record_gate_allocation_use: ["observed_quantity", "observed_unit", "actual_location", "count_vehicle"],
  record_goods_receipt: ["receipt_reference", "delivered_quantity", "accepted_quantity", "rejected_quantity"],
  record_supplier_invoice: ["invoice_reference", "invoice_date"],
  record_standalone_invoice: ["invoice_reference", "invoice_date", "quantity", "unit_price"],
  retrieve_financial_reconciliation: ["invoice_or_document_reference"],
  reconcile_invoice: ["decision", "credit_pence"],
  record_payment: ["amount_pence", "paid_on"],
  generate_financial_report: ["report_type", "date_range", "supplier", "export_format"],
  retrieve_supplier_performance: ["date_range", "supplier"],
  create_project: ["project_name", "location"],
  retrieve_project_people: ["assigned_role", "assignment_status"],
  revoke_invitation: [],
  assign_project_membership: ["assigned_role"],
  revoke_project_membership: [],
  review_legacy_employee_application: ["decision", "assigned_role"],
  set_site_management_permissions: ["allow_instructions", "allow_receipts"],
  retrieve_company_billing: [],
  request_subscription_renewal: [],
  request_subscription_cancellation: [],
  review_billing_request: [],
  review_company_registration: ["decision"],
  retrieve_subscription_metrics: ["as_of"],
  retrieve_owner_leads: ["stage", "lead_type"],
  update_website_lead_stage: ["new_stage"],
  retrieve_scope_notifications: ["unread_only", "date_range"],
  mark_notification_read: [],
  retrieve_audit_history: ["date_range", "entity_type"],
  retrieve_daily_activity: ["report_date"],
  retrieve_daily_project_report: ["report_date"],
  retrieve_daily_company_report: ["report_date"],
  retrieve_daily_platform_report: ["report_date"],
  save_daily_report_preferences: ["cadence", "local_time", "timezone", "weekday", "month_day", "rule_alerts"],
  prepare_daily_interpretation: ["report_date"],
  acknowledge_daily_operational_alert: [],
  update_ai_entitlement_access: ["enabled"],
  update_employee_ai_access: ["enabled", "calendar_month_message_limit"],
  retrieve_own_ai_usage: [],
  retrieve_company_ai_usage: ["date_range"],
  retrieve_platform_ai_usage: ["date_range"],
  retrieve_ai_security_diagnostics: ["limit"],
};

const secureFormFunctions = new Set<ApplicationFunctionId>([
  "register_company", "resolve_employee_invitation", "generate_employee_invitation", "generate_employee_invitation_batch",
  "redeem_employee_invitation", "register_visitor", "check_out_visitor", "submit_website_enquiry",
  "save_website_pricing", "save_website_ai_pricing", "attach_operational_evidence", "export_project_records",
]);

const restrictedManualFunctions = new Set<ApplicationFunctionId>([
  "request_restricted_ai_investigation", "decide_restricted_ai_investigation", "revoke_restricted_ai_investigation",
  "read_restricted_ai_investigation", "retrieve_restricted_ai_investigation_audit",
]);

const blockedProviderField = /^(?:company_id|project_id|authorised_project_scope|actor_id|user_id|employee_id|confirmed|expected_version|expected_routing_version|request_id|submission_key|event_id)$|password|secret|credential|token|otp|service_role|api_key|raw_|transcript|attachment|evidence_reference|photo|email|phone|visitor_name|person_visiting|vehicle_plate|vehicle_registration|driver_name|payment_reference/i;

export function applicationConversationMode(id: ApplicationFunctionId): ApplicationConversationMode {
  const definition: ApplicationFunctionDefinition = applicationFunctions[id];
  if (restrictedManualFunctions.has(id)) return "restricted-manual";
  if (secureFormFunctions.has(id) || definition.implementation.kind === "auth") return "secure-form";
  if (definition.implementation.kind === "review-only") return "review-only";
  if (!Object.hasOwn(providerFieldPolicy, id)) return "manual";
  return definition.confirmation === "explicit" ? "propose" : "read";
}

/** Builds provider-facing input descriptions from server-authorised function IDs.
 *  The authoriser must resolve current identity, scope and per-action permissions
 *  independently. This descriptive projection grants no read or write access.
 */
export function getProviderFunctionSpecs({
  role, scope, authorisedFunctionIds,
}: {
  role: ApplicationFunctionRole;
  scope: ApplicationFunctionScope;
  authorisedFunctionIds: readonly string[];
}) {
  if (role === "public" || scope === "public") return [];
  return [...new Set(authorisedFunctionIds)].flatMap(id => {
    if (!Object.hasOwn(applicationFunctions, id)) return [];
    const key = id as ApplicationFunctionId;
    const definition: ApplicationFunctionDefinition = applicationFunctions[key];
    const mode = applicationConversationMode(key);
    const hasRole = definition.roles.includes(role) || definition.roles.includes("verified_user");
    if (!hasRole || definition.scope !== scope || (mode !== "read" && mode !== "propose")) return [];
    const fields = new Set(providerFieldPolicy[key]);
    const permitted = (field: string) => fields.has(field) && !blockedProviderField.test(field);
    return [{
      id: key,
      mode,
      purpose: definition.purpose,
      requiredFields: definition.requiredFields.filter(permitted),
      optionalFields: definition.optionalFields.filter(permitted),
    }];
  });
}
