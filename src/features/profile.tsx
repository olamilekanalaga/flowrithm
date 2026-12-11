"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  ActionLink, Badge, Button, Card, DataTable, DetailList, EmptyState, Notice, PageTitle,
} from "@/components/ui";
import { formatDate, useDemo } from "@/lib/demo";
import type { DemoData, Membership, PersonActivity, PersonProfile, ProfileDocument, Role } from "@/lib/models";
import { roleLink, roleNames } from "@/lib/navigation";
import { documentLabels, fictionalPersonalDetails, getPerson, personName } from "@/lib/people";
import { useDemoSession } from "@/lib/session";
import styles from "./profile.module.css";

const tabs = [
  ["profile", "Profile"],
  ["profile/activity", "My activity"],
  ["profile/submissions", "My submissions"],
  ["profile/approvals", "My approvals"],
  ["profile/documents", "My documents"],
  ["profile/settings", "Settings"],
  ["profile/security", "Security"],
] as const;

const approvalLabels = {
  pending: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
  "action-required": "Action required",
} satisfies Record<Membership["status"], string>;

const documentStatuses: Record<ProfileDocument["status"], string> = {
  pending: "Pending review",
  verified: "Verified",
  "action-required": "Action required",
};

const avatarOptions = [
  { id: "initials", label: "Initials" },
  { id: "silhouette", label: "Profile outline" },
  { id: "ring", label: "Outlined initials" },
] as const;

type AvatarChoice = typeof avatarOptions[number]["id"];
type ActivityCategory = PersonActivity["category"];
type ProfileContext = {
  data: DemoData;
  profile: PersonProfile;
  membership: Membership | undefined;
  projectId: string | undefined;
  role: Role;
};

function avatarChoice(profile: PersonProfile): AvatarChoice {
  return avatarOptions.find(({ id }) => id === profile.avatar)?.id ?? "initials";
}

export function ProfileAvatar({ profile, choice = avatarChoice(profile) }: {
  profile: PersonProfile;
  choice?: AvatarChoice;
}) {
  const initials = `${profile.firstName.slice(0, 1)}${profile.lastName.slice(0, 1)}`.toUpperCase() || "—";
  return (
    <span className={`${styles.avatar} ${choice === "ring" ? styles.avatarRing : ""}`} aria-hidden="true">
      {choice === "silhouette" ? (
        <span className={styles.avatarPerson}><span className={styles.avatarHead} /><span className={styles.avatarShoulders} /></span>
      ) : initials}
    </span>
  );
}

function companyName(data: DemoData, profile: PersonProfile) {
  if (profile.companyId === data.company.id) return data.company.name;
  return data.ownerCompanies.find((company) => company.id === profile.companyId)?.name ?? "—";
}

function projectName(data: DemoData, projectId?: string) {
  return data.projects.find((project) => project.id === projectId)?.name ?? "—";
}

function date(value?: string) {
  return value ? formatDate(value) : "—";
}

function eventTime(value: string) {
  const clock = value.split("T")[1]?.slice(0, 5);
  return clock ? `${date(value)} · ${clock}` : date(value);
}

function currentPersonMembership(data: DemoData, profile: PersonProfile, projectId?: string) {
  if (!projectId) return undefined;
  const ownProject = data.projects.some((project) => project.id === projectId && project.companyId === profile.companyId);
  if (!ownProject) return undefined;
  return data.memberships.find((membership) => membership.projectId === projectId && (
    membership.userId ? membership.userId === profile.id : membership.email.toLowerCase() === profile.email.toLowerCase()
  ));
}

