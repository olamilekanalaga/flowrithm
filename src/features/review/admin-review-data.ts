"use client";

import { useSyncExternalStore } from "react";
import { applicationFunctions, type ApplicationFunctionDefinition } from "@/lib/saas/application-functions";
import { employeeRoles, roleLabel } from "@/lib/saas/forms";

export type AdminReviewRole = "company" | "owner";
export const reviewCompany = "Alderbank Civils Ltd";
export const reviewInvitationRoles = { ...employeeRoles, company_admin: "Company Admin" };
export { roleLabel };

export type AdminOperation = "create_project" | "generate_employee_invitation" | "revoke_invitation"
  | "revoke_project_membership" | "assign_project_membership" | "review_company_registration";

export type AdminDraft = { operation: AdminOperation; fields: Record<string, string> };

type Project = { id: string; name: string; location: string; subscription: "Active" | "Expiring" | "Inactive"; renewal: string; monthly: number };
type Membership = { id: string; employeeId?: string; name: string; project: string; role: string; status: "Assigned" | "Revoked"; registered: string };
type Invitation = { id: string; project: string | null; role: string; status: "Unused" | "Revoked" | "Redeemed"; expires: string; emailBound?: boolean };
type Company = { id: string; name: string; status: "Approved" | "Pending"; verified: boolean };
type Subscription = { id: string; company: string; project: string; state: "Active" | "Expiring" | "Cancelled" | "Payment failed"; monthly: number; date: string };
type Lead = { id: string; company: string; type: "Demo" | "Contact"; stage: "New" | "Contacted" | "Demo scheduled"; date: string };
type ReviewEvent = { id: string; summary: string; actor: string; at: string; resultRef?: string; resultLabel?: string; reviewDate?: string; project?: string };
export type AdminReviewState = {
  projects: Project[]; memberships: Membership[]; invitations: Invitation[];
  companies: Company[]; subscriptions: Subscription[]; leads: Lead[]; events: ReviewEvent[];
  nextSequence: number;
};

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" });
export const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 });
const demoDate = Date.parse("2026-12-14T09:00:00Z");

const initial: AdminReviewState = {
  projects: [
    { id: "alderbank", name: "Alderbank Works", location: "Chatham", subscription: "Active", renewal: "14 Jan 2027", monthly: 50 },
    { id: "capstone", name: "Capstone Vistry", location: "Chatham", subscription: "Active", renewal: "05 Jan 2027", monthly: 50 },
    { id: "rochester", name: "Rochester DJ", location: "Rochester", subscription: "Expiring", renewal: "19 Dec 2026", monthly: 50 },
  ],
  memberships: [
    { id: "ME-101", name: "Casey Reed", project: "alderbank", role: "traffic_marshal", status: "Assigned", registered: "4 Dec 2026" },
    { id: "ME-102", name: "Morgan Ellis", project: "capstone", role: "site_manager", status: "Assigned", registered: "7 Dec 2026" },
    { id: "ME-103", name: "River Finch", project: "capstone", role: "supervisor", status: "Assigned", registered: "9 Dec 2026" },
    { id: "ME-104", name: "Avery Foster", project: "rochester", role: "finance", status: "Assigned", registered: "11 Dec 2026" },
    { id: "ME-105", name: "Riley Shah", project: "capstone", role: "procurement", status: "Assigned", registered: "20 Nov 2026" },
  ],
  invitations: [
    { id: "INV-DEMO-001", project: "capstone", role: "supervisor", status: "Unused", expires: "21 Dec 2026", emailBound: false },
    { id: "INV-DEMO-002", project: "rochester", role: "traffic_marshal", status: "Unused", expires: "22 Dec 2026", emailBound: false },
    { id: "INV-DEMO-003", project: "alderbank", role: "traffic_marshal", status: "Redeemed", expires: "13 Dec 2026", emailBound: false },
  ],
  companies: [
    { id: "CO-201", name: reviewCompany, status: "Approved", verified: true },
    { id: "CO-202", name: "Wrenfield Groundworks Ltd", status: "Approved", verified: true },
    { id: "CO-203", name: "Thornwell Groundworks Ltd", status: "Pending", verified: true },
    { id: "CO-204", name: "Fenbrook Infrastructure Ltd", status: "Pending", verified: false },
  ],
  subscriptions: [
    { id: "SUB-301", company: reviewCompany, project: "Alderbank Works", state: "Active", monthly: 50, date: "14 Jan 2027" },
    { id: "SUB-302", company: reviewCompany, project: "Capstone Vistry", state: "Active", monthly: 50, date: "05 Jan 2027" },
    { id: "SUB-303", company: reviewCompany, project: "Rochester DJ", state: "Expiring", monthly: 50, date: "19 Dec 2026" },
    { id: "SUB-304", company: "Wrenfield Groundworks Ltd", project: "Foundry Access Road", state: "Payment failed", monthly: 50, date: "11 Dec 2026" },
    { id: "SUB-305", company: "Wrenfield Groundworks Ltd", project: "Mill Yard", state: "Cancelled", monthly: 50, date: "02 Dec 2026" },
  ],
  leads: [
    { id: "LEAD-201", company: "Thornwell Groundworks Ltd", type: "Demo", stage: "Demo scheduled", date: "6 Dec 2026" },
    { id: "LEAD-202", company: "Fenbrook Infrastructure Ltd", type: "Demo", stage: "New", date: "12 Dec 2026" },
    { id: "LEAD-203", company: "Westmere Construction Ltd", type: "Contact", stage: "Contacted", date: "13 Dec 2026" },
  ],
  events: [],
  nextSequence: 4,
};

