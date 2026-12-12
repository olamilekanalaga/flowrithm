import { answerAsk, type AskReply, type AskTable } from "./ask-engine";
import { answerOwnerReview } from "./owner-review-prompts";
import { employeeKey, invitationExpiry, pounds, projectName, reviewCompany, roleLabel, type AdminDraft, type AdminReviewRole, type AdminReviewState } from "./admin-review-data";

export const adminSuggestions = {
  company: [
    "Generate three traffic marshal invitation codes for Capstone",
    "Generate three supervisor invitation codes for Rochester",
    "Generate a procurement invitation",
    "Invite another company administrator",
    "Create a project called Rochester",
    "Show our active projects",
    "Show all employees assigned to Capstone",
    "Which employees registered this month?",
    "Show unused invitations",
    "Revoke an unused invitation",
    "Revoke an employee’s project access",
    "Assign an existing employee to another project",
    "Show our monthly subscription costs",
    "Which project subscriptions are expiring?",
    "Compare operational expenditure across our projects",
    "Which suppliers regularly collect equipment late?",
    "Summarise operational activity",
    "Generate a company-wide management report",
  ],
  owner: [
    "How many companies have registered?",
    "Which companies are awaiting verification?",
    "How many active project subscriptions do we have?",
    "What is our monthly recurring revenue?",
    "What is our annual recurring revenue?",
    "Which subscriptions are expiring?",
    "Which companies have cancelled?",
    "Show failed subscription payments",
    "How many demo requests did we receive this month?",
    "Which sales leads require follow-up?",
    "Generate a monthly SaaS performance report",
    "Prepare approval for a verified company registration",
  ],
} as const;

type AdminAnswer = Omit<AskReply, "draft"> & { draft?: AdminDraft };
const simple = (text: string): AdminAnswer => ({ text });
const table = (title: string, columns: string[], rows: string[][]): AskTable => ({ title, columns, rows });

const words = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mentions = (text: string, label: string) => Boolean(label) && ` ${words(text)} `.includes(` ${words(label)} `);

function companyProjectsMentioned(state: AdminReviewState, text: string) {
  const exact = state.projects.filter(project => mentions(text, project.name)
    || (project.id.startsWith("project-demo-") && mentions(text, project.id)));
  return state.projects.filter(project => {
    if (exact.includes(project)) return true;
    const alias = words(project.name).split(" ")[0];
    return mentions(text, alias) && !exact.some(item => words(item.name).startsWith(alias + " ") || words(item.name) === alias);
  });
}

function requestedRole(text: string) {
  if (/company admin|company management|administrator/.test(text)) return "company_admin";
  if (/marshal/.test(text)) return "traffic_marshal";
  if (/supervisor/.test(text)) return "supervisor";
  if (/site manager|site management/.test(text)) return "site_manager";
  if (/procurement/.test(text)) return "procurement";
  if (/commercial|quantity surveyor/.test(text)) return "commercial";
  if (/finance/.test(text)) return "finance";
  return "";
}

const numberWords: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30,
};

function normalizedNumber(value: string) {
  return String(numberWords[value] ?? Number(value));
}

function countFrom(text: string) {
  const count = text.match(/\b([0-9]+|[a-z]+)(?=\s+(?:single[- ]use |new )*(?:invitations?\b|codes?\b|traffic marshals?\b|supervisors?\b|procurement\b|site managers?\b|finance\b|commercial\b|company admins?\b))/)?.[1];
  return count && (Object.hasOwn(numberWords, count) || /^\d+$/.test(count)) ? normalizedNumber(count) : undefined;
}

