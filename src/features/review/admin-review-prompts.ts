import { answerAsk, type AskReply, type AskTable } from "./ask-engine";
import { ownerMetrics, pounds, projectName, reviewCompany, roleLabel, type AdminDraft, type AdminReviewRole, type AdminReviewState } from "./admin-review-data";

export const adminSuggestions = {
  company: [
    "Generate three traffic marshal invitation codes for Capstone",
    "Generate three supervisor invitation codes for Rochester",
    "Generate a procurement invitation",
    "Invite another company administrator",
    "Create a project called Rochester",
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

function projectFrom(state: AdminReviewState, text: string) {
  return state.projects.find(project => {
    const name = project.name.toLocaleLowerCase();
    return text.includes(name) || (name.includes(" ") && new RegExp(`\\b${name.split(" ")[0].replace(/[^a-z\d]/g, "")}\\b`).test(text));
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

function countFrom(text: string) {
  const count = text.match(/\b\d+\b(?=\s+(?:traffic|supervisor|procurement|employee|invitation))/)?.[0];
  if (count) return count;
  const words = { one: "1", two: "2", three: "3", four: "4", five: "5" };
  const word = Object.keys(words).find(item => new RegExp(`\\b${item}\\b`).test(text));
  return word ? words[word as keyof typeof words] : "1";
}

function answerDraft(draft: AdminDraft): AdminAnswer {
  const fields = draft.fields;
  let message: string;
  switch (draft.operation) {
    case "create_project":
      message = !fields.name ? "What is the project name?" : !fields.location ? "Where is the project located?" : "Review the new project before confirming.";
      break;
    case "generate_employee_invitation":
      message = !fields.project ? "Which project should this invitation be assigned to?"
        : !fields.role ? "Which role should the invitation grant?" : "Review the invitation scope and expiry before confirming.";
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
  const member = state.memberships.find(item => text.includes(item.name.toLocaleLowerCase()) || text.includes(item.id.toLocaleLowerCase()));
  const company = state.companies.find(item => text.includes(item.name.toLocaleLowerCase()) || text.includes(item.id.toLocaleLowerCase()));
  const project = projectFrom(state, text);
  if (draft.operation === "create_project") {
    if (!fields.name) fields.name = raw;
    else if (!fields.location) fields.location = raw.replace(/^(in|at)\s+/i, "");
  } else if (draft.operation === "generate_employee_invitation" || draft.operation === "assign_project_membership") {
    if (member && !fields.membership) fields.membership = member.id;
    if (project && !fields.project) fields.project = project.id;
    if (!fields.role) fields.role = requestedRole(text);
  } else if (draft.operation === "revoke_project_membership" && member) {
    fields.membership = member.id;
  } else if (draft.operation === "revoke_invitation") {
    fields.invitation = state.invitations.find(item => text.includes(item.id.toLowerCase()))?.id ?? fields.invitation;
  } else if (draft.operation === "review_company_registration" && company) {
    fields.company = company.id;
  }
  return answerDraft({ ...draft, fields });
}

function ownerAnswer(state: AdminReviewState, raw: string, draft?: AdminDraft | null): AdminAnswer {
  const text = raw.toLocaleLowerCase();
  if (/orders?|visitors?|traffic|hire|tenant operational|project expenditure|customer financial|deliver|invitation|invite|employee access|assign.*role|create.*project/.test(text))
    return simple("This Platform Owner workspace can access SaaS account and subscription records. Customer operational and financial records are restricted.");
  if (/approve|prepare approval/.test(text)) {
    const company = state.companies.find(item => text.includes(item.name.toLocaleLowerCase()) || text.includes(item.id.toLocaleLowerCase()));
    return answerDraft({ operation: "review_company_registration", fields: { company: company?.id ?? "" } });
  }
  if (draft) return followUp(state, draft, raw);
  if (/await|verif|pending/.test(text)) {
    const pending = state.companies.filter(item => item.status === "Pending");
    return { text: `${pending.length} registrations await review.`,
      tables: [table("Company verification", ["Reference", "Company", "Email", "Registration"],
        pending.map(item => [item.id, item.name, item.verified ? "Verified" : "Not verified", item.status]))] };
  }
  if (/expir|cancel|failed|payment/.test(text)) {
    const status = /expir/.test(text) ? "Expiring" : /cancel/.test(text) ? "Cancelled" : "Payment failed";
    const matching = state.subscriptions.filter(item => item.state === status);
    return {
      text: matching.length ? `${matching.length} subscription ${matching.length === 1 ? "record" : "records"} match.` : "There are no matching subscription records in the sample.",
      tables: [table("SaaS subscription records", ["Reference", "Company", "Project", "Status", "Monthly amount", "Date"],
        matching.map(item => [item.id, item.company, item.project, item.state, pounds.format(item.monthly), item.date]))],
      sources: matching.map(item => item.id),
    };
  }
  if (/lead|demo|follow/.test(text)) {
    const leads = /demo/.test(text) ? state.leads.filter(item => item.type === "Demo") : state.leads;
    return {
      text: `${leads.length} ${/demo/.test(text) ? "demo requests" : "leads"} recorded in December 2026.`,
      tables: [table("Platform leads", ["Reference", "Company", "Type", "Stage", "Date"],
        leads.map(item => [item.id, item.company, item.type, item.stage, item.date]))], sources: leads.map(item => item.id),
    };
  }
  if (/registered|companies|active|revenue|mrr|arr\b|report|metric|subscription/.test(text)) {
    const { registered, pending, active, mrr, demos } = ownerMetrics(state);
    const summary = /annual|\barr\b/.test(text) ? `Annualised recurring revenue is ${pounds.format(mrr * 12)}.`
      : /monthly|\bmrr\b/.test(text) ? `Monthly recurring revenue is ${pounds.format(mrr)}.`
      : "SaaS activity and recurring revenue for December 2026.";
    return {
      text: summary, range: "December 2026",
      tables: [table("SaaS performance", ["Metric", "Recorded"],
        [["Registered companies", String(registered)], ["Awaiting verification", String(pending)],
          ["Active project subscriptions", String(active)], ["Monthly recurring revenue", pounds.format(mrr)],
          ["Annualised recurring revenue", pounds.format(mrr * 12)], ["Demo requests", String(demos)]])],
      sources: state.subscriptions.filter(item => item.state === "Active" || item.state === "Expiring").map(item => item.id),
    };
  }
  return simple("Ask about company verification, SaaS subscriptions, revenue or leads.");
}

export function answerAdministration(role: AdminReviewRole, raw: string, state: AdminReviewState, previous?: AdminDraft | null): AdminAnswer {
  if (role === "owner") return ownerAnswer(state, raw, previous);
  const text = raw.toLocaleLowerCase().replaceAll("’", "'");
  const project = projectFrom(state, text);
  const member = state.memberships.find(item => text.includes(item.name.toLocaleLowerCase()) || text.includes(item.id.toLocaleLowerCase()));
  if (/platform owner|saas revenue|mrr\b|all companies|other company|foundry|wrenfield|secret|password|database|approv.*company registration|verify a company/.test(text))
    return simple("That request is outside the scope of this company workspace.");
  if (/revoke|withdraw/.test(text) && /invitation|code/.test(text)) {
    const invitation = state.invitations.find(item => text.includes(item.id.toLocaleLowerCase()));
    return answerDraft({ operation: "revoke_invitation", fields: { invitation: invitation?.id ?? "" } });
  }
  if (/revoke|remove/.test(text) && /employee|membership|access/.test(text)) {
    const membership = member && project ? state.memberships.find(item => item.name === member.name && item.project === project.id) : member;
    return answerDraft({ operation: "revoke_project_membership", fields: { membership: membership?.id ?? "" } });
  }
  if (/^(?:please\s+)?(?:assign|grant)\b/.test(text) && /employee|membership|access/.test(text))
    return answerDraft({ operation: "assign_project_membership", fields: { membership: member?.id ?? "", project: project?.id ?? "", role: requestedRole(text) } });
  if (/(?:generate|create|prepare|send|invite)/.test(text) && /invitation|invite|codes?/.test(text)) {
    return answerDraft({ operation: "generate_employee_invitation",
      fields: { project: project?.id ?? "", role: requestedRole(text), count: countFrom(text), days: "7", email: "" } });
  }
  if (/create|add|open/.test(text) && /\bproject\b/.test(text)) {
    const name = raw.match(/\b(?:called|named)\s+(.+?)(?:\s+in\s+(.+))?$/i);
    return answerDraft({ operation: "create_project", fields: { name: name?.[1] ?? "", location: name?.[2] ?? "" } });
  }
  if (previous && !/^(show|list|compare|which|how (much|many)|what)\b/.test(text)) return followUp(state, previous, raw);
  if (/invitation|unused codes/.test(text)) {
    const rows = state.invitations.filter(item => !/unused/.test(text) || item.status === "Unused")
      .filter(item => !project || item.project === project.id);
    return { text: `${rows.length} invitation records match. Previously issued plaintext codes are unavailable.`,
      tables: [table("Invitation records", ["Reference", "Project", "Role", "Expiry", "Status"],
        rows.map(item => [item.id, projectName(state, item.project), roleLabel(item.role), item.expires, item.status]))] };
  }
  if (/employees?|staff|assigned|registered this month/.test(text)) {
    const rows = state.memberships.filter(item => (!project || item.project === project.id)
      && (!/this month/.test(text) || item.registered.endsWith("Dec 2026")));
    return { text: `${rows.length} matching employee assignments for ${project?.name ?? reviewCompany}.`,
      tables: [table("Employee assignments", ["Reference", "Employee", "Project", "Role", "Registered", "Status"],
        rows.map(item => [item.id, item.name, projectName(state, item.project), roleLabel(item.role), item.registered, item.status]))] };
  }
  if (/subscription|renewal|expir/.test(text)) {
    const rows = state.projects.filter(item => (!project || item.id === project.id) && (!/expir/.test(text) || item.subscription === "Expiring"));
    const bill = rows.reduce((total, item) => total + item.monthly, 0);
    return {
      text: /expir/.test(text) ? `${rows.length} project subscriptions nearing renewal.` : `Current monthly subscription amount is ${pounds.format(bill)}.`,
      tables: [table("Company subscriptions", ["Project", "Status", "Renews", "Monthly amount"],
        rows.map(item => [item.name, item.subscription, item.renewal, pounds.format(item.monthly)]))],
    };
  }
  if (/expenditure|management report|cost|compare/.test(text)) {
    return { text: "Recorded invoices total £22,100. Payment records are unavailable in this sample.",
      range: "December 2026",
      tables: [table("Cross-project reconciliation", ["Project", "Invoiced", "Payment records", "Open variances"],
        [["Alderbank Works", "£12,500", "Unrecorded", "1"], ["Capstone Vistry", "£9,600", "Unrecorded", "1"]])],
      sources: ["INV-2118", "INV-2125"] };
  }
  if (/suppliers?|collect|hire|repair|operational activity|delay/.test(text)) {
    const report = answerAsk("company", raw);
    return { text: report.text, tables: report.tables, range: report.range, sources: report.sources };
  }
  if (/projects?|workspace/.test(text)) {
    const rows = state.projects.filter(item => (!project || item.id === project.id) && (!/active/.test(text) || item.subscription !== "Inactive"));
    return { text: `${rows.length} project ${rows.length === 1 ? "record" : "records"} in this company workspace.`,
      tables: [table("Projects", ["Project", "Location", "Subscription"], rows.map(item => [item.name, item.location, item.subscription]))] };
  }
  return simple("Ask about company projects, employees, invitations, subscriptions or reports.");
}
