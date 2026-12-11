"use client";

import { type FormEvent, type ReactNode, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState, Field, Notice, PageTitle } from "@/components/ui";
import { demoUsers, formatDate, newId, useDemo } from "@/lib/demo";
import type { DocumentKind, Membership, Project, Role } from "@/lib/models";
import { roleLink, roleNames } from "@/lib/navigation";
import { documentLabels, fictionalPersonalDetails, getPerson, isFictionalEmail, makePerson, placeholderDocument } from "@/lib/people";
import { useDemoSession } from "@/lib/session";
import { projectRoles } from "./company";
import { ProfileAvatar } from "./profile";

type Demo = ReturnType<typeof useDemo>;
type Employment = NonNullable<Membership["employment"]>;
type AccessDraft = {
  projectId: string;
  email: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  avatar?: string;
  role?: Role;
  employment?: Employment;
  resubmitId?: string;
};
type Invite = { project: Project; token?: string };
const DRAFT_KEY = "siteflow-demo-access-request-v2";
const DRAFT_EVENT = "siteflow-demo:access-draft";
const APPLICANT_KEY = "siteflow-demo:own-access-request-v1";
let applicantProof: string | null | undefined;
const passcode = "siteflow";

function accessPath(view: string, query?: Record<string, string>) {
  return `/access/${view}${query ? `?${new URLSearchParams(query).toString()}` : ""}`;
}

function invitePath(view: string, { project, token }: Invite) {
  return accessPath(view, { project: project.id, ...(token ? { invite: token } : {}) });
}

/** Preserves project-specific demo links without implying secure production invitations. */
function validInvitation(project: Project, token?: string) {
  return !token || token === `demo-${project.id}`;
}

function formValue(data: FormData, key: string) {
  return String(data.get(key) ?? "").trim();
}

function formError(error: unknown) {
  return error instanceof Error ? error.message : "Could not save this change.";
}

function membershipPath(member: Membership) {
  return accessPath(member.status === "pending" ? "pending" : member.status, { id: member.id, project: member.projectId });
}

function profileFor(demo: Demo, member: Membership, role: Role) {
  return (member.userId && demo.data.profiles?.find(person => person.id === member.userId))
    || demo.data.profiles?.find(person => person.email.toLowerCase() === member.email.toLowerCase()
      && person.companyId === demo.data.company.id)
    || getPerson(demo.data, role, member.projectId, { profileId: member.userId ?? member.id, role, projectId: member.projectId, mode: "signed-in" });
}