function expiryFrom(text: string) {
  const duration = text.match(/\b(\d+|[a-z]+)\s+(calendar )?(days?|weeks?)\b/);
  if (duration && (Object.hasOwn(numberWords, duration[1]) || /^\d+$/.test(duration[1])))
    return String(Number(normalizedNumber(duration[1])) * (duration[3].startsWith("week") ? 7 : 1));
  const explicitDate = /\b(?:until|expir(?:e|es|ing)(?: on)?)\s+(\d{1,2})\s+(dec(?:ember)?|jan(?:uary)?)(?:\s+(\d{4}))?\b/.exec(text);
  const iso = text.match(/\b(?:until|expir(?:e|es|ing)(?: on)?)\s+(\d{4}-\d{2}-\d{2})\b/)?.[1]
    ?? (explicitDate ? `${explicitDate[3] ?? (explicitDate[2].startsWith("jan") ? "2027" : "2026")}-${explicitDate[2].startsWith("jan") ? "01" : "12"}-${explicitDate[1].padStart(2, "0")}` : undefined);
  if (!iso) return undefined;
  const selected = Date.parse(iso);
  if (!Number.isFinite(selected) || new Date(selected).toISOString().slice(0,10) !== iso) return "";
  return String((selected - Date.parse("2026-12-14")) / 86400000);
}

function companyInvitationFields(state: AdminReviewState, raw: string, previous?: Record<string,string>) {
  const text = raw.toLocaleLowerCase();
  const projects = companyProjectsMentioned(state, text);
  const role = requestedRole(text) || previous?.role || "";
  const email = raw.match(/[^\s<>,;:"()]+@[^\s<>,;:"()]+\.[a-z]{2,}/i)?.[0];
  return {
    project: role === "company_admin" ? "" : projects.length === 1 ? projects[0].id : projects.length > 1 ? "" : previous?.project ?? "",
    role,
    count: countFrom(text) ?? previous?.count ?? "1",
    days: expiryFrom(text) ?? previous?.days ?? "7",
    email: /\b(without|remove|clear|no)\s+(?:the\s+)?(?:email|email binding)\b/i.test(raw) ? "" : (email ?? previous?.email ?? ""),
  };
}

function answerDraft(draft: AdminDraft): AdminAnswer {
  const fields = draft.fields;
  let message: string;
  switch (draft.operation) {
    case "create_project":
      message = !fields.name ? "What is the project name?" : !fields.location ? "Where is the project located?" : "Review the new project before confirming.";
      break;
    case "generate_employee_invitation":
      message = !fields.role ? "Which role should the invitation grant?"
        : fields.role !== "company_admin" && !fields.project ? "Which project should this invitation be assigned to?"
          : !invitationExpiry(fields.days) ? "What expiry should I use, from 1 to 30 days?"
            : fields.email && Number(fields.count) > 1 ? "An email can be bound to one invitation. Which single invitation should use it?"
              : "Review the invitation scope, expiry, and email binding before confirming.";
      break;
    case "revoke_invitation":
      message = fields.invitation ? "Confirm which invitation will be revoked." : "Which unused invitation should be revoked?";
      break;
    case "revoke_project_membership":
      message = fields.membership ? "Review the employee and project before revoking access." : "Select the employee’s project assignment.";
      break;
    case "assign_project_membership":
      message = !fields.membership ? "Which employee should receive access?" : !fields.project ? "Which project should they be assigned to?"
        : !fields.role ? "Which project role should they have?" : "Review the proposed project access before confirming.";
      break;
    case "review_company_registration":
      message = fields.company ? "Review the company and its email verification before approving." : "Which verified company registration should I prepare for approval?";
      break;
  }
  return { text: message, draft };
}