const key = "flowgrithm-review-administration-v1";
let memory = initial;
let lastRaw: string | null = null;
const listeners = new Set<() => void>();

function snapshot() {
  if (typeof window === "undefined") return initial;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw !== lastRaw) {
      if (raw) {
        const state = JSON.parse(raw) as AdminReviewState & { invitations: (Invitation & { email?: string })[] };
        memory = {
          ...state,
          invitations: (state.invitations as (Invitation & { email?: string })[]).map(({ email, ...invitation }) => ({
            ...invitation, emailBound: invitation.emailBound ?? Boolean(email),
          })),
        };
      } else {
        memory = initial;
      }
      lastRaw = raw;
    }
  } catch { /* Continue within this tab. */ }
  return memory;
}

export const getAdminReviewSnapshot = snapshot;

function save(state: AdminReviewState) {
  memory = state;
  lastRaw = JSON.stringify(state);
  try { sessionStorage.setItem(key, lastRaw); } catch { /* Continue within this tab. */ }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAdminReview() {
  return useSyncExternalStore(subscribe, snapshot, () => initial);
}

export function projectName(state: AdminReviewState, id: string | null) {
  if (id === null) return "Company-wide";
  return state.projects.find(project => project.id === id)?.name ?? "Project unavailable";
}

export function adminRecordLabel(state: AdminReviewState, reference?: string) {
  if (!reference) return "—";
  const company = state.companies.find(item => item.id === reference);
  if (company) return company.name;
  const project = state.projects.find(item => item.id === reference);
  if (project) return project.name;
  const member = state.memberships.find(item => item.id === reference);
  if (member) return member.name + " · " + projectName(state, member.project);
  const inviteRefs = reference.split(", ");
  const invite = state.invitations.find(item => item.id === inviteRefs[0]);
  if (invite) return roleLabel(invite.role) + (inviteRefs.length > 1 ? " invitations" : " invitation") + " · " + projectName(state, invite.project);
  return "—";
}

export function invitationExpiry(days: string) {
  const count = Number(days);
  return Number.isInteger(count) && count >= 1 && count <= 30 ? date.format(demoDate + count * 86400000) : null;
}

export function employeeKey(member: Membership) {
  return member.employeeId ?? member.name.toLocaleLowerCase();
}

export function ownerMetrics(state: AdminReviewState) {
  const active = state.subscriptions.filter(item => item.state === "Active" || item.state === "Expiring");
  return {
    registered: state.companies.length,
    pending: state.companies.filter(company => company.status === "Pending").length,
    active: active.length,
    mrr: active.reduce((sum, item) => sum + item.monthly, 0),
    demos: state.leads.filter(lead => lead.type === "Demo").length,
  };
}

type AdminReceipt = { id: string; actor: string; at: string; operation: AdminOperation; resultRef: string; resultLabel: string };
type Result = { ok: true; message: string; receipt: AdminReceipt; codes?: { id: string; code: string }[] } | { ok: false; message: string };
const completedDrafts = new WeakSet<AdminDraft>();

export function confirmAdminReview(role: AdminReviewRole, draft: AdminDraft, confirmed: boolean): Result {
  const { operation, fields } = draft;
  const definition: ApplicationFunctionDefinition = applicationFunctions[operation];
  const requiredRole = role === "owner" ? "platform_owner" : "company_admin";
  if (!definition || !definition.roles.includes(requiredRole)) {
    return { ok: false, message: "This action is unavailable in this workspace." };
  }
  if (!confirmed) return { ok: false, message: "Review and confirm the proposed action." };
  if (completedDrafts.has(draft)) return { ok: false, message: "This review action has already been confirmed." };
  const state = snapshot();
  const project = state.projects.find(item => item.id === fields.project);
  const member = state.memberships.find(item => item.id === fields.membership && item.status === "Assigned");
  const scopeRole = fields.role;
  const hasRole = Object.hasOwn(reviewInvitationRoles, scopeRole ?? "");
  const sequence = state.nextSequence;
  const actor = role === "company" ? "Robin Morgan" : "Alex Bennett";

  function complete(update: Partial<AdminReviewState>, message: string, resultRef: string, codes?: { id: string; code: string }[]): Result {
    const target = operation === "create_project" ? resultRef
      : operation === "generate_employee_invitation" && scopeRole === "company_admin" ? undefined
        : project?.id ?? member?.project
          ?? state.invitations.find(invitation => invitation.id === fields.invitation)?.project ?? undefined;
    const next = { ...state, nextSequence: sequence + 1, ...update };
    const resultLabel = adminRecordLabel(next, resultRef);
    const event = { id: "AR-" + sequence, actor, at: new Date().toISOString(), summary: message, resultRef, resultLabel,
      reviewDate: new Date(demoDate).toISOString().slice(0, 10), project: target };
    completedDrafts.add(draft);
    save({ ...next, events: [event, ...state.events].slice(0, 80) });
    return { ok: true, message, receipt: { id: event.id, actor, at: event.at, operation, resultRef, resultLabel }, codes };
  }

  switch (operation) {
    case "create_project": {
      const name = fields.name?.trim() ?? "";
      const location = fields.location?.trim() ?? "";
      if (name.length < 2 || name.length > 90 || location.length < 2 || location.length > 120)
        return { ok: false, message: "Enter the project name and location." };
      if (state.projects.some(existing => existing.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
        return { ok: false, message: "A project with that name already exists." };
      const next: Project = { id: "project-demo-" + sequence, name, location, subscription: "Inactive", renewal: "—", monthly: 0 };
      return complete({ projects: [...state.projects, next] }, `${name} created · Location ${location} · Subscription inactive`, next.id);
    }
    case "generate_employee_invitation": {
      const count = Number(fields.count);
      const email = fields.email?.trim() ?? "";
      const companyWide = scopeRole === "company_admin";
      const expires = invitationExpiry(fields.days);
      if (!hasRole) return { ok: false, message: "Select the role the invitation will grant." };
      if (!companyWide && !project) return { ok: false, message: "Select an existing project for this role." };
      if (companyWide && fields.project) return { ok: false, message: "A company administrator invitation must be company-wide." };
      if (!Number.isInteger(count) || count < 1 || count > 20 || !expires)
        return { ok: false, message: "Choose 1–20 invitations and an expiry of 1–30 days." };
      if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || count !== 1))
        return { ok: false, message: "Use a valid email with one bound invitation." };
      const invitations = Array.from({ length: count }, (_, index): Invitation => ({
        id: "INV-DEMO-" + String(sequence + index).padStart(3, "0"),
        project: companyWide ? null : project!.id, role: scopeRole, status: "Unused", expires, emailBound: Boolean(email),
      }));
      const codes = invitations.map((invitation, index) => ({
        id: invitation.id, code: `DEMO-${String(sequence + index).padStart(3, "0")}-SAMPLE-ONLY`,
      }));
      return complete({ invitations: [...invitations, ...state.invitations], nextSequence: sequence + count },
        `${count} single-use ${count === 1 ? "invitation" : "invitations"} prepared for ${project?.name ?? reviewCompany} · ${roleLabel(scopeRole)} · Expires ${expires}`, invitations.map(item => item.id).join(", "), codes);
    }
    case "revoke_invitation": {
      const invitation = state.invitations.find(item => item.id === fields.invitation && item.status === "Unused");
      if (!invitation) return { ok: false, message: "Select an unused invitation. This invitation may have changed." };
      return complete({ invitations: state.invitations.map(item => item.id === invitation.id ? { ...item, status: "Revoked" } : item) },
        `${projectName(state, invitation.project)} · ${roleLabel(invitation.role)} invitation · ${invitation.id} revoked`, invitation.id);
    }
    case "revoke_project_membership": {
      if (!member) return { ok: false, message: "Select an employee with current project access." };
      return complete({ memberships: state.memberships.map(item => item.id === member.id ? { ...item, status: "Revoked" } : item) },
        `${member.name} · ${projectName(state, member.project)} · Access revoked`, member.id);
    }
    case "assign_project_membership": {
      if (!member || !project || !hasRole || scopeRole === "company_admin")
        return { ok: false, message: "Select an active employee, a project and a project role." };
      const existing = state.memberships.find(item => item.project === project.id && employeeKey(item) === employeeKey(member));
      if (existing?.status === "Assigned") return { ok: false, message: "This employee already has access to that project." };
      const next: Membership = { ...member, employeeId: employeeKey(member), id: existing?.id ?? "ME-DEMO-" + sequence,
        project: project.id, role: scopeRole, status: "Assigned" };
      return complete({ memberships: [...state.memberships.filter(item => item.id !== next.id), next] },
        `${member.name} · ${project.name} · ${roleLabel(scopeRole)} assigned`, next.id);
    }
    case "review_company_registration": {
      const company = state.companies.find(item => item.id === fields.company);
      if (!company || company.status !== "Pending") return { ok: false, message: "Select a company that is still awaiting verification review." };
      if (!company.verified) return { ok: false, message: "The representative’s email must be verified before approval." };
      return complete({ companies: state.companies.map(item => item.id === company.id ? { ...item, status: "Approved" } : item) },
        `${company.name} · Registration approved`, company.id);
    }
  }
}
