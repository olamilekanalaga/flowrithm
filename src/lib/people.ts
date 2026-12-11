import type { DemoData, DocumentKind, Membership, PersonProfile, ProfileDocument, Role, User } from './models';
import type { DemoSession } from './session';

export const documentLabels: Record<DocumentKind, string> = {
  passport: 'Passport',
  'right-to-work': 'Right to work',
  cscs: 'CSCS card',
  qualifications: 'Qualifications',
  training: 'Training records',
};

export const fictionalPersonalDetails = {
  phone: '07700 900137',
  birthDate: '1992-04-18',
  address: '12 Example Lane, Leeds',
  postcode: 'ZZ0 0ZZ',
} as const;

export const demoPeopleUsers: readonly User[] = [
  { id: 'user-priya', companyId: 'company-alderfield', name: 'Priya Shah', email: 'priya.shah@alderfield.example', roles: ['main-manager', 'site-manager'] },
  { id: 'user-jordan', companyId: 'company-alderfield', name: 'Jordan Ellis', email: 'jordan.ellis@alderfield.example', roles: ['procurement'] },
  { id: 'user-riley', companyId: 'company-alderfield', name: 'Riley Chen', email: 'riley.chen@alderfield.example', roles: ['traffic-marshal'] },
  { id: 'user-alex', companyId: 'company-alderfield', name: 'Alex Morgan', email: 'alex.morgan@alderfield.example', roles: ['supervisor'] },
  { id: 'user-leah', companyId: 'company-alderfield', name: 'Leah Mercer', email: 'leah.mercer@alderfield.example', roles: ['finance'] },
  { id: 'user-sam', companyId: 'company-alderfield', name: 'Sam Patel', email: 'sam.patel@alderfield.example', roles: ['commercial'] },
  { id: 'user-owner', name: 'SiteFlow Demo Owner', email: 'owner@siteflow.example', roles: ['platform-owner'] },
];

