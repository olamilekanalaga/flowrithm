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
    id: "register_company", purpose: "Register a company for platform owner review.", roles: ["public", "verified_user"], scope: "own-account",
    requiredFields: ["registered_name", "registration_number", "representative_name", "work_email", "phone", "registered_address", "postcode"],
    optionalFields: ["password", "password_confirmation"],
    validation: ["Require an eight-character company registration number, valid business contact fields and verified email.", "Create an Auth account with matching passwords if the representative has no account."],
    evidence: "Verified Auth email and representative-entered business details.", affectedEntities: ["companies", "company_applications", "company_registration_details"],
    output: "Pending application ID and review status.", confirmation: "explicit",
    errorBehavior: "Ask for missing or invalid business fields and show existing pending application status where available.",
    audit: "company_registration_submitted with applicant and company IDs.", implementation: rpc("submit_company_registration"),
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
    evidence: noEvidence, affectedEntities: ["project_invitations"], output: "Invitation ID, expiry and one-time shareable code.", confirmation: "explicit",
    errorBehavior: "Reject unsupported roles, invalid expiry or out-of-scope projects.", audit: "project_invitation_created identifies project and invitation.", implementation: rpc("create_project_invitation"),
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
    id: "reconcile_invoice", purpose: "Record a supported decision for a legacy invoice discrepancy.", roles: finance, scope: "project",
    requiredFields: ["project_id", "invoice_id", "decision"], optionalFields: ["credit_pence", "details"],
    validation: [liveProject, "Compare ordered, accepted and invoiced values and require a supported resolution with any required credit amount.", "The resolution writer applies to legacy supplier invoice records."],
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
    evidence: "Recorded bank or payment reference and the scoped outstanding invoice.", affectedEntities: ["op_invoice_payments", "op_invoice_document_payments"],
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
    id: "activate_development_subscription", purpose: "Activate a project entitlement in the controlled development environment.", roles: ["company_admin", "platform_owner"], scope: "project",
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
