"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { dateLabel, Details, LinkButton, Panel, Records, Status } from "@/app/owner/_ui";
import { BrandedSplash } from "@/features/saas/branded-splash";
import { useGuidedProjects } from "@/features/saas/guided-project-store";
import { useGuidedRegistration } from "@/features/saas/guided-registration-store";
import { employeeRoles } from "@/lib/saas/forms";

type DraftRole = keyof typeof employeeRoles;
type InvitationDraft = { id: string; email: string; role: DraftRole; days: number; createdAt: string };

const listeners = new Set<(key: string) => void>();

function readDrafts(key: string) {
  try { return window.localStorage.getItem(key) ?? ""; }
  catch { return ""; }
}

function decodeDrafts(raw: string): InvitationDraft[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) return value.filter(row => row && typeof row.id === "string" && typeof row.email === "string"
      && Object.hasOwn(employeeRoles, row.role) && Number.isInteger(row.days) && typeof row.createdAt === "string");
  } catch { /* An empty or unavailable local store has no invitation drafts. */ }
  return [];
}

function useInvitationDrafts(registrationId: string | undefined, projectId: string) {
  const key = registrationId ? `flowgrithm-guided-invitation-drafts:${registrationId}:${projectId}` : null;
  const getSnapshot = useCallback(() => key ? readDrafts(key) : "", [key]);
  const subscribe = useCallback((callback: () => void) => {
    if (!key) return () => {};
    function local(changed: string) { if (changed === key) callback(); }
    function storage(event: StorageEvent) { if (event.key === key || event.key === null) callback(); }
    listeners.add(local);
    window.addEventListener("storage", storage);
    return () => {
      listeners.delete(local);
      window.removeEventListener("storage", storage);
    };
  }, [key]);

  const stored = useSyncExternalStore(subscribe, getSnapshot, () => "");

  function update(change: (drafts: InvitationDraft[]) => InvitationDraft[]) {
    if (!key) return false;
    try {
      window.localStorage.setItem(key, JSON.stringify(change(decodeDrafts(readDrafts(key)))));
    } catch {
      return false;
    }
    listeners.forEach(listener => listener(key));
    return true;
  }

  return { drafts: decodeDrafts(stored), update };
}

export function GuidedProjectManage({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { ready: registrationReady, registration } = useGuidedRegistration();
  const { ready: projectsReady, projects } = useGuidedProjects();
  const { drafts, update } = useInvitationDrafts(registration?.id, projectId);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const ready = registrationReady && projectsReady;
  const project = projects.find(item => item.id === projectId);
  const hasProject = project !== undefined;
  const hasRegistration = registration !== null;

  useEffect(() => {
    if (ready && hasRegistration && !hasProject) router.replace("/app/projects");
  }, [ready, hasRegistration, hasProject, router]);

  if (!ready || !registration || !project) return <BrandedSplash />;

  const ownerName = [registration.details.firstName, registration.details.lastName].map(part => part.trim()).filter(Boolean).join(" ");
  const ownerEmail = registration.details.email.trim();
  const assignments = [
    ...(ownerName || ownerEmail ? [{ id: "account", cells: [
      ownerName || "—", ownerEmail || "—", "Company Admin", "Browser account",
    ] }] : []),
    ...drafts.filter(draft => draft.email).map(draft => ({ id: draft.id, cells: [
      "—", draft.email, employeeRoles[draft.role], "Planned",
    ] })),
  ];

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const role = String(fields.get("role") ?? "");
    const email = String(fields.get("email") ?? "").trim();
    const days = Number(fields.get("days"));
    if (!Object.hasOwn(employeeRoles, role) || !Number.isInteger(days) || days < 1 || days > 30) return;
    const draft: InvitationDraft = { id: crypto.randomUUID(), email, role: role as DraftRole, days, createdAt: new Date().toISOString() };
    if (update(previous => [draft, ...previous])) {
      form.reset();
      setFeedback({ text: "Invitation draft saved." });
    } else {
      setFeedback({ text: "The draft could not be saved in this browser.", error: true });
    }
  }

  function discardDraft(id: string) {
    const discarded = update(previous => previous.filter(draft => draft.id !== id));
    setFeedback(discarded ? { text: "Invitation draft discarded." } : { text: "The draft could not be discarded in this browser.", error: true });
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
    <Panel title="Invitations" id="invitations">
      <p className="subtle">Invitation drafts stay in this browser.</p>
      <form className="stack" method="post" onSubmit={saveDraft}>
        <div className="form-grid">
          <label className="field">Employee email (optional)<input type="email" name="email" maxLength={254} autoComplete="off" /></label>
          <label className="field">Assigned role
            <select name="role" defaultValue="" required>
              <option value="" disabled>Choose a role</option>
              {Object.entries(employeeRoles).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">Valid for (days)<input type="number" name="days" min={1} max={30} defaultValue={7} required /></label>
        </div>
        <div className="actions"><button className="button button-primary">Save invitation draft</button></div>
      </form>
      {feedback && <p className={feedback.error ? "notice notice-negative" : "notice notice-positive"}
        role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      <Records caption="Project invitation drafts" columns={["Employee email", "Assigned role", "Created", "Validity", "Action"]}
        rows={drafts.map(draft => ({ id: draft.id, cells: [
          draft.email || "—", employeeRoles[draft.role], dateLabel(draft.createdAt), `${draft.days} ${draft.days === 1 ? "day" : "days"}`,
          <button type="button" key="discard" className="button button-ghost" onClick={() => discardDraft(draft.id)}>Discard draft</button>,
        ] }))} empty="No invitation drafts" />
    </Panel>
    <Panel title="Project access" id="access">
      <Records caption="Project access assignments" columns={["Person", "Email", "Role", "Assignment"]}
        rows={assignments} empty="No project access assignments" />
    </Panel>
  </div>;
}