function profileNav(role: Role, current: string) {
  return (
    <nav className={styles.navigation} aria-label="Profile navigation">
      {tabs.map(([view, label]) => (
        <Link
          href={roleLink(role, view)}
          key={view}
          aria-current={current === view ? "page" : undefined}
          className={`button button-ghost ${styles.navLink}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function approvalStatus(membership: Membership) {
  const status = membership.status;
  return (
    <Badge tone={status === "approved" ? "positive" : status === "rejected" ? "negative" : "warning"}>
      {approvalLabels[status]}
    </Badge>
  );
}

function personalDetails(profile: PersonProfile) {
  return [
    { label: "First name", value: profile.firstName },
    { label: "Middle name", value: profile.middleName || "—" },
    { label: "Last name", value: profile.lastName },
    { label: "Email", value: profile.email },
    { label: "Phone", value: profile.phone || "—" },
    { label: "Date of birth", value: date(profile.birthDate) },
    { label: "Address", value: profile.address || "—" },
    { label: "Postcode", value: profile.postcode || "—" },
  ];
}

function Employment({ data, profile, membership, role, projectId }: ProfileContext) {
  const reviewer = data.profiles?.find((person) => person.id === membership?.reviewedById);
  const projectScope = role !== "platform-owner";
  const employment = membership?.employment;
  const employmentLabels = { direct: "Direct employment", agency: "Agency", subcontractor: "Subcontractor" };
  return (
    <Card title={projectScope ? "Employment and project access" : "Workspace access"}>
      <DetailList items={[
        { label: "Employee reference", value: profile.employeeReference },
        ...(projectScope ? [
          { label: "Company", value: companyName(data, profile) },
          { label: "Project", value: projectName(data, projectId) },
        ] : []),
        ...(employment ? [
          { label: "Employment type", value: employmentLabels[employment.type] },
          { label: "Employer", value: employment.employer || companyName(data, profile) },
          { label: "Start date", value: date(employment.startDate) },
        ] : []),
        { label: "Role", value: membership ? (membership.role ? roleNames[membership.role] : "Awaiting assignment") : roleNames[role] },
        ...(membership ? [
          { label: "Requested role", value: roleNames[membership.requestedRole] },
          { label: "Approval status", value: approvalStatus(membership) },
          { label: "Reviewed on", value: date(membership.reviewedAt) },
          { label: membership.status === "approved" ? "Approved by" : "Reviewed by", value: reviewer ? personName(reviewer) : "—" },
        ] : []),
        { label: "Registered on", value: date(profile.registeredAt) },
      ]} />
      {membership?.actionNote && <Notice title="Approval note">{membership.actionNote}</Notice>}
    </Card>
  );
}

function Overview(context: ProfileContext) {
  const { profile, role } = context;
  return (
    <div className="stack">
      <Card>
        <div className={styles.identity}>
          <ProfileAvatar profile={profile} />
          <div>
            <h2>{personName(profile)}</h2>
            <span className="subtle">{profile.employeeReference}</span>
          </div>
          <div className={styles.identityAction}>
            <ActionLink href={roleLink(role, "profile/settings")} variant="secondary">Edit avatar</ActionLink>
          </div>
        </div>
      </Card>
      <div className="detail-grid items-start">
        <Card title="Personal information"><DetailList items={personalDetails(profile)} /></Card>
        <Employment {...context} />
      </div>
    </div>
  );
}

const activityCopy: Record<ActivityCategory, { empty: string; search: string }> = {
  activity: { empty: "No activity recorded", search: "Search my activity" },
  submission: { empty: "No submissions recorded", search: "Search my submissions" },
  approval: { empty: "No approvals recorded", search: "Search my approvals" },
};

function Activity({ data, profile, membership, category }: ProfileContext & { category: ActivityCategory }) {
  const copy = activityCopy[category];
  const rows = (data.activity ?? [])
    .filter((event) => event.profileId === profile.id && (category === "activity" || event.category === category))
    .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  return (
    <div className="stack">
      {category === "approval" && membership && (
        <Card title="Current project access request">
          <DetailList items={[
            { label: "Project", value: projectName(data, membership.projectId) },
            { label: "Status", value: approvalStatus(membership) },
            { label: "Requested role", value: roleNames[membership.requestedRole] },
            { label: "Assigned role", value: membership.role ? roleNames[membership.role] : "—" },
            { label: "Last reviewed", value: date(membership.reviewedAt) },
          ]} />
        </Card>
      )}
      <Card>
        <DataTable label="Personal activity records" rows={rows} rowKey={(record) => record.id} placeholder={copy.search} empty={copy.empty} columns={[
          { key: "label", label: "Record", minWidth: 148, wrap: "words" },
          { key: "reference", label: "Reference" },
          { key: "project", label: "Project", minWidth: 128, wrap: "words", sortValue: (record) => projectName(data, record.projectId), render: (record) => projectName(data, record.projectId) },
          { key: "createdAt", label: "Recorded", minWidth: 136, wrap: "nowrap", sortValue: (record) => record.createdAt, render: (record) => eventTime(record.createdAt) },
        ]} />
      </Card>
    </div>
  );
}

function Documents({ data, profile }: ProfileContext) {
  const applicable = profile.companyId ? data.documentRequirements?.[profile.companyId] ?? [] : [];
  const documents = profile.documents ?? [];
  const records = documents.map((document) => ({
    id: document.id,
    title: documentLabels[document.kind],
    statusLabel: documentStatuses[document.status],
    required: applicable.includes(document.kind),
    expiresOn: document.expiresOn,
    verified: document.status === "verified",
  }));
  const missing = applicable.filter((kind) => !documents.some((document) => document.kind === kind));
  const rows = [...records, ...missing.map(kind => ({
    id: `required-${kind}`, title: documentLabels[kind], statusLabel: "Not submitted", required: true, expiresOn: undefined, verified: false,
  }))];
  return (
    <Card subtitle="Demo document metadata">
      <DataTable label="My documents" rows={rows} rowKey={(document) => document.id} search={false} empty="No documents requested" columns={[
        { key: "title", label: "Document", minWidth: 140, wrap: "words" },
        { key: "required", label: "Requested", render: (document) => document.required ? "Yes" : "Optional" },
        { key: "expiresOn", label: "Expiry", wrap: "nowrap", sortValue: (document) => document.expiresOn ?? "", render: (document) => date(document.expiresOn) },
        { key: "statusLabel", label: "Status", sortValue: (document) => document.statusLabel, render: (document) => (
          <Badge tone={document.verified ? "positive" : "warning"}>{document.statusLabel}</Badge>
        ) },
      ]} />
    </Card>
  );
}

function Settings({ profile, role }: ProfileContext) {
  const { update } = useDemo();
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const avatar = avatarChoice(profile);
  const hasContact = Boolean(profile.phone || profile.birthDate || profile.address || profile.postcode);

  function save(patch: Partial<Pick<PersonProfile, "avatar" | "phone" | "birthDate" | "address" | "postcode">>, message: string) {
    try {
      update((draft) => {
        draft.profiles ??= [];
        const record = draft.profiles.find((person) => person.id === profile.id);
        if (record) Object.assign(record, patch);
        else draft.profiles.push({ ...profile, ...patch });
      });
      setError("");
      setSaved(message);
    } catch (failure) {
      setSaved("");
      setError(failure instanceof Error ? failure.message : "Could not save demo profile.");
    }
  }

  return (
    <div className="stack">
      <div className="detail-grid items-start">
        <Card title="Profile avatar">
          <div className={styles.avatarChoices} role="group" aria-label="Choose a profile avatar">
            {avatarOptions.map(({ id, label }) => (
              <button
                className={styles.avatarChoice}
                type="button"
                key={id}
                aria-pressed={avatar === id}
                onClick={() => save({ avatar: id }, "Avatar saved")}
              >
                <ProfileAvatar profile={profile} choice={id} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card title="Personal details">
          <DetailList items={personalDetails(profile)} />
          <div className="actions">
            <Button onClick={() => save(fictionalPersonalDetails, "Sample details saved")}>Use sample details</Button>
            <Button variant="secondary" disabled={!hasContact} onClick={() => save({
              phone: undefined, birthDate: undefined, address: undefined, postcode: undefined,
            }, "Sample details cleared")}>Clear sample details</Button>
          </div>
        </Card>
      </div>
      {error && <Notice title={error} tone="negative" />}
      {saved && <div role="status"><Notice title={saved} tone="positive" /></div>}
      <div className="actions"><ActionLink href={roleLink(role, "profile/security")} variant="secondary">Security settings</ActionLink></div>
    </div>
  );
}

function Security({ profile }: ProfileContext) {
  const router = useRouter();
  const { session, signOut } = useDemoSession();
  function endSession() {
    signOut();
    router.replace("/access/login");
  }
  return (
    <Card title="Account security">
      <DetailList items={[
        { label: "Email", value: profile.email },
        { label: "Current session", value: session?.mode === "signed-in" ? "Signed in · Demo" : "Role preview · Demo" },
        { label: "Authentication", value: "Demonstration only" },
      ]} />
      <div className="actions"><Button variant="secondary" onClick={endSession}>Sign out</Button></div>
    </Card>
  );
}

export function ProfileFeature({ role, view }: { role: Role; view: string }) {
  const { data, projectId: workspaceProject } = useDemo();
  const { session } = useDemoSession();
  const ownSessionProject = role === "platform-owner" ? undefined : session?.projectId;
  const profile = getPerson(data, role, workspaceProject || ownSessionProject, session);

  if (!profile || (session && profile.id !== session.profileId)) return (
    <div className="stack">
      <PageTitle title="Profile" />
      <EmptyState title="Profile unavailable" action={<ActionLink href="/access/login">Sign in</ActionLink>} />
    </div>
  );

  const manager = role === "main-manager" || (
    role === "site-manager" && (session?.mode !== "signed-in" || session.role === "main-manager")
  );
  const activeMembership = currentPersonMembership(data, profile, workspaceProject);
  const membership = activeMembership ?? currentPersonMembership(data, profile, ownSessionProject);
  const projectId = manager && workspaceProject ? workspaceProject : membership?.projectId;
  const context: ProfileContext = { data, profile, role, projectId, membership };
  const [tab, title] = tabs.find(([path]) => path === view) ?? tabs[0];
  let body: ReactNode;
  switch (tab) {
    case "profile/activity": body = <Activity {...context} category="activity" />; break;
    case "profile/submissions": body = <Activity {...context} category="submission" />; break;
    case "profile/approvals": body = <Activity {...context} category="approval" />; break;
    case "profile/documents": body = <Documents {...context} />; break;
    case "profile/settings": body = <Settings key={profile.id} {...context} />; break;
    case "profile/security": body = <Security {...context} />; break;
    default: body = <Overview {...context} />;
  }

  return (
    <div className="stack">
      <PageTitle title={title} />
      {profileNav(role, tab)}
      {body}
    </div>
  );
}
