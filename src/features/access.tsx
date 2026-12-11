"use client";

import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ActionLink, Badge, Button, Card, DetailList, EmptyState, Field, Notice, PageTitle } from "@/components/ui";
import { demoUsers, formatDate, newId, useDemo } from "@/lib/demo";
import type { Membership, Project, Role } from "@/lib/models";
import { roleLink, roleNames } from "@/lib/navigation";
import { projectRoles } from "./company";

type Demo = ReturnType<typeof useDemo>;
type AccessDraft = { projectId: string; name: string; email: string };
const DRAFT_KEY = "siteflow-demo-access-request-v1";
const passcode = "siteflow";

function accessPath(view: string, query?: Record<string, string>) {
  const suffix = query ? "?" + new URLSearchParams(query).toString() : "";
  return `/access/${view}${suffix}`;
}

function formValue(data: FormData, key: string) {
  return String(data.get(key) ?? "").trim();
}

function fictionalEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.example$/i.test(email);
}

function textError(error: unknown) {
  return error instanceof Error ? error.message : "The demonstration could not save this change.";
}

function membershipPath(member: Membership, projectId = member.projectId) {
  const view = member.status === "approved" ? "approved" : member.status === "rejected" ? "rejected" : "pending";
  return accessPath(view, { id: member.id, project: projectId });
}

function SignIn({ demo, project }: { demo: Demo; project?: Project }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [email, setEmail] = useState(project ? "" : demo.data.company.email);

  function go(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const typedEmail = email.trim().toLowerCase();
    if (!fictionalEmail(typedEmail)) return setError("Use a fictional work email ending in .example.");
    if (formValue(fields, "passcode") !== passcode) return setError("The demonstration passcode is siteflow.");
    if (!project && typedEmail === demo.data.company.email.toLowerCase()) {
      router.push(roleLink("main-manager"));
      return;
    }
    if (!project && demoUsers.some(user => user.roles.includes("platform-owner") && user.email === typedEmail)) {
      router.push(roleLink("platform-owner"));
      return;
    }
    const owned = new Set(demo.data.projects.filter(item => item.companyId === demo.data.company.id).map(item => item.id));
    const memberships = demo.data.memberships.filter(member =>
      member.email.toLowerCase() === typedEmail && owned.has(member.projectId) && (!project || member.projectId === project.id));
    const approved = memberships.find(member => member.status === "approved" && member.projectId === demo.projectId)
      ?? memberships.find(member => member.status === "approved");
    if (approved?.role) {
      demo.setProjectId(approved.projectId);
      router.push(roleLink(approved.role));
      return;
    }
    const request = [...memberships].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
    if (request) {
      router.push(membershipPath(request));
      return;
    }
    if (project) {
      const employee = demo.data.memberships.find(member => member.email.toLowerCase() === typedEmail && owned.has(member.projectId));
      if (employee) {
        try {
          sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ projectId: project.id, email: typedEmail, name: employee.name } satisfies AccessDraft));
          router.push(accessPath("role-request", { project: project.id }));
        } catch (error) {
          setError(textError(error));
        }
        return;
      }
    }
    setError(project ? "This account has no access request for the project. Use the employee registration link."
      : "No approved account matches that email in this workspace. Try a demo account or request project access.");
  }

  return <div className="stack">
    <PageTitle title={project ? "Sign in to accept invitation" : "Sign in"} subtitle={project?.name ?? "Construction Operations"} />
    <Card title="Your account">
      <form className="stack" onSubmit={go}>
        <Field label="Work email"><input type="email" value={email} onChange={event => setEmail(event.target.value)}
          autoComplete="off" placeholder="priya.shah@alderfield.example" required /></Field>
        <Field label="Demo passcode" hint="Use siteflow. Demo passcodes are never saved.">
          <input type="password" name="passcode" placeholder="Demo passcode" autoComplete="off" required />
        </Field>
        {error && <Notice title="Unable to sign in" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Sign in</Button>
          {project ? <ActionLink href={accessPath("employee", { project: project.id })} variant="secondary">Register an employee</ActionLink> : <>
            <ActionLink href={accessPath("register")} variant="secondary">Register a company</ActionLink>
            <ActionLink href="/" variant="secondary">Preview demo workspaces</ActionLink>
          </>}
        </div>
      </form>
    </Card>
    <Notice title="Demonstration access">
      Sign-in uses a fictional email and opens the approved role and project. The role launcher lets you switch roles for review.
    </Notice>
  </div>;
}

