"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dateLabel, Details, LinkButton, Panel, Records, Status } from "@/app/owner/_ui";
import { BrandedSplash } from "@/features/saas/branded-splash";
import { useGuidedProjects } from "@/features/saas/guided-project-store";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { employeeRoles } from "@/lib/saas/forms";
import { guidedInvitationStatus, prepareGuidedCode, useGuidedInvitations, type GuidedInvitation, type InvitationRole } from "./guided-invitation-codes";

type InvitationDetails = Pick<GuidedInvitation, "email" | "role" | "days">;
const expiryFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

export function GuidedProjectManage({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { ready: registrationReady, registration } = useGuidedRegistration();
  const { ready: projectsReady, projects } = useGuidedProjects();
  const { invitations, update } = useGuidedInvitations(registration?.id, projectId);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [generated, setGenerated] = useState<{ id: string; plaintext: string }>();
  const [copyFeedback, setCopyFeedback] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const issuing = useRef(false);
  const [busy, setBusy] = useState(false);
  const ready = registrationReady && projectsReady;
  const project = projects.find(item => item.id === projectId);
  const hasProject = project !== undefined;
  const hasRegistration = registration !== null;

  useEffect(() => {
    if (ready && hasRegistration && !hasProject) router.replace("/app/projects");
  }, [ready, hasRegistration, hasProject, router]);

  const nextExpiry = invitations.reduce((soonest, invitation) => {
    if (!invitation.code || guidedInvitationStatus(invitation, now) !== "active") return soonest;
    return Math.min(soonest, Date.parse(invitation.code.expiresAt));
  }, Infinity);

  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(nextExpiry - Date.now(), 2_147_483_647)));
    return () => window.clearTimeout(timer);
  }, [nextExpiry, now]);

  if (!ready || !registration || !project) return <BrandedSplash />;

  const ownerName = [registration.details.firstName, registration.details.lastName].map(part => part.trim()).filter(Boolean).join(" ");
  const ownerEmail = registration.details.email.trim();
  const activeInvitation = invitations.find(invitation => invitation.id === generated?.id && guidedInvitationStatus(invitation, now) === "active");
  const visibleCode = activeInvitation ? generated : undefined;
  const assignments = [
    ...(ownerName || ownerEmail ? [{ id: "account", cells: [
      ownerName || "—", ownerEmail || "—", "Company Admin", "Browser account",
    ] }] : []),
    ...invitations.filter(invitation => invitation.email && ["draft", "active"].includes(guidedInvitationStatus(invitation, now)))
      .map(invitation => ({ id: invitation.id, cells: ["—", invitation.email, employeeRoles[invitation.role], "Planned"] })),
  ];

  async function generate(details: InvitationDetails, draftId?: string, form?: HTMLFormElement) {
    if (issuing.current) return;
    issuing.current = true;
    setBusy(true);
    setFeedback(undefined);
    setCopyFeedback("");
    try {
      const { plaintext, code, time } = await prepareGuidedCode(details.days);
      const id = draftId ?? window.crypto.randomUUID();
      const stored = update(current => {
        if (!draftId) return [{ ...details, id, createdAt: code.createdAt, code }, ...current];
        if (!current.some(invitation => invitation.id === draftId && !invitation.code)) return null;
        return current.map(invitation => invitation.id === draftId ? { ...invitation, code } : invitation);
      });
      if (!stored) throw new Error();
      setNow(time);
      setGenerated({ id, plaintext });
      setFeedback({ text: "Code generated." });
      form?.reset();
    } catch {
      setFeedback({ text: "The code could not be generated. Try again.", error: true });
    } finally {
      issuing.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const role = String(fields.get("role") ?? "");
    const email = String(fields.get("email") ?? "").trim();
    const days = Number(fields.get("days"));
    if (!Object.hasOwn(employeeRoles, role) || !Number.isInteger(days) || days < 1 || days > 30) return;
    void generate({ role: role as InvitationRole, email, days }, undefined, form);
  }

  async function copyCode() {
    if (!visibleCode) return;
    try {
      await navigator.clipboard.writeText(visibleCode.plaintext);
      setCopyFeedback("Code copied.");
    } catch {
      setCopyFeedback("Select and copy the code.");
    }
  }

  function revoke(id: string) {
    const revokedAt = new Date().toISOString();
    const saved = update(current => {
      const candidate = current.find(invitation => invitation.id === id);
      if (!candidate || guidedInvitationStatus(candidate, Date.now()) !== "active") return null;
      return current.map(invitation => invitation.id === id && invitation.code
        ? { ...invitation, code: { ...invitation.code, revokedAt } } : invitation);
    });
    if (saved) setGenerated(current => current?.id === id ? undefined : current);
    setFeedback(saved ? { text: "Code revoked." } : { text: "The code could not be revoked.", error: true });
  }

  function discardDraft(id: string) {
    const saved = update(current => {
      if (!current.some(invitation => invitation.id === id && !invitation.code)) return null;
      return current.filter(invitation => invitation.id !== id);
    });
    setFeedback(saved ? { text: "Invitation draft discarded." } : { text: "The draft could not be discarded.", error: true });
  }

  return <div className="stack">
    <header className="page-heading">
      <div><p className="eyebrow">Project administration</p><h1>{project.name}</h1></div>
      <LinkButton href="/app/projects">Projects</LinkButton>
    </header>
    <Panel title="Project details">
      <Details caption="Project details" items={[
        { label: "Company", value: registration.details.companyName.trim() || null },
        { label: "Project name", value: project.name },
        { label: "Location", value: project.location || null },
        { label: "Created", value: dateLabel(project.createdAt) },
        { label: "Status", value: <Status value={project.status} /> },
      ]} />
    </Panel>
    <Panel title="Invitation codes" id="invitations">
      <p className="subtle">Browser preview only. Live employee access requires a live invitation.</p>
      <form className="stack" method="post" onSubmit={submit}>
        <div className="form-grid">
          <label className="field">Assigned role
            <select name="role" defaultValue="" required>
              <option value="" disabled>Choose a role</option>
              {Object.entries(employeeRoles).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">Employee email (optional)<input type="email" name="email" maxLength={254} autoComplete="off" /></label>
          <label className="field">Validity (days)<input type="number" name="days" min={1} max={30} defaultValue={7} required /></label>
        </div>
        <div className="actions"><button className="button button-primary" disabled={busy}>Generate code</button></div>
      </form>
      {feedback && <p className={feedback.error ? "notice notice-negative" : "notice notice-positive"}
        role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {visibleCode && activeInvitation?.code && <section className="stack" aria-label="Copy new invitation code">
        <h3>Copy new invitation code</h3>
        <Details caption="Active disclosure" items={[
          { label: "Company", value: registration.details.companyName.trim() || null },
          { label: "Project", value: project.name },
          { label: "Role", value: employeeRoles[activeInvitation.role] },
          { label: "Expires", value: expiryFormat.format(new Date(activeInvitation.code.expiresAt)) },
          { label: "Disclosure", value: "One-time" },
        ]} />
        <Details caption="New invitation code" items={[
          { label: "Code", value: <input className="w-full" aria-label="Employee code" value={visibleCode.plaintext}
            readOnly onFocus={event => event.currentTarget.select()} /> },
          { label: "Assigned role", value: employeeRoles[activeInvitation.role] },
          { label: "Status", value: <Status value="active" /> },
        ]} />
        <div className="actions">
          <button type="button" className="button button-secondary" onClick={() => void copyCode()}>Copy code</button>
          <button type="button" className="button button-ghost" onClick={() => {
            setGenerated(undefined);
            setCopyFeedback("");
            setFeedback(undefined);
          }}>Close and hide the code</button>
          {copyFeedback && <span className="subtle" role="status">{copyFeedback}</span>}
        </div>
      </section>}
      <Records caption="Project invitations" columns={["Employee email", "Assigned role", "Created", "Expires", "Status", "Action"]}
        rows={invitations.map(invitation => {
          const status = guidedInvitationStatus(invitation, now);
          return { id: invitation.id, cells: [
            invitation.email || "—", employeeRoles[invitation.role], dateLabel(invitation.code?.createdAt ?? invitation.createdAt),
            invitation.code ? expiryFormat.format(new Date(invitation.code.expiresAt)) : `${invitation.days} ${invitation.days === 1 ? "day" : "days"}`,
            <Status key="status" value={status} />,
            status === "draft" ? <div key="draft" className="actions">
              <button type="button" className="button button-secondary" disabled={busy} onClick={() => void generate(invitation, invitation.id)}>Generate code for draft</button>
              <button type="button" className="button button-ghost" onClick={() => discardDraft(invitation.id)}>Discard draft</button>
            </div> : status === "active" ? <button key="revoke" type="button" className="button button-ghost" onClick={() => revoke(invitation.id)}>Revoke code</button> : "—",
          ] };
        })} empty="No project invitations" />
    </Panel>
    <Panel title="Project access" id="access">
      <Records caption="Project access assignments" columns={["Person", "Email", "Role", "Assignment"]}
        rows={assignments} empty="No project access assignments" />
    </Panel>
  </div>;
}