function subscribeDraft(onChange: () => void) {
  window.addEventListener(DRAFT_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DRAFT_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readDraftSnapshot(): string | null | undefined {
  try {
    return sessionStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function readApplicantProof(): string | null {
  if (typeof window === "undefined") return null;
  if (applicantProof !== undefined) return applicantProof;
  try {
    applicantProof = sessionStorage.getItem(APPLICANT_KEY);
  } catch {
    applicantProof = null;
  }
  return applicantProof;
}

function setApplicantProof(id: string | null) {
  applicantProof = id;
  try {
    if (id) sessionStorage.setItem(APPLICANT_KEY, id);
    else sessionStorage.removeItem(APPLICANT_KEY);
  } catch {
    // A tab can continue with its in-memory demonstration state.
  }
  window.dispatchEvent(new Event(DRAFT_EVENT));
}

function saveDraft(draft: AccessDraft | null) {
  if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  else sessionStorage.removeItem(DRAFT_KEY);
  window.dispatchEvent(new Event(DRAFT_EVENT));
}

function useAccessDraft(projectId: string) {
  const snapshot = useSyncExternalStore(subscribeDraft, readDraftSnapshot, () => undefined);
  if (snapshot == null) return snapshot;
  try {
    const record = JSON.parse(snapshot) as AccessDraft;
    return record.projectId === projectId && typeof record.email === "string" && isFictionalEmail(record.email) ? record : null;
  } catch {
    return null;
  }
}

function SignIn({ demo, invite }: { demo: Demo; invite?: Invite }) {
  const router = useRouter();
  const { setSession, signOut } = useDemoSession();
  const [error, setError] = useState("");
  const [email, setEmail] = useState(invite ? "" : demo.data.company.email);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const typedEmail = email.trim().toLowerCase();
    if (!isFictionalEmail(typedEmail)) return setError("Enter a work email ending in .example.");
    if (formValue(fields, "passcode") !== passcode) return setError("Enter the demo passcode siteflow.");
    if (!invite && typedEmail === demo.data.company.email.toLowerCase()) {
      const person = getPerson(demo.data, "main-manager");
      if (!person) return setError("No manager profile is available for this account.");
      setApplicantProof(null);
      setSession({ profileId: person.id, role: "main-manager", mode: "signed-in" });
      router.push(roleLink("main-manager"));
      return;
    }
    const owner = !invite && demoUsers.find(user => user.roles.includes("platform-owner") && user.email === typedEmail);
    if (owner) {
      setApplicantProof(null);
      setSession({ profileId: owner.id, role: "platform-owner", mode: "signed-in" });
      router.push(roleLink("platform-owner"));
      return;
    }
    const owned = new Set(demo.data.projects.filter(project => project.companyId === demo.data.company.id).map(project => project.id));
    const memberships = demo.data.memberships.filter(member => member.email.toLowerCase() === typedEmail
      && owned.has(member.projectId) && (!invite || member.projectId === invite.project.id));
    const approved = memberships.find(member => member.status === "approved" && member.projectId === demo.projectId)
      ?? memberships.find(member => member.status === "approved");
    if (approved?.role) {
      const person = profileFor(demo, approved, approved.role);
      if (!person) return setError("This approved role does not have a profile.");
      demo.setProjectId(approved.projectId);
      setApplicantProof(null);
      setSession({ profileId: person.id, role: approved.role, projectId: approved.projectId, mode: "signed-in" });
      router.push(roleLink(approved.role));
      return;
    }
    const request = [...memberships].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))[0];
    if (request) {
      signOut();
      setApplicantProof(request.id);
      router.push(membershipPath(request));
      return;
    }
    const profile = invite && demo.data.profiles?.find(person =>
      person.companyId === demo.data.company.id && person.email.toLowerCase() === typedEmail);
    if (invite && profile) {
      try {
        setApplicantProof(null);
        signOut();
        saveDraft({ projectId: invite.project.id, email: typedEmail, firstName: profile.firstName,
          middleName: profile.middleName, lastName: profile.lastName, avatar: profile.avatar });
        router.push(invitePath("personal-details", invite));
      } catch (problem) {
        setError(formError(problem));
      }
      return;
    }
    setError(invite ? "This account has no request for the invited project." : "No account matches that email in this company.");
  }

  return <div className="stack">
    <PageTitle title={invite ? "Sign in to accept invitation" : "Sign in"} subtitle={invite?.project.name ?? "SiteFlow"} />
    <Card title="Your account">
      <form method="post" className="stack" onSubmit={submit}>
        <Field label="Work email"><input type="email" value={email} onChange={event => setEmail(event.target.value)}
          autoComplete="off" placeholder="priya.shah@alderfield.example" required /></Field>
        <Field label="Demo passcode" hint="Use siteflow."><input type="password" name="passcode" autoComplete="off" required /></Field>
        {error && <Notice title="Unable to sign in" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Sign in</Button>
          {invite ? <ActionLink href={invitePath("employee", invite)} variant="secondary">Register</ActionLink> : <>
            <ActionLink href={accessPath("register")} variant="secondary">Register a company</ActionLink>
            <ActionLink href="/" variant="secondary">Demo workspaces</ActionLink>
          </>}
        </div>
      </form>
    </Card>
  </div>;
}

function RegisterCompany({ demo }: { demo: Demo }) {
  const router = useRouter();
  const { setSession } = useDemoSession();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const name = formValue(values, "company");
    const registrationNumber = formValue(values, "registration").toUpperCase();
    const contactName = formValue(values, "contact");
    const email = formValue(values, "email").toLowerCase();
    if (!name || !contactName) return setError("Enter a fictional company name and representative.");
    if (!/^[A-Z0-9]{8}$/.test(registrationNumber)) return setError("Enter an eight-character company registration number.");
    if (!isFictionalEmail(email)) return setError("Enter a work email ending in .example.");
    if (formValue(values, "passcode") !== passcode) return setError("Enter the demo passcode siteflow.");

    const id = newId("company");
    const profileId = newId("user");
    try {
      demo.update(draft => {
        if ([draft.company, ...draft.ownerCompanies].some(item =>
          item.registrationNumber.toUpperCase() === registrationNumber || item.email.toLowerCase() === email)) {
          throw new Error("This registration number or email is already on file.");
        }
        const registeredAt = new Date().toISOString();
        draft.ownerCompanies.push(draft.company);
        draft.company = { id, name, registrationNumber, contactName, email, registeredAt };
        draft.activeProjectId = undefined;
        (draft.profiles ??= []).push(makePerson({ id: profileId, companyId: id, name: contactName, email, registeredAt }));
        draft.notifications.push({
          id: newId("notice"), companyId: id, type: "registration", title: "Company registered",
          body: `${name} registered a demonstration company account.`, createdAt: registeredAt, read: false, referenceId: id,
        });
      });
      setApplicantProof(null);
      setSession({ profileId, role: "main-manager", mode: "signed-in" });
      router.push(accessPath("registered"));
    } catch (problem) {
      setError(formError(problem));
    }
  }

  return <div className="stack">
    <PageTitle title="Register your company" />
    <Card title="Company and account">
      <form method="post" onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="Company name"><input name="company" placeholder="Harbourline Civils Ltd" maxLength={120} required /></Field>
          <Field label="Companies House registration number"><input name="registration" placeholder="08976124" maxLength={8} required /></Field>
          <Field label="Full name"><input name="contact" autoComplete="off" placeholder="Rowan Taylor" maxLength={120} required /></Field>
          <Field label="Work email" hint="Use an address ending in .example."><input name="email" type="email"
            autoComplete="off" placeholder="rowan@harbourline.example" required /></Field>
          <Field label="Demo passcode" hint="Use siteflow."><input name="passcode" type="password" autoComplete="off" required /></Field>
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
    <Card title="Company account">
      <DetailList items={[
        { label: "Company", value: demo.data.company.name },
        { label: "Registration number", value: demo.data.company.registrationNumber },
        { label: "Authorised representative", value: demo.data.company.contactName },
        { label: "Work email", value: demo.data.company.email },
      ]} />
      <div className="actions">
        <ActionLink href={roleLink("main-manager", "create-project")}>Create your first project</ActionLink>
        <ActionLink variant="secondary" href={roleLink("main-manager")}>Open company workspace</ActionLink>
      </div>
    </Card>
  </div>;
}

function InvitationHeading({ demo, invite, stage, title }: { demo: Demo; invite: Invite; stage: number; title: string }) {
  const documents = demo.data.documentRequirements?.[invite.project.companyId]?.length ?? 0;
  const steps = ["Account", "Personal details", "Employment", ...(documents ? ["Documents"] : [])];
  return <>
    <PageTitle title={title} subtitle={`${demo.data.company.name} / ${invite.project.name}`} />
    <nav aria-label="Registration steps" className="flex flex-wrap gap-2">
      {steps.map((step, index) => <span key={step} aria-current={index + 1 === stage ? "step" : undefined}>
        <Badge tone={index + 1 === stage ? "positive" : "neutral"}>{`${index + 1}. ${step}`}</Badge>
      </span>)}
    </nav>
  </>;
}

function EmployeeAccount({ demo, invite }: { demo: Demo; invite: Invite }) {
  const router = useRouter();
  const { signOut } = useDemoSession();
  const saved = useAccessDraft(invite.project.id);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = formValue(fields, "email").toLowerCase();
    const names = formValue(fields, "fullName").split(/\s+/).filter(Boolean);
    if (names.length < 2) return setError("Enter a fictional first name and surname.");
    if (!isFictionalEmail(email)) return setError("Enter a work email ending in .example.");
    if (formValue(fields, "passcode") !== passcode || formValue(fields, "confirm") !== passcode) {
      return setError("Enter siteflow in both demo passcode fields.");
    }
    const prior = demo.data.memberships.find(member => member.projectId === invite.project.id && member.email.toLowerCase() === email);
    if (prior) {
      signOut();
      setApplicantProof(prior.id);
      router.push(membershipPath(prior));
      return;
    }
    try {
      const existing = saved?.email === email ? saved : undefined;
      const [firstName, ...rest] = names;
      const lastName = rest.pop();
      saveDraft({ ...existing, projectId: invite.project.id, email, firstName, middleName: rest.join(" "), lastName });
      setApplicantProof(null);
      signOut();
      router.push(invitePath("personal-details", invite));
    } catch (problem) {
      setError(formError(problem));
    }
  }
  return <div className="stack">
    <InvitationHeading demo={demo} invite={invite} stage={1} title={`Join ${invite.project.name}`} />
    <Card title="Employee account">
      <form method="post" onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="Full name"><input name="fullName" autoComplete="off" maxLength={120}
            defaultValue={[saved?.firstName, saved?.middleName, saved?.lastName].filter(Boolean).join(" ")}
            placeholder="Jamie Reed" required /></Field>
          <Field label="Phone (demo)"><input readOnly value={fictionalPersonalDetails.phone} /></Field>
          <Field label="Work email" hint="Use an address ending in .example."><input name="email" type="email"
            defaultValue={saved?.email} placeholder="jamie.reed@join.example" autoComplete="off" required /></Field>
          <Field label="Demo passcode" hint="Use siteflow."><input name="passcode" type="password" autoComplete="off" required /></Field>
          <Field label="Confirm demo passcode"><input name="confirm" type="password" autoComplete="off" required /></Field>
        </div>
        {error && <Notice title="Registration could not continue" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Continue to personal details</Button>
          <ActionLink variant="secondary" href={invitePath("employee-login", invite)}>Use an existing account</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function PersonalDetails({ demo, invite, draft }: { demo: Demo; invite: Invite; draft: AccessDraft }) {
  const router = useRouter();
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const firstName = formValue(fields, "firstName");
    const middleName = formValue(fields, "middleName");
    const lastName = formValue(fields, "lastName");
    const selectedAvatar = formValue(fields, "avatar");
    const avatar = ["initials", "silhouette", "ring"].includes(selectedAvatar) ? selectedAvatar : "initials";
    if (!firstName || !lastName) return setError("Enter a fictional first name and surname.");
    try {
      saveDraft({ ...draft, firstName, middleName, lastName, avatar });
      router.push(invitePath("role-request", invite));
    } catch (problem) {
      setError(formError(problem));
    }
  }
  return <div className="stack">
    <InvitationHeading demo={demo} invite={invite} stage={2} title="Personal details" />
    <Card>
      <form method="post" onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="First name"><input name="firstName" defaultValue={draft.firstName} autoComplete="off" maxLength={60} required /></Field>
          <Field label="Middle name"><input name="middleName" defaultValue={draft.middleName} autoComplete="off" maxLength={60} /></Field>
          <Field label="Surname"><input name="lastName" defaultValue={draft.lastName} autoComplete="off" maxLength={60} required /></Field>
          <Field label="Date of birth (demo)"><input readOnly value={formatDate(fictionalPersonalDetails.birthDate)} /></Field>
          <Field label="Phone (demo)"><input readOnly value={fictionalPersonalDetails.phone} /></Field>
          <Field label="Address (demo)"><input readOnly value={fictionalPersonalDetails.address} /></Field>
          <Field label="Postcode (demo)"><input readOnly value={fictionalPersonalDetails.postcode} /></Field>
          <Field label="Profile image"><select name="avatar" defaultValue={draft.avatar ?? ""}>
            <option value="initials">Initials</option><option value="silhouette">Profile outline</option><option value="ring">Outlined initials</option>
          </select></Field>
        </div>
        {error && <Notice title="Personal details could not be saved" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Continue to employment</Button>
          <ActionLink variant="secondary" href={invitePath("employee", invite)}>Back</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function submitRequest(demo: Demo, invite: Invite, request: AccessDraft, selectedDocuments: DocumentKind[]) {
  const project = invite.project;
  const { firstName, lastName, middleName, role, employment } = request;
  if (!firstName || !lastName || !role || !projectRoles.includes(role) || !employment) {
    throw new Error("Complete your personal and employment details.");
  }

  const name = [firstName, middleName, lastName].filter(Boolean).join(" ");
  if (request.resubmitId && request.resubmitId !== readApplicantProof()) {
    throw new Error("Sign in to resubmit your request.");
  }
  const id = request.resubmitId ?? newId("membership");
  const date = new Date().toISOString();
  demo.update(data => {
    if (!data.projects.some(item => item.id === project.id && item.companyId === data.company.id)) {
      throw new Error("This project invitation is no longer available.");
    }
    const requirements = data.documentRequirements?.[project.companyId] ?? [];
    if (requirements.some(kind => !selectedDocuments.includes(kind))) throw new Error("Select each required demo document.");
    const existing = data.memberships.find(member =>
      member.projectId === project.id && member.email.toLowerCase() === request.email);
    if (existing && (existing.id !== request.resubmitId || existing.status !== "action-required")) {
      throw new Error("A request already exists for this employee and project.");
    }
    if (!existing && request.resubmitId) throw new Error("The original request is unavailable.");
    const profiles = data.profiles ??= [];
    const person = profiles.find(profile => profile.companyId === project.companyId && profile.email.toLowerCase() === request.email)
      ?? makePerson({ id: existing?.userId ?? newId("user"), companyId: project.companyId, name,
        email: request.email, registeredAt: date, ...fictionalPersonalDetails, documents: [] });
    if (!profiles.some(profile => profile.id === person.id)) profiles.push(person);
    Object.assign(person, { firstName, middleName, lastName, avatar: request.avatar, ...fictionalPersonalDetails });
    person.documents = [
      ...person.documents.filter(document => !requirements.includes(document.kind)),
      ...requirements.map(kind => person.documents.find(document => document.kind === kind && document.status === "verified")
        ?? placeholderDocument(kind)),
    ];
    const entry: Membership = {
      id, userId: person.id, projectId: project.id, name, email: request.email, requestedRole: role, employment,
      status: "pending", requestedAt: date,
    };
    if (existing) data.memberships = data.memberships.map(member => member.id === existing.id ? entry : member);
    else data.memberships.push(entry);

    (data.activity ??= []).push({
      id: newId("activity"), profileId: person.id, projectId: project.id, category: "submission",
      label: existing ? "Access request resubmitted" : "Access request submitted", reference: id, createdAt: date,
    });
  });

  setApplicantProof(id);
  try { saveDraft(null); } catch { /* The submitted request is already saved. */ }
  return accessPath("pending", { id, project: project.id });
}

function EmploymentDetails({ demo, invite, draft }: { demo: Demo; invite: Invite; draft: AccessDraft }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [type, setType] = useState<Employment["type"]>(draft.employment?.type ?? "direct");
  const docs = demo.data.documentRequirements?.[invite.project.companyId] ?? [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const role = formValue(fields, "role") as Role;
    if (!projectRoles.includes(role)) return setError("Choose a role to request.");
    const employer = type === "direct" ? demo.data.company.name : formValue(fields, "employer");
    if (!employer) return setError("Enter a fictional employer name.");
    const employment: Employment = { type, employer, startDate: formValue(fields, "start") || undefined };
    const next = { ...draft, role, employment };
    try {
      if (docs.length) {
        saveDraft(next);
        router.push(invitePath("documents", invite));
      } else {
        router.push(submitRequest(demo, invite, next, []));
      }
    } catch (problem) {
      setError(formError(problem));
    }
  }

  return <div className="stack">
    <InvitationHeading demo={demo} invite={invite} stage={3} title="Employment" />
    <Card>
      <form method="post" onSubmit={submit} className="stack">
        <div className="form-grid">
          <Field label="Employment type"><select name="type" value={type} onChange={event => setType(event.target.value as Employment["type"])}>
            <option value="direct">Direct employee</option><option value="agency">Agency worker</option>
            <option value="subcontractor">Subcontractor</option>
          </select></Field>
          {type === "direct" ? <Field label="Employer"><input readOnly value={demo.data.company.name} /></Field>
            : <Field label="Employer or agency"><input name="employer" maxLength={120} defaultValue={draft.employment?.employer}
              placeholder="Fictional company" required /></Field>}
          <Field label="Requested role"><select name="role" defaultValue={draft.role ?? "supervisor"} required>
            {projectRoles.map(role => <option key={role} value={role}>{roleNames[role]}</option>)}
          </select></Field>
          <Field label="Proposed start date"><input name="start" type="date" defaultValue={draft.employment?.startDate} /></Field>
        </div>
        {error && <Notice title="Employment could not be saved" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">{docs.length ? "Continue to documents" : "Submit access request"}</Button>
          <ActionLink variant="secondary" href={invitePath("personal-details", invite)}>Back</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function Documents({ demo, invite, draft }: { demo: Demo; invite: Invite; draft: AccessDraft }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const requirements = demo.data.documentRequirements?.[invite.project.companyId] ?? [];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = new FormData(event.currentTarget).getAll("document") as DocumentKind[];
    try {
      router.push(submitRequest(demo, invite, draft, selected));
    } catch (problem) {
      setError(formError(problem));
    }
  }
  return <div className="stack">
    <InvitationHeading demo={demo} invite={invite} stage={4} title="Required documents" />
    <Card>
      <form method="post" onSubmit={submit} className="stack">
        <p className="subtle">Select demo placeholders only.</p>
        {requirements.map(kind => <label key={kind} className="flex items-center gap-3">
          <input className="w-auto shrink-0" type="checkbox" name="document" value={kind} required />
          <span>{documentLabels[kind]}</span>
        </label>)}
        {error && <Notice title="Could not submit request" tone="negative">{error}</Notice>}
        <div className="actions">
          <Button type="submit">Submit access request</Button>
          <ActionLink variant="secondary" href={invitePath("role-request", invite)}>Back</ActionLink>
        </div>
      </form>
    </Card>
  </div>;
}

function DraftStage({ invite, children }: { invite: Invite; children: (draft: AccessDraft) => ReactNode }) {
  const draft = useAccessDraft(invite.project.id);
  if (draft === undefined) return <Card><p role="status">Loading…</p></Card>;
  if (!draft) return <EmptyState title="Start with your invitation"
    action={<ActionLink href={invitePath("employee", invite)}>Register employee</ActionLink>} />;
  return children(draft);
}

function AccessStatus({ demo, member, project }: { demo: Demo; member: Membership; project: Project }) {
  const router = useRouter();
  const { setSession } = useDemoSession();
  const [error, setError] = useState("");
  const approved = member.status === "approved" ? member.role : undefined;
  const rejected = member.status === "rejected";
  const action = member.status === "action-required";

  function openApproved() {
    if (!approved) return;
    const profile = profileFor(demo, member, approved);
    if (!profile) return setError("This approved role does not have a profile.");
    demo.setProjectId(project.id);
    setApplicantProof(null);
    setSession({ profileId: profile.id, role: approved, projectId: project.id, mode: "signed-in" });
    router.push(roleLink(approved));
  }

  function resubmit() {
    const existing = demo.data.profiles?.find(person => person.id === member.userId && person.companyId === project.companyId);
    const [first, ...rest] = member.name.split(" ");
    try {
      saveDraft({
        projectId: project.id, email: member.email,
        firstName: existing?.firstName ?? first, middleName: existing?.middleName,
        lastName: existing?.lastName ?? rest.join(" "), avatar: existing?.avatar,
        role: member.requestedRole, employment: member.employment, resubmitId: member.id,
      });
      router.push(invitePath("personal-details", { project }));
    } catch (problem) {
      setError(formError(problem));
    }
  }

  const title = approved ? "Project access approved" : action ? "Action required" : rejected ? "Project access declined" : "Awaiting approval";
  return <div className="stack">
    <PageTitle title={title} subtitle={project.name} />
    {action && <Notice title="Change requested" tone="warning">{member.actionNote ?? "Review your details and resubmit your request."}</Notice>}
    <Card title="Your request">
      <DetailList items={[
        { label: "Applicant", value: member.name }, { label: "Requested role", value: roleNames[member.requestedRole] },
        ...(approved ? [{ label: "Approved role", value: roleNames[approved] }] : []),
        { label: "Requested on", value: formatDate(member.requestedAt) },
        { label: "Status", value: <Badge tone={approved ? "positive" : rejected ? "negative" : "warning"}>
          {approved ? "Approved" : action ? "Action required" : rejected ? "Declined" : "Pending review"}
        </Badge> },
      ]} />
      {error && <Notice title="Could not continue" tone="negative">{error}</Notice>}
      <div className="actions">
        {approved && <Button onClick={openApproved}>Open approved workspace</Button>}
        {action && <Button onClick={resubmit}>Review and resubmit</Button>}
        {!approved && <ActionLink href={accessPath("application-profile", { id: member.id, project: project.id })} variant="secondary">
          <span aria-hidden="true" className="inline-block mr-1">◉</span> My profile
        </ActionLink>}
        <ActionLink href={accessPath("login")} variant="secondary">Return to sign in</ActionLink>
      </div>
    </Card>
  </div>;
}

function ApplicantProfile({ demo, member, project }: { demo: Demo; member: Membership; project: Project }) {
  const person = profileFor(demo, member, member.requestedRole);
  if (!person) return <EmptyState title="Profile unavailable" action={<ActionLink href={membershipPath(member)}>Back to request</ActionLink>} />;
  const state = member.status === "pending" ? "Pending review" : member.status === "action-required" ? "Action required" : "Declined";
  return <div className="stack">
    <PageTitle title="My profile" action={<ActionLink href={membershipPath(member)} variant="secondary">Back to request</ActionLink>} />
    <div className="detail-grid">
      <Card title={member.name} action={<ProfileAvatar profile={person} />}>
        <DetailList items={[
          { label: "Work email", value: person.email }, { label: "Phone", value: person.phone },
          { label: "Date of birth", value: person.birthDate ? formatDate(person.birthDate) : "—" },
          { label: "Address", value: person.address }, { label: "Postcode", value: person.postcode },
        ]} />
      </Card>
      <Card title="Project access">
        <DetailList items={[
          { label: "Company", value: demo.data.company.name }, { label: "Project", value: project.name },
          { label: "Requested role", value: roleNames[member.requestedRole] }, { label: "Status", value: state },
        ]} />
      </Card>
    </div>
    <Card title="Documents">
      <DataTable label="Submitted documents" rows={person.documents} rowKey={document => document.id} search={false} empty="No documents submitted." columns={[
        { key: "kind", label: "Document", minWidth: 140, wrap: "words", render: document => documentLabels[document.kind] },
        { key: "expiresOn", label: "Expiry", wrap: "nowrap", render: document => document.expiresOn ? formatDate(document.expiresOn) : "—" },
        { key: "status", label: "Status", render: document => <Badge tone={document.status === "verified" ? "positive" : "warning"}>
          {document.status === "verified" ? "Verified" : document.status === "action-required" ? "Action required" : "Pending"}
        </Badge> },
      ]} />
    </Card>
  </div>;
}

const aliases: Record<string, string> = {
  demoWorkspaces: "launcher", companyRegistration: "register", companyRegistered: "registered",
  "company-registration": "register", "company-registered": "registered",
  employeeInvite: "employee", employeeSignIn: "employee-login", roleRequest: "role-request",
  employment: "role-request", personal: "personal-details", "employee-registration": "employee", "request-role": "role-request",
  awaitingApproval: "pending", accessApproved: "approved", accessRejected: "rejected",
  "awaiting-approval": "pending", "access-approved": "approved", "access-rejected": "rejected",
};

export function AccessFeature({ view }: { view: string; role?: Role }) {
  const demo = useDemo();
  const { session } = useDemoSession();
  const proof = useSyncExternalStore(subscribeDraft, readApplicantProof, () => null);
  const search = useSearchParams();
  const screen = aliases[view] ?? view;
  const projectId = search.get("project");
  const token = search.get("invite") ?? undefined;
  const projects = demo.data.projects.filter(project => project.companyId === demo.data.company.id);
  const selected = projects.find(project => project.id === projectId && validInvitation(project, token));
  const member = demo.data.memberships.find(item =>
    item.id === search.get("id") && (!projectId || item.projectId === projectId));
  const requestProject = projects.find(project => project.id === member?.projectId);
  if (screen === "register") return <RegisterCompany demo={demo} />;
  if (screen === "registered") return <CompanyRegistered demo={demo} />;
  if (screen === "launcher") return <PageTitle title="Demo workspaces" action={<ActionLink href="/">Open demo workspaces</ActionLink>} />;
  if (["pending", "approved", "rejected", "action-required", "application-profile"].includes(screen)) {
    const isApplicant = Boolean(member && (proof === member.id || (
      session?.mode === "signed-in" && member.status === "approved" && member.userId === session.profileId
    )));
    if (!member || !requestProject || !isApplicant) {
      return <EmptyState title="Sign in to view your request" action={<ActionLink href={accessPath("login")}>Sign in</ActionLink>} />;
    }
    return screen === "application-profile" && member.status !== "approved"
      ? <ApplicantProfile demo={demo} member={member} project={requestProject} />
      : <AccessStatus demo={demo} member={member} project={requestProject} />;
  }
  if (["employee", "employee-login", "personal-details", "role-request", "documents"].includes(screen)) {
    if (!selected) return <EmptyState title="Project invitation unavailable"
      action={<ActionLink href={accessPath("login")}>Back to sign in</ActionLink>} />;
    const invite = { project: selected, token };
    if (screen === "employee") return <EmployeeAccount key={selected.id} demo={demo} invite={invite} />;
    if (screen === "employee-login") return <SignIn key={selected.id} demo={demo} invite={invite} />;
    if (screen === "personal-details") return <DraftStage invite={invite}>{draft =>
      <PersonalDetails demo={demo} invite={invite} draft={draft} />}</DraftStage>;
    if (screen === "documents") return <DraftStage invite={invite}>{draft =>
      <Documents demo={demo} invite={invite} draft={draft} />}</DraftStage>;
    return <DraftStage invite={invite}>{draft =>
      <EmploymentDetails demo={demo} invite={invite} draft={draft} />}</DraftStage>;
  }
  return <SignIn key={screen} demo={demo} />;
}