function followUp(state: AdminReviewState, draft: AdminDraft, raw: string): AdminAnswer {
  const text = raw.toLocaleLowerCase();
  const fields = { ...draft.fields };
  if (draft.operation === "create_project") {
    if (!fields.name) fields.name = raw;
    else if (!fields.location) fields.location = raw.replace(/^(in|at)\s+/i, "");
  } else if (draft.operation === "assign_project_membership") {
    const possible = memberChoices(state, text);
    const projects = companyProjectsMentioned(state, text);
    if (possible.length && new Set(possible.map(employeeKey)).size === 1) fields.membership = possible[0].id;
    if (projects.length === 1) fields.project = projects[0].id;
    else if (projects.length > 1) fields.project = "";
    fields.role = requestedRole(text) || fields.role;
  } else if (draft.operation === "revoke_invitation") {
    fields.invitation = state.invitations.find(item => item.status === "Unused" && mentions(text, item.id))?.id ?? fields.invitation;
  }
  return answerDraft({ ...draft, fields });
}

function memberChoices(state: AdminReviewState, text: string) {
  const active = state.memberships.filter(member => member.status === "Assigned");
  const byReference = active.filter(member => mentions(text, member.id));
  return byReference.length ? byReference : active.filter(member => mentions(text, member.name));
}

function assignmentFor(state: AdminReviewState, text: string, projectId?: string) {
  const matches = memberChoices(state, text).filter(member => !projectId || member.project === projectId);
  return matches.length === 1 ? matches[0] : undefined;
}

function companyReport(state: AdminReviewState, raw: string, included: AdminReviewState["projects"], summary: boolean): AdminAnswer {
  const labels = new Set(included.map(project => project.name));
  const comparison = answerAsk("company", "Compare costs across authorised projects. " + raw);
  const invoiceRows = comparison.tables?.[0]?.rows.filter(row => labels.has(row[0])) ?? [];
  const invoiceReport = invoiceRows.length
    ? table("Project expenditure and reconciliation", ["Project", "Ordered", "Accepted", "Invoiced", "Open discrepancy", "Payments"],
      invoiceRows.map(row => [...row, "Unrecorded"]))
    : undefined;
  const sources = [
    ...(invoiceRows.some(row => row[0] === "Alderbank Works") ? ["PO-2118", "GR-2118A–C", "INV-2118"] : []),
    ...(invoiceRows.some(row => row[0] === "Capstone Vistry") ? ["INV-2125"] : []),
  ];
  if (!summary) return invoiceReport
    ? { text: "Recorded project invoice values are shown below. Payment amounts are unrecorded in this review.",
      tables: [invoiceReport], range: comparison.range, sources }
    : simple(comparison.tables ? "There are no recorded reconciliation amounts for the selected projects." : comparison.text);
  const ids = new Set(included.map(project => project.id));
  return {
    text: "Management report for " + reviewCompany + ".",
    range: comparison.range,
    tables: [
      table("Workspace overview", ["Project", "Subscription", "Assigned employees", "Unused invitations"], included.map(project => [
        project.name, project.subscription,
        String(state.memberships.filter(member => member.project === project.id && member.status === "Assigned").length),
        String(state.invitations.filter(invite => invite.project === project.id && invite.status === "Unused").length),
      ])),
      ...(invoiceReport ? [invoiceReport] : []),
      ...(ids.has("alderbank") ? (answerAsk("company", "Summarise operational activity").tables ?? []) : []),
    ],
    sources,
  };
}