export function isFictionalEmail(value: string): boolean {
  return /^[a-z0-9][a-z0-9._+\-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.example$/i.test(value.trim());
}

export function isFictionalPhone(value: string): boolean {
  return /^(?:07700900|\+447700900)\d{3}$/.test(value.replace(/[\s()-]/g, ''));
}

function employeeReference(id: string): string {
  let number = 0;
  for (const char of id) number = (number * 31 + char.charCodeAt(0)) >>> 0;
  return 'EMP-' + String(number % 100_000).padStart(5, '0');
}

function documentMetadata(kind: DocumentKind, id: string): ProfileDocument {
  return {
    id,
    kind,
    label: documentLabels[kind] + ' placeholder',
    ...((kind === 'passport' || kind === 'cscs' || kind === 'right-to-work') ? { expiresOn: '2028-03-31' } : {}),
    status: 'pending',
  };
}

export function placeholderDocument(kind: DocumentKind): ProfileDocument {
  return documentMetadata(kind, 'document-' + crypto.randomUUID());
}

interface MakePersonInput {
  id: string;
  companyId?: string;
  name: string;
  email: string;
  registeredAt: string;
  phone?: string;
  birthDate?: string;
  address?: string;
  postcode?: string;
  documents?: ProfileDocument[];
}

export function makePerson({ id, companyId, name, email, registeredAt, phone, birthDate, address, postcode, documents }: MakePersonInput): PersonProfile {
  const [firstName = 'Demo', ...rest] = name.trim().split(/\s+/).filter(Boolean);
  const lastName = rest.pop() ?? '';
  const middleName = rest.join(' ');
  const reference = employeeReference(id);
  return {
    id, companyId, firstName, lastName,
    ...(middleName ? { middleName } : {}),
    email: isFictionalEmail(email) ? email.trim().toLowerCase() : reference.toLowerCase() + '@siteflow.example',
    phone: phone && isFictionalPhone(phone) ? phone.trim() : undefined,
    birthDate: birthDate ? fictionalPersonalDetails.birthDate : undefined,
    address: address ? fictionalPersonalDetails.address : undefined,
    postcode: postcode ? fictionalPersonalDetails.postcode : undefined,
    employeeReference: reference,
    registeredAt,
    documents: documents ?? [],
  };
}

export function personName(person: PersonProfile): string {
  return [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ');
}

function profileForMembership(profiles: PersonProfile[], request: Membership, companyId: string): PersonProfile | undefined {
  if (request.userId) return profiles.find((person) => person.companyId === companyId && person.id === request.userId);
  const email = request.email.trim().toLowerCase();
  return profiles.find((person) => person.companyId === companyId
    && (person.email === email || person.id === 'user-' + request.id));
}

/** Populate stable identities for browser data saved before profiles were introduced. */
export function withPeople(data: DemoData): DemoData {
  const registeredCompanies = [data.company, ...data.ownerCompanies];
  const profiles = [...(data.profiles ?? [])];
  let changed = !data.profiles || !data.documentRequirements || !data.activity;
  for (const user of demoPeopleUsers) {
    if (profiles.some((profile) => profile.id === user.id)) continue;
    const company = user.companyId ? registeredCompanies.find((row) => row.id === user.companyId) : undefined;
    if (user.companyId && !company) continue;
    const more = user.roles.some((role) => role !== 'platform-owner') ? fictionalPersonalDetails : {};
    const documents = user.id === 'user-riley'
      ? (['cscs', 'right-to-work'] as const).map((kind) => ({ ...documentMetadata(kind, 'document-' + user.id + '-' + kind), status: 'verified' as const }))
      : [];
    profiles.push(makePerson({ ...user, ...more, registeredAt: company?.registeredAt ?? '2026-09-01', documents }));
    changed = true;
  }
  const company = data.company;
  if (!profiles.some((person) => person.companyId === company.id
    && (person.id === 'user-' + company.id || person.email === company.email.trim().toLowerCase()))) {
    profiles.push(makePerson({
      id: 'user-' + company.id, companyId: company.id, name: company.contactName, email: company.email, registeredAt: company.registeredAt,
    }));
    changed = true;
  }
  const memberships = data.memberships.map((request) => {
    const project = data.projects.find((row) => row.id === request.projectId);
    if (!project) return request;
    let profile = profileForMembership(profiles, request, project.companyId);
    if (!profile) {
      const seedRequest = request.id === 'membership-jamie';
      const id = request.userId ?? 'user-' + request.id;
      const existing = profiles.find((entry) => entry.id === id);
      if (existing) return request;
      profile = makePerson({
        id, companyId: project.companyId, name: request.name, email: request.email, registeredAt: request.requestedAt,
        documents: seedRequest
          ? (['cscs', 'right-to-work'] as const).map((kind) => documentMetadata(kind, 'document-user-membership-jamie-' + kind))
          : [],
        ...(seedRequest ? fictionalPersonalDetails : {}),
      });
      profiles.push(profile);
      changed = true;
    }
    if (request.userId === profile.id) return request;
    changed = true;
    return { ...request, userId: profile.id };
  });
  if (!changed) return data;
  return { ...data, profiles, memberships, documentRequirements: data.documentRequirements ?? {}, activity: data.activity ?? [] };
}

export function getPerson(data: DemoData, role: Role, projectId?: string, session?: DemoSession | null): PersonProfile | undefined {
  const enriched = withPeople(data);
  const profiles = enriched.profiles ?? [];
  if (session) {
    const person = profiles.find((row) => row.id === session.profileId);
    return person && (session.role === 'platform-owner' ? !person.companyId : person.companyId === data.company.id)
      ? person : undefined;
  }

  const defaultAccount = demoPeopleUsers.find((row) => row.roles.includes(role)
    && (role === 'platform-owner' || row.companyId === data.company.id));
  if (role === 'platform-owner') return profiles.find((row) => row.id === defaultAccount?.id);

  const companyProfiles = profiles.filter((row) => row.companyId === data.company.id);
  const request = enriched.memberships.find((row) => row.projectId === projectId && row.status === 'approved' && row.role === role);
  const assigned = request && profileForMembership(companyProfiles, request, data.company.id);
  const showcase = companyProfiles.find((row) => row.id === defaultAccount?.id);
  if (role === 'main-manager' || role === 'site-manager') {
    return showcase ?? companyProfiles.find((row) => row.email === data.company.email.toLowerCase() || row.id === 'user-' + data.company.id) ?? assigned;
  }
  return assigned ?? showcase;
}

interface AuditValue {
  first?: string;
  second?: string;
}

export interface PersonActivitySnapshot {
  values: Map<string, AuditValue>;
  activityIds: Set<string>;
}

export function snapshotPersonActivity(data: DemoData): PersonActivitySnapshot {
  const values = new Map<string, AuditValue>();
  for (const order of data.orders) values.set('order/' + order.id, { first: order.status });
  for (const load of data.deliveries) values.set('load/' + load.id, { first: load.routing, second: load.scheduledAt });
  for (const visit of data.visits) values.set('visit/' + visit.id, { first: visit.departedAt, second: visit.reviewStatus });
  for (const receipt of data.receipts) values.set('receipt/' + receipt.id, {});
  for (const invoice of data.invoices) values.set('invoice/' + invoice.id, { first: invoice.status });
  for (const request of data.memberships) values.set('membership/' + request.id, { first: request.status, second: request.role });
  for (const project of data.projects) values.set('project/' + project.id, {});
  for (const subscription of data.subscriptions) values.set('subscription/' + subscription.id, { first: subscription.status });
  return { values, activityIds: new Set(data.activity?.map((event) => event.id)) };
}

type ActivityCategory = 'activity' | 'submission' | 'approval';
const visibleReference = /^[A-Z]{1,10}-[0-9]{1,10}$/;

/** Append only catalogue labels and public-style work references, never names, notes or evidence. */
export function appendPersonActivity(data: DemoData, before: PersonActivitySnapshot, actor?: PersonProfile): DemoData {
  const events = [...(data.activity ?? [])];
  const profiles = data.profiles ?? [];
  const projects = new Map(data.projects.map((project) => [project.id, project]));
  const previous = before.values;
  const createdAt = new Date().toISOString();
  function add(person: PersonProfile | undefined, projectId: string, category: ActivityCategory, label: string, reference?: string) {
    if (!person || (person.companyId && projects.get(projectId)?.companyId !== person.companyId)) return;
    const ref = reference && visibleReference.test(reference) ? reference : undefined;
    if (events.some((event) => !before.activityIds.has(event.id) && event.profileId === person.id && event.category === category
      && event.projectId === projectId && event.label === label && event.reference === ref)) return;
    events.push({ id: 'activity-' + crypto.randomUUID(), profileId: person.id, projectId, category, label, reference: ref, createdAt });
  }

  for (const project of data.projects) {
    if (!previous.has('project/' + project.id)) add(actor, project.id, 'activity', 'Created project');
  }
  for (const order of data.orders) {
    const prior = previous.get('order/' + order.id);
    if (!prior) add(actor, order.projectId, 'submission', 'Created purchase order', order.reference);
    else if (prior.first !== order.status) add(actor, order.projectId, 'activity', 'Updated purchase order status', order.reference);
  }
  for (const load of data.deliveries) {
    const prior = previous.get('load/' + load.id);
    if (!prior) add(actor, load.projectId, 'submission', 'Scheduled delivery', load.reference);
    else if (prior.first !== 'approved' && load.routing === 'approved') add(actor, load.projectId, 'approval', 'Approved unloading directions', load.reference);
    else if (prior.second !== load.scheduledAt) add(actor, load.projectId, 'activity', 'Rescheduled delivery', load.reference);
  }
  for (const visit of data.visits) {
    const prior = previous.get('visit/' + visit.id);
    if (!prior) add(actor, visit.projectId, 'submission', 'Recorded vehicle arrival', visit.reference);
    else if (!prior.first && visit.departedAt) add(actor, visit.projectId, 'activity', 'Recorded vehicle departure', visit.reference);
    else if (prior.second !== 'approved' && visit.reviewStatus === 'approved') add(actor, visit.projectId, 'approval', 'Approved unexpected visit routing', visit.reference);
  }
  for (const receipt of data.receipts) {
    if (!previous.has('receipt/' + receipt.id)) add(actor, receipt.projectId, 'approval', 'Approved goods receipt', receipt.reference);
  }
  for (const invoice of data.invoices) {
    const prior = previous.get('invoice/' + invoice.id);
    if (!prior) add(actor, invoice.projectId, 'submission', 'Registered supplier invoice', invoice.reference);
    else if (prior.first !== invoice.status && invoice.status === 'resolved') add(actor, invoice.projectId, 'approval', 'Resolved invoice discrepancy', invoice.reference);
    else if (prior.first !== invoice.status && invoice.status === 'paid') add(actor, invoice.projectId, 'activity', 'Recorded invoice payment', invoice.reference);
  }
  for (const request of data.memberships) {
    const prior = previous.get('membership/' + request.id);
    if (prior?.first === request.status && prior.second === request.role) continue;
    const employee = profiles.find((person) => person.id === request.userId);
    const recordedByFlow = (category: ActivityCategory) => events.some((event) => !before.activityIds.has(event.id)
      && event.profileId === employee?.id && event.projectId === request.projectId && event.category === category);
    if (!prior || request.status === 'pending') {
      if (!recordedByFlow('submission')) add(employee, request.projectId, 'submission', 'Submitted a project access request');
      continue;
    }
    const action = request.status === 'approved'
      ? 'Approved project access'
      : request.status === 'rejected' ? 'Declined project access' : 'Requested an access update';
    const outcome = request.status === 'approved'
      ? 'Project access approved'
      : request.status === 'rejected' ? 'Project access declined' : 'Update requested for project access';
    if (!recordedByFlow('approval')) add(employee, request.projectId, 'approval', outcome);
    if (actor?.id !== employee?.id) add(actor, request.projectId, 'approval', action);
  }
  for (const subscription of data.subscriptions) {
    const prior = previous.get('subscription/' + subscription.id);
    if (prior?.first !== subscription.status) add(actor, subscription.projectId, 'activity', 'Updated project subscription');
  }
  return data.activity && data.activity.length === events.length ? data : { ...data, activity: events };
}