function RegisterCompany({ demo }: { demo: Demo }) {
  const router = useRouter();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = formValue(values, "company");
    const registrationNumber = formValue(values, "registration").toUpperCase();
    const contactName = formValue(values, "contact");
    const email = formValue(values, "email").toLowerCase();
    if (!name || !contactName) return setError("Enter a fictional company name and representative.");
    if (!/^[A-Z0-9]{8}$/.test(registrationNumber)) return setError("The company registration number should contain eight letters or numbers.");
    if (!fictionalEmail(email)) return setError("Use a fictional work email ending in .example.");
    if (formValue(values, "passcode") !== passcode) return setError("Enter the demonstration passcode siteflow.");
    const id = newId("company");
    try {
      demo.update(draft => {
        if ([draft.company, ...draft.ownerCompanies].some(item =>
          item.registrationNumber.toUpperCase() === registrationNumber || item.email.toLowerCase() === email)) {
          throw new Error("This registration number or email is already on file. Use Sign in.");
        }
        const registeredAt = new Date().toISOString();
        draft.ownerCompanies.push(draft.company);
        draft.company = { id, name, registrationNumber, contactName, email, registeredAt };
        draft.activeProjectId = undefined;
        draft.notifications.push({
          id: newId("notice"), companyId: id, type: "registration", title: "Company registered",
          body: `${name} registered a demonstration company account.`, createdAt: registeredAt, read: false, referenceId: id,
        });
      });
      router.push(accessPath("registered"));
    } catch (error) {
      setError(textError(error));
    }
  }

  return <div className="stack">
    <PageTitle title="Register your company" subtitle="Use fictional company and representative details." />
    <Card title="Company and account">
      <form onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="Company name"><input name="company" placeholder="Harbourline Civils Ltd" maxLength={120} required /></Field>
          <Field label="Companies House registration number"><input name="registration" placeholder="08976124" maxLength={8} required /></Field>
          <Field label="Full name"><input name="contact" autoComplete="off" placeholder="Rowan Taylor" maxLength={120} required /></Field>
          <Field label="Work email" hint="Use an address ending in .example."><input name="email" type="email"
            autoComplete="off" placeholder="rowan@harbourline.example" required /></Field>
          <Field label="Demo passcode" hint="Use siteflow."><input name="passcode" type="password" placeholder="Demo passcode" autoComplete="off" required /></Field>
        </div>
        {error && <Notice title="Company could not be registered" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Register company</Button>
          <ActionLink variant="secondary" href={accessPath("login")}>Back to sign in</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function CompanyRegistered({ demo }: { demo: Demo }) {
  return <div className="stack">
    <PageTitle title="Company registered" subtitle={demo.data.company.name} />
    <Notice title="Your workspace is ready" tone="positive">Create your first project to begin the operational demo.</Notice>
    <Card title="Company account">
      <DetailList items={[
        { label: "Company", value: demo.data.company.name }, { label: "Registration number", value: demo.data.company.registrationNumber },
        { label: "Authorised representative", value: demo.data.company.contactName }, { label: "Work email", value: demo.data.company.email },
      ]} />
      <div className="actions">
        <ActionLink href={roleLink("main-manager", "create-project")}>Create your first project</ActionLink>
        <ActionLink variant="secondary" href={roleLink("main-manager")}>Open company workspace</ActionLink>
      </div>
    </Card>
  </div>;
}

function EmployeeRegistration({ demo, project }: { demo: Demo; project: Project }) {
  const router = useRouter();
  const [error, setError] = useState("");
  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = formValue(values, "name");
    const email = formValue(values, "email").toLowerCase();
    if (!name || !fictionalEmail(email)) return setError("Enter a fictional name and an address ending in .example.");
    if (formValue(values, "passcode") !== passcode) return setError("Enter the demonstration passcode siteflow.");
    const prior = demo.data.memberships.find(item => item.projectId === project.id && item.email.toLowerCase() === email);
    if (prior) {
      router.push(membershipPath(prior));
      return;
    }
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ projectId: project.id, name, email } satisfies AccessDraft));
      router.push(accessPath("role-request", { project: project.id }));
    } catch (error) {
      setError(textError(error));
    }
  }
  return <div className="stack">
    <PageTitle title={`Join ${project.name}`} subtitle={demo.data.company.name} eyebrow="Project invitation" />
    <Card title="Project invitation">
      <DetailList items={[
        { label: "Company", value: demo.data.company.name }, { label: "Project", value: project.name },
        { label: "Invitation scope", value: `${project.name} only` },
      ]} />
    </Card>
    <Card title="Employee account">
      <form onSubmit={next} className="stack">
        <div className="form-grid">
          <Field label="Full name"><input name="name" placeholder="Jamie Reed" maxLength={120} autoComplete="off" required /></Field>
          <Field label="Work email" hint="Use an address ending in .example.">
            <input type="email" name="email" placeholder="jamie.reed@join.example" autoComplete="off" required />
          </Field>
          <Field label="Demo passcode" hint="Use siteflow.">
            <input type="password" name="passcode" placeholder="Demo passcode" autoComplete="off" required />
          </Field>
        </div>
        {error && <Notice title="Registration could not continue" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Continue to role request</Button>
          <ActionLink variant="secondary" href={accessPath("employee-login", { project: project.id })}>Use an existing account</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function subscribeDraft(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readDraftSnapshot(): string | null | undefined {
  try {
    return sessionStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function parseDraft(snapshot: string | null | undefined, projectId: string): AccessDraft | null | undefined {
  if (snapshot == null) return snapshot;
  try {
    const record = JSON.parse(snapshot) as Partial<AccessDraft> | null;
    if (record?.projectId === projectId && typeof record.name === "string"
      && typeof record.email === "string" && fictionalEmail(record.email)) {
      return { projectId, name: record.name, email: record.email };
    }
  } catch {
    // Invalid browser storage can be replaced by restarting the invitation.
  }
  return null;
}

function ReadDraft({ demo, project }: { demo: Demo; project: Project }) {
  const router = useRouter();
  const snapshot = useSyncExternalStore(subscribeDraft, readDraftSnapshot, () => undefined);
  const draft = parseDraft(snapshot, project.id);
  const [message, setMessage] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const role = formValue(new FormData(event.currentTarget), "role") as Role;
    if (!projectRoles.includes(role)) return setMessage("Choose a role to request.");
    const id = newId("membership");
    try {
      demo.update(data => {
        if (!data.projects.some(item => item.id === project.id && item.companyId === data.company.id)) {
          throw new Error("This project invitation is no longer available.");
        }
        if (data.memberships.some(member => member.projectId === project.id && member.email.toLowerCase() === draft.email)) {
          throw new Error("A request already exists for this employee and project. Sign in to check the current status.");
        }
        data.memberships.push({
          id, projectId: project.id, name: draft.name, email: draft.email, requestedRole: role,
          status: "pending", requestedAt: new Date().toISOString(),
        });
      });
      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* The shared request has already been saved. */ }
      router.push(accessPath("pending", { id, project: project.id }));
    } catch (error) {
      setMessage(textError(error));
    }
  }
  return <div className="stack">
    <PageTitle title="Request a project role" subtitle={project.name} eyebrow="Project invitation" />
    {draft === undefined ? <Card><p role="status">Loading your request…</p></Card>
      : !draft ? <EmptyState title="Employee details are required" description="Start with the registration link for this project."
        action={<ActionLink href={accessPath("employee", { project: project.id })}>Register employee</ActionLink>} />
        : <>
          <Card title="Request details">
            <DetailList items={[
              { label: "Name", value: draft.name }, { label: "Company", value: demo.data.company.name },
              { label: "Project", value: project.name },
            ]} />
          </Card>
          <Card title="Access request">
            <form onSubmit={submit} className="stack">
              <Field label="Requested role"><select name="role" defaultValue="supervisor" required>
                {projectRoles.map(role => <option key={role} value={role}>{roleNames[role]}</option>)}
              </select></Field>
              <Notice title="Manager approval">A manager reviews the request and assigns your final project role.</Notice>
              {message && <Notice title="Could not submit request" tone="negative">{message}</Notice>}
              <div className="actions">
                <Button type="submit">Submit access request</Button>
                <ActionLink variant="secondary" href={accessPath("employee", { project: project.id })}>Back to employee registration</ActionLink>
              </div>
            </form>
          </Card>
        </>}
  </div>;
}

function AccessStatus({ demo, member, project }: { demo: Demo; member: Membership; project: Project }) {
  const router = useRouter();
  const approved = member.status === "approved" && member.role;
  const rejected = member.status === "rejected";
  return <div className="stack">
    <PageTitle title={approved ? "Project access approved" : rejected ? "Project access declined" : "Awaiting approval"}
      subtitle={project.name} eyebrow="Project access" />
    <Notice title={approved ? "Approval confirmed" : rejected ? "Request declined" : "Request submitted"}
      tone={approved ? "positive" : rejected ? "neutral" : "warning"}>
      {approved ? `You were assigned the ${roleNames[approved]} role for ${project.name}.`
        : rejected ? "Contact the project manager if you need to discuss the request."
          : `A manager at ${project.name} is reviewing your access request.`}
    </Notice>
    <Card title="Your request">
      <DetailList items={[
        { label: "Applicant", value: member.name }, { label: "Requested role", value: roleNames[member.requestedRole] },
        { label: "Project", value: project.name }, { label: "Requested on", value: formatDate(member.requestedAt) },
        { label: "Status", value: <Badge tone={approved ? "positive" : rejected ? "negative" : "warning"}>
          {approved ? "Approved" : rejected ? "Declined" : "Pending review"}
        </Badge> },
      ]} />
      <div className="actions">
        {approved && <Button onClick={() => { demo.setProjectId(project.id); router.push(roleLink(approved)); }}>
          Open approved workspace
        </Button>}
        <ActionLink href={accessPath("login")} variant="secondary">Return to sign in</ActionLink>
      </div>
    </Card>
  </div>;
}

const aliases: Record<string, string> = {
  demoWorkspaces: "launcher", companyRegistration: "register", companyRegistered: "registered",
  "company-registration": "register", "company-registered": "registered",
  employeeInvite: "employee", employeeSignIn: "employee-login", roleRequest: "role-request",
  "employee-registration": "employee", "request-role": "role-request",
  awaitingApproval: "pending", accessApproved: "approved", accessRejected: "rejected",
  "awaiting-approval": "pending", "access-approved": "approved", "access-rejected": "rejected",
};

export function AccessFeature({ view }: { view: string; role?: Role }) {
  const demo = useDemo();
  const search = useSearchParams();
  const screen = aliases[view] ?? view;
  const projectId = search.get("project") ?? demo.projectId;
  const team = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const selected = team.find(project => project.id === projectId);
  const member = demo.data.memberships.find(item => item.id === search.get("id")
    && team.some(project => project.id === item.projectId) && (!search.get("project") || item.projectId === projectId));
  const requestProject = team.find(project => project.id === member?.projectId);
  if (screen === "register") return <RegisterCompany demo={demo} />;
  if (screen === "registered") return <CompanyRegistered demo={demo} />;
  if (screen === "launcher") return <PageTitle title="Demo workspace launcher" subtitle="Select a role for review."
    action={<ActionLink href="/">Open demo workspaces</ActionLink>} />;
  if (["pending", "approved", "rejected"].includes(screen)) return member && requestProject
    ? <AccessStatus demo={demo} member={member} project={requestProject} />
    : <EmptyState title="Access request unavailable" description="Sign in to check the status of your own request."
      action={<ActionLink href={accessPath("login")}>Return to sign in</ActionLink>} />;
  if (["employee", "employee-login", "role-request"].includes(screen) && !selected) {
    return <EmptyState title="Project invitation unavailable" description="Ask the project manager for a registration link."
      action={<ActionLink href={accessPath("login")}>Back to sign in</ActionLink>} />;
  }
  if (screen === "employee" && selected) return <EmployeeRegistration key={selected.id} demo={demo} project={selected} />;
  if (screen === "role-request" && selected) return <ReadDraft key={selected.id} demo={demo} project={selected} />;
  return <SignIn key={screen} demo={demo} project={screen === "employee-login" ? selected : undefined} />;
}