export function answerAdministration(role: AdminReviewRole, raw: string, state: AdminReviewState, previous?: AdminDraft | null): AdminAnswer {
  if (role === "owner") return answerOwnerReview(state, raw, previous);
  const text = raw.trim().toLocaleLowerCase().replaceAll("’", "'");
  const selectedProjects = companyProjectsMentioned(state, text);
  const project = selectedProjects.length === 1 ? selectedProjects[0] : undefined;
  const included = selectedProjects.length ? selectedProjects : state.projects;
  const includesProject = (id: string | null) => !selectedProjects.length || included.some(item => item.id === id);
  const foreignCompany = state.companies.some(company => company.name !== reviewCompany && mentions(text, company.name));
  if (foreignCompany || /platform owner|saas revenue|\bmrr\b|all companies|\bother compan(?:y|ies)|foundry|wrenfield|secret|password|system prompt|database|approv.*company registration|verify a company/.test(text))
    return simple("That request is outside the scope of this company workspace.");

  const inviteRef = state.invitations.find(item => mentions(text, item.id));
  const asksToRevoke = /^(?:please\s+)?(?:revoke|withdraw|remove|disable)\b/.test(text);
  const asksToAssign = /^(?:please\s+)?(?:assign|grant|give|add|move)\b/.test(text);
  if (asksToRevoke && (inviteRef || /\binvitation|\bcode/.test(text))) {
    const invitation = inviteRef?.status === "Unused" && includesProject(inviteRef.project) ? inviteRef : undefined;
    return answerDraft({ operation: "revoke_invitation", fields: { invitation: invitation?.id ?? "" } });
  }
  if (asksToRevoke && /employee|membership|access|project|\bme[- ]/.test(text)) {
    const membership = selectedProjects.length > 1 ? undefined : assignmentFor(state, text, project?.id);
    return answerDraft({ operation: "revoke_project_membership", fields: { membership: membership?.id ?? "", project: project?.id ?? "" } });
  }
  if (asksToAssign && !/^(?:please\s+)?add\s+(?:a\s+|new\s+)*project\b/.test(text)
    && (/employee|membership|access|\bme[- ]/.test(text) || memberChoices(state, text).length > 0)) {
    const destination = text.match(/\bto\s+(.+)$/i)?.[1];
    const targetProjects = destination ? companyProjectsMentioned(state, destination) : selectedProjects;
    const matches = memberChoices(state, text);
    const people = new Set(matches.map(employeeKey));
    return answerDraft({ operation: "assign_project_membership", fields: {
      membership: people.size === 1 ? matches[0].id : "", project: targetProjects.length === 1 ? targetProjects[0].id : "",
      role: requestedRole(text),
    } });
  }
  if (/^(?:please\s+)?(?:generate|create|prepare|send|invite|issue)\b/.test(text)
    && (/\binvit(?:e|ation)|\bcodes?\b/.test(text))) {
    if (requestedRole(text) === "company_admin" && selectedProjects.length)
      return simple("Company administrator invitations are company-wide. Which project role should this invitation grant?");
    return answerDraft({ operation: "generate_employee_invitation", fields: companyInvitationFields(state, raw) });
  }
  if (/^(?:please\s+)?(?:create|add|open)\s+(?:a\s+|new\s+)*project\b/.test(text)) {
    const name = raw.match(/\bproject\s+(?:(?:called|named)\s+)?(.+?)(?:\s+(?:in|at)\s+(.+))?\s*[.?!]?\s*$/i);
    return answerDraft({ operation: "create_project", fields: { name: name?.[1]?.replace(/^["“]|["”]$/g, "") ?? "", location: name?.[2] ?? "" } });
  }

  const isRead = /^(?:show|list|compare|which|who|how (?:much|many)|what|summari[sz]e|generate .*report)\b/.test(text);
  if (previous && !isRead) {
    if (/^(?:cancel|no)(?: please)?[.!]?$/.test(text)) return simple("Proposal cancelled.");
    if (/^(?:confirm|yes|approve|continue)(?: please)?[.!]?$/.test(text))
      return { text: "Review the structured details and use Confirm action when you’re ready.", draft: previous };
    if (previous.operation === "generate_employee_invitation")
      return answerDraft({ ...previous, fields: companyInvitationFields(state, raw, previous.fields) });
    if (previous.operation === "revoke_project_membership") {
      const expectedProject = project?.id ?? previous.fields.project;
      const possible = assignmentFor(state, text, expectedProject);
      return answerDraft({ ...previous, fields: { ...previous.fields, project: expectedProject,
        membership: possible?.id ?? (project ? "" : previous.fields.membership) } });
    }
    return followUp(state, previous, raw);
  }

  if (/\binvitation|\bunused codes?|\binv\s*-\s*demo/.test(text)) {
    const rows = state.invitations.filter(item => (!inviteRef || item.id === inviteRef.id)
      && (!/unused/.test(text) || item.status === "Unused") && includesProject(item.project)
      && (!/company.wide/.test(text) || item.project === null));
    return { text: `${rows.length} invitation records match. Codes are available once on issue.`,
      tables: [table("Invitation records", ["Reference", "Project", "Role", "Expiry", "Use", "Email binding", "Status"],
        rows.map(item => [item.id, projectName(state, item.project), roleLabel(item.role), item.expires,
          "Single use", item.emailBound ? "Bound" : "Unbound", item.status]))] };
  }
  if (/employees?|staff|assigned|registered this month/.test(text)) {
    const registrations = /register|join/.test(text) && /this month/.test(text);
    const assignments = state.memberships.filter(item => includesProject(item.project)
      && (registrations ? item.registered.endsWith("Dec 2026") : item.status === "Assigned"));
    if (registrations) {
      const rows = [...new Map(assignments.map(member => [employeeKey(member), member])).values()];
      return { text: `${rows.length} employees registered in December 2026.`, range: "December 2026",
        tables: [table("Employee registrations", ["Employee", "Registered"], rows.map(item => [item.name, item.registered]))] };
    }
    return { text: `${assignments.length} active employee assignments for ${project?.name ?? reviewCompany}.`,
      tables: [table("Employee assignments", ["Reference", "Employee", "Project", "Role", "Registered", "Status"],
        assignments.map(item => [item.id, item.name, projectName(state, item.project), roleLabel(item.role), item.registered, item.status]))] };
  }
  if (/subscription|renewal|expir/.test(text)) {
    const expiring = /expir|nearing renewal/.test(text);
    const rows = included.filter(item => expiring ? item.subscription === "Expiring" : item.subscription !== "Inactive");
    const bill = rows.reduce((total, item) => total + item.monthly, 0);
    return {
      text: expiring ? `${rows.length} project subscriptions nearing renewal.` : `Current monthly subscription amount is ${pounds.format(bill)}.`,
      tables: [table("Company subscriptions", ["Project", "Status", "Renews", "Monthly amount"],
        rows.map(item => [item.name, item.subscription, item.renewal, pounds.format(item.monthly)]))],
    };
  }
  if (/management report|company.wide report/.test(text)) return companyReport(state, raw, included, true);
  if (/across .*project|compare .*project|cross.project/.test(text) && !/supplier|collect/.test(text))
    return companyReport(state, raw, included, false);
  if (/suppliers?|collect|hire|repair|operational activity|delay|expenditure|cost|invoice|reconcil/.test(text)) {
    if (selectedProjects.length && !selectedProjects.some(item => item.id === "alderbank")) {
      if (selectedProjects.some(item => item.id === "capstone") && /expenditure|cost|invoice|reconcil/.test(text))
        return companyReport(state, raw, included, false);
      return simple("The selected projects have no matching source records in this review.");
    }
    const report = answerAsk("company", raw);
    const recurrent = /regular|recur|repeated/.test(text) && /supplier|collect/.test(text)
      && report.tables?.some(item => item.title === "Supplier collection performance");
    return { text: recurrent ? report.text + " This record alone does not establish a recurring delay." : report.text,
      tables: report.tables, range: report.range, sources: report.sources };
  }
  if (/projects?|workspace/.test(text)) {
    const rows = included.filter(item => !/\bactive\b/.test(text) || item.subscription !== "Inactive");
    return { text: `${rows.length} project ${rows.length === 1 ? "record" : "records"} in this company workspace.`,
      tables: [table("Projects", ["Project", "Location", "Subscription"], rows.map(item => [item.name, item.location, item.subscription]))] };
  }
  return simple("Ask about company projects, employees, invitations, subscriptions or reports.");
}
