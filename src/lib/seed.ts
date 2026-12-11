import type { Company, DemoData, Project, Subscription } from './models';
import { demoPeopleUsers, withPeople } from './people';

export const DEMO_DATE = '2026-12-11';
export type DemoScenario = 'review' | 'replay' | 'empty';

export const demoUsers = demoPeopleUsers;

const company: Company = {
  id: 'company-alderfield',
  name: 'Alderfield Civils Ltd',
  registrationNumber: '08123456',
  contactName: 'Priya Shah',
  email: 'priya.shah@alderfield.example',
  phone: '0113 496 0123',
  registeredAt: '2026-09-01',
};

const customerProjectExamples: { current: Project; legacy: Pick<Project, 'name' | 'location'> }[] = [
  {
    current: { id: 'project-northbank', companyId: company.id, name: 'Capstone Vistry', location: 'Chatham', createdAt: '2026-09-03' },
    legacy: { name: 'Northbank Works', location: 'Leeds' },
  },
  {
    current: { id: 'project-mill-lane', companyId: company.id, name: 'Rochester DJ', location: 'Rochester', createdAt: '2026-10-28' },
    legacy: { name: 'Mill Lane Depot', location: 'Wakefield' },
  },
];

const [activeExample, cancellationExample] = customerProjectExamples;
const customerProjects = customerProjectExamples.map(({ current }) => current);

function cancellationMessage(cancelled: string, active: string) {
  return `${company.name} requested cancellation for ${cancelled} on 31 December. ${active} remains active.`;
}

const legacyCancellationMessage = cancellationMessage(cancellationExample.legacy.name, activeExample.legacy.name);

/** Refresh untouched fixture labels in a saved browser snapshot without changing its records or IDs. */
export function migrateProjectExamples(data: DemoData): DemoData {
  let changed = false;
  const projects = data.projects.map((project) => {
    const example = customerProjectExamples.find(({ current }) => current.id === project.id && current.companyId === project.companyId);
    if (!example) return project;
    const name = project.name === example.legacy.name ? example.current.name : project.name;
    const location = project.location === example.legacy.location ? example.current.location : project.location;
    if (name === project.name && location === project.location) return project;
    changed = true;
    return { ...project, name, location };
  });
  const notifications = data.notifications.map((notification) => {
    if (notification.id !== 'notification-cancel' || notification.companyId !== company.id
      || notification.projectId !== cancellationExample.current.id || notification.body !== legacyCancellationMessage) return notification;
    const cancelled = projects.find((project) => project.id === cancellationExample.current.id)?.name;
    const active = projects.find((project) => project.id === activeExample.current.id)?.name;
    if (!cancelled || !active) return notification;
    changed = true;
    return { ...notification, body: cancellationMessage(cancelled, active) };
  });
  return changed ? { ...data, projects, notifications } : data;
}

const customerSubscriptions: Subscription[] = [
  { id: 'sub-northbank', companyId: company.id, projectId: 'project-northbank', monthlyAmount: 50, activatedAt: '2026-09-03', renewsAt: '2027-01-03', status: 'active' },
  { id: 'sub-mill-lane', companyId: company.id, projectId: 'project-mill-lane', monthlyAmount: 50, activatedAt: '2026-10-30', renewsAt: '2026-12-31', cancelledAt: '2026-12-31', cancellationReason: 'Project complete', status: 'cancelling' },
];

const portfolio: { slug: string; name: string; contact: string; registeredAt: string; workspaces: string[] }[] = [
  { slug: 'bramble', name: 'Bramble Earthworks Ltd', contact: 'Morgan Beck', registeredAt: '2026-10-12', workspaces: [] },
  { slug: 'loambridge', name: 'Loambridge Construction Ltd', contact: 'Casey Wood', registeredAt: '2026-11-07', workspaces: ['Harbour Access'] },
  { slug: 'tealford', name: 'Tealford Groundworks Ltd', contact: 'Charlie Foster', registeredAt: '2026-12-10', workspaces: [] },
  { slug: 'oakmarsh', name: 'Oakmarsh Civil Engineering Ltd', contact: 'Drew Kelly', registeredAt: '2026-10-03', workspaces: [] },
  { slug: 'fallowcross', name: 'Fallowcross Contractors Ltd', contact: 'Harley Reid', registeredAt: '2026-10-01', workspaces: [] },
  { slug: 'brookmere', name: 'Brookmere Infrastructure Ltd', contact: 'Morgan Avery', registeredAt: '2026-08-27', workspaces: ['East Wharf', 'Fen View'] },
  { slug: 'cedarbourne', name: 'Cedarbourne Civils Ltd', contact: 'Blake Bell', registeredAt: '2026-09-19', workspaces: ['Cedar Way', 'South Drainage'] },
  { slug: 'westmere', name: 'Westmere Construction Ltd', contact: 'Skyler Reed', registeredAt: '2026-09-20', workspaces: ['Moor Road', 'Old Weir'] },
  { slug: 'kingsbrook', name: 'Kingsbrook Utilities Ltd', contact: 'Cameron Park', registeredAt: '2026-09-12', workspaces: ['King Street', 'River Crossing'] },
  { slug: 'mossgate', name: 'Mossgate Civil Works Ltd', contact: 'Avery Webb', registeredAt: '2026-08-24', workspaces: ['Marsh Lane', 'Culvert South'] },
  { slug: 'ridgefell', name: 'Ridgefell Contractors Ltd', contact: 'Finley Cole', registeredAt: '2026-09-02', workspaces: ['Birch Quarry', 'Ridge Depot'] },
  { slug: 'ashworthy', name: 'Ashworthy Plant and Civils Ltd', contact: 'Reese Ellis', registeredAt: '2026-10-04', workspaces: ['Barton Access', 'Yard Upgrade'] },
  { slug: 'northden', name: 'Northden Infrastructure Ltd', contact: 'Quinn Nash', registeredAt: '2026-10-06', workspaces: ['North Square'] },
];

const portfolioCompanies: Company[] = portfolio.map((fixture, index) => ({
  id: 'company-' + fixture.slug,
  name: fixture.name,
  registrationNumber: String(8123457 + index).padStart(8, '0'),
  contactName: fixture.contact,
  email: fixture.contact.toLowerCase().replace(' ', '.') + '@' + fixture.slug + '.example',
  registeredAt: fixture.registeredAt,
}));

const portfolioProjects: Project[] = portfolio.flatMap((fixture) =>
  fixture.workspaces.map((name, index) => ({
    id: 'project-' + fixture.slug + '-' + (index + 1),
    name,
    companyId: 'company-' + fixture.slug,
    location: 'United Kingdom',
    createdAt: fixture.registeredAt,
  })),
);
portfolioProjects.push({ id: 'project-bramble-fen', companyId: 'company-bramble', name: 'Fen Lane', location: 'York', createdAt: '2026-10-13' });

const portfolioSubscriptions: Subscription[] = portfolioProjects.map((project) => ({
  id: 'sub-' + project.id.slice('project-'.length),
  companyId: project.companyId,
  projectId: project.id,
  monthlyAmount: 50,
  activatedAt: project.companyId === 'company-loambridge' ? '2026-12-09' : project.createdAt,
  renewsAt: '2027-01-09',
  status: project.companyId === 'company-bramble' ? 'past-due' : 'active',
}));

const routingInstructions = 'Direct the vehicle via Eastern Haul Road to Zone B, Plot 45. Hold it at Stop Point B until Alex Morgan clears it.';

const base: DemoData = {
  company,
  ownerCompanies: portfolioCompanies,
  projects: [...customerProjects, ...portfolioProjects],
  activeProjectId: 'project-northbank',
  memberships: [
    { id: 'membership-jamie', projectId: 'project-northbank', name: 'Jamie Reed', email: 'jamie.reed@alderfield.example', requestedRole: 'supervisor', status: 'pending', requestedAt: '2026-12-10T15:42:00' },
    { id: 'membership-riley', projectId: 'project-northbank', name: 'Riley Chen', email: 'riley.chen@alderfield.example', requestedRole: 'traffic-marshal', role: 'traffic-marshal', status: 'approved', requestedAt: '2026-09-03', reviewedAt: '2026-09-04' },
    { id: 'membership-taylor', projectId: 'project-northbank', name: 'Taylor Green', email: 'taylor.green@join.example', requestedRole: 'procurement', status: 'pending', requestedAt: '2026-12-11T07:55:00' },
    { id: 'membership-alex', projectId: 'project-northbank', name: 'Alex Morgan', email: 'alex.morgan@alderfield.example', requestedRole: 'supervisor', role: 'supervisor', status: 'approved', requestedAt: '2026-09-03', reviewedAt: '2026-09-04' },
    { id: 'membership-jordan', projectId: 'project-northbank', name: 'Jordan Ellis', email: 'jordan.ellis@alderfield.example', requestedRole: 'procurement', role: 'procurement', status: 'approved', requestedAt: '2026-09-03', reviewedAt: '2026-09-04' },
    { id: 'membership-leah', projectId: 'project-northbank', name: 'Leah Mercer', email: 'leah.mercer@alderfield.example', requestedRole: 'finance', role: 'finance', status: 'approved', requestedAt: '2026-09-03', reviewedAt: '2026-09-04' },
    { id: 'membership-sam', projectId: 'project-northbank', name: 'Sam Patel', email: 'sam.patel@alderfield.example', requestedRole: 'commercial', role: 'commercial', status: 'approved', requestedAt: '2026-09-03', reviewedAt: '2026-09-04' },
  ],
  suppliers: [
    { id: 'supplier-fenwick', companyId: company.id, name: 'Fenwick Aggregates Ltd', email: 'orders@fenwick.example', address: 'Westfield Trading Estate, Leeds' },
    { id: 'supplier-brookmere', companyId: company.id, name: 'Brookmere Plant Hire', email: 'hire@brookmere.example', address: 'Vale Business Park, York' },
    { id: 'supplier-clearway', companyId: company.id, name: 'Clearway Site Services', email: 'bookings@clearway.example' },
  ],
  orders: [
    { id: 'po-1042', projectId: 'project-northbank', reference: 'PO-1042', supplierId: 'supplier-fenwick', orderedAt: '2026-12-08', status: 'ordered', items: [{ id: 'item-1042-1', material: '6F5 crushed aggregate', specification: 'SHW Series 600 · Class 6F5', quantity: 100, unit: 't', unitPrice: 25 }], notes: 'Split the order into individual scheduled loads.' },
    { id: 'po-1039', projectId: 'project-northbank', reference: 'PO-1039', supplierId: 'supplier-brookmere', orderedAt: '2026-12-02', status: 'completed', items: [{ id: 'item-1039-1', material: 'Site compactor hire', specification: '10 t roller · weekly hire', quantity: 1, unit: 'week', unitPrice: 840 }] },
  ],
  deliveries: [
    { id: 'load-01', projectId: 'project-northbank', orderId: 'po-1042', itemId: 'item-1042-1', reference: 'L-01', scheduledAt: '2026-12-11T08:30:00', quantity: 20, gate: 'Gate 1', unloadingLocation: 'Zone B · Plot 45', instructions: routingInstructions, routing: 'approved', status: 'departed', purpose: 'material-delivery' },
    ...[2, 3, 4, 5].map((n) => ({
      id: 'load-0' + n, projectId: 'project-northbank', orderId: 'po-1042', itemId: 'item-1042-1', reference: 'L-0' + n,
      scheduledAt: '2026-12-' + (12 + n) + 'T08:30:00', quantity: 20, gate: 'Gate 1', unloadingLocation: 'Zone C · Storage Bay 2',
      instructions: 'Direct the vehicle to Storage Bay 2 by the marked haul route. Stop at the holding point for clearance.',
      routing: 'pending' as const, status: 'expected' as const, purpose: 'material-delivery' as const,
    })),
    { id: 'load-plant', projectId: 'project-northbank', reference: 'PL-014', scheduledAt: '2026-12-11T09:30:00', quantity: 1, gate: 'Gate 1', unloadingLocation: 'Plant Compound P2', instructions: 'Direct the vehicle to the plant compound. Ask the operator to wait in Bay P2 for collection.', routing: 'approved', status: 'expected', purpose: 'plant-collection' },
    { id: 'load-service', projectId: 'project-northbank', reference: 'SV-019', scheduledAt: '2026-12-11T10:15:00', quantity: 1, gate: 'Gate 1', unloadingLocation: 'Service Bay S1', instructions: 'Direct the service vehicle to Bay S1. Ask the contractor to report to the site manager.', routing: 'approved', status: 'expected', purpose: 'service' },
  ],
  visits: [
    { id: 'visit-0462', projectId: 'project-northbank', deliveryId: 'load-01', reference: 'G-0462', registration: 'AB26 CDE', purpose: 'material-delivery', arrivedAt: '2026-12-11T08:26:00', departedAt: '2026-12-11T08:52:00', gate: 'Gate 1', unloadingLocation: 'Zone B · Plot 45', instructions: routingInstructions, capture: 'simulated-anpr' },
    { id: 'visit-0463', projectId: 'project-northbank', reference: 'G-0463', registration: 'YX26 JBE', purpose: 'material-collection', arrivedAt: '2026-12-11T08:54:00', gate: 'Gate 1', notes: 'Unplanned collection awaiting site direction.', reviewStatus: 'pending', capture: 'manual' },
  ],
  receipts: [
    { id: 'receipt-0291', projectId: 'project-northbank', deliveryId: 'load-01', visitId: 'visit-0462', reference: 'GR-0291', delivered: 18, accepted: 18, rejected: 0, shortage: 2, damage: false, notes: 'Delivery docket confirms 18 t. Shortage to be reconciled against the invoice.', evidence: 'weighbridge-docket-demo.pdf', recordedAt: '2026-12-11T08:46:00', status: 'approved' },
  ],
  invoices: [
    { id: 'invoice-2081', projectId: 'project-northbank', orderId: 'po-1042', receiptId: 'receipt-0291', reference: 'INV-2081', supplierId: 'supplier-fenwick', issuedAt: '2026-12-11', dueAt: '2027-01-10', quantity: 20, unitPrice: 25, credit: 0, status: 'disputed' },
    { id: 'invoice-2048', projectId: 'project-northbank', orderId: 'po-1039', reference: 'INV-2048', supplierId: 'supplier-brookmere', issuedAt: '2026-12-04', dueAt: '2027-01-03', quantity: 1, unitPrice: 840, credit: 0, paidAt: '2026-12-08', status: 'paid' },
  ],
  subscriptions: [...customerSubscriptions, ...portfolioSubscriptions],
  documentRequirements: { 'company-alderfield': ['right-to-work', 'cscs'] },
  activity: [
    { id: 'activity-priya-routing', profileId: 'user-priya', projectId: 'project-northbank', category: 'approval', label: 'Approved unloading directions', reference: 'L-01', createdAt: '2026-12-10T14:45:00' },
    { id: 'activity-jordan-po', profileId: 'user-jordan', projectId: 'project-northbank', category: 'submission', label: 'Created purchase order', reference: 'PO-1042', createdAt: '2026-12-08T10:00:00' },
    { id: 'activity-riley-arrival', profileId: 'user-riley', projectId: 'project-northbank', category: 'submission', label: 'Recorded vehicle arrival', reference: 'G-0462', createdAt: '2026-12-11T08:26:00' },
    { id: 'activity-riley-departure', profileId: 'user-riley', projectId: 'project-northbank', category: 'activity', label: 'Recorded vehicle departure', reference: 'G-0462', createdAt: '2026-12-11T08:52:00' },
    { id: 'activity-alex-receipt', profileId: 'user-alex', projectId: 'project-northbank', category: 'approval', label: 'Approved goods receipt', reference: 'GR-0291', createdAt: '2026-12-11T08:46:00' },
    { id: 'activity-leah-invoice', profileId: 'user-leah', projectId: 'project-northbank', category: 'submission', label: 'Registered supplier invoice', reference: 'INV-2081', createdAt: '2026-12-11T09:05:00' },
    { id: 'activity-jamie-access', profileId: 'user-membership-jamie', projectId: 'project-northbank', category: 'submission', label: 'Submitted a project access request', createdAt: '2026-12-10T15:42:00' },
  ],
  notifications: [
    { id: 'notification-cancel', companyId: company.id, projectId: 'project-mill-lane', type: 'cancellation', title: 'Cancellation requested', body: cancellationMessage(cancellationExample.current.name, activeExample.current.name), createdAt: '2026-12-11T08:15:00', referenceId: 'sub-mill-lane', read: false },
    { id: 'notification-payment-failed', companyId: 'company-bramble', projectId: 'project-bramble-fen', type: 'payment-failed', title: 'Payment failed', body: 'Bramble Earthworks Ltd’s £50 renewal for Fen Lane was declined in the demo.', createdAt: '2026-12-10T14:35:00', referenceId: 'payment-bramble-dec', read: false },
    { id: 'notification-registration', companyId: 'company-tealford', type: 'registration', title: 'Company registered', body: 'Tealford Groundworks Ltd registered a company account.', createdAt: '2026-12-10T09:10:00', referenceId: 'company-tealford', read: false },
    { id: 'notification-activation', companyId: 'company-loambridge', projectId: 'project-loambridge-1', type: 'activation', title: 'Project subscription activated', body: 'Loambridge Construction Ltd activated Harbour Access at £50/month.', createdAt: '2026-12-09T12:25:00', referenceId: 'sub-loambridge-1', read: true },
  ],
  payments: [
    { id: 'payment-northbank-nov', companyId: company.id, projectId: 'project-northbank', date: '2026-11-03', amount: 50, status: 'paid', reference: 'SF-2026-1103' },
    { id: 'payment-mill-lane-nov', companyId: company.id, projectId: 'project-mill-lane', date: '2026-11-30', amount: 50, status: 'paid', reference: 'SF-2026-1130' },
    { id: 'payment-northbank-dec', companyId: company.id, projectId: 'project-northbank', date: '2026-12-03', amount: 50, status: 'paid', reference: 'SF-2026-1203' },
    { id: 'payment-bramble-dec', companyId: 'company-bramble', projectId: 'project-bramble-fen', date: '2026-12-10', amount: 50, status: 'failed', reference: 'SF-2026-1210' },
    { id: 'payment-loambridge-dec', companyId: 'company-loambridge', projectId: 'project-loambridge-1', date: '2026-12-09', amount: 50, status: 'paid', reference: 'SF-2026-1209' },
  ],
};

export function makeSeed(scenario: DemoScenario = 'review'): DemoData {
  const data = structuredClone(base);
  if (scenario === 'review') return withPeople(data);
  data.activity = [];
  data.orders = [];
  data.deliveries = data.deliveries.filter((load) => !load.orderId);
  data.visits = [];
  data.receipts = [];
  data.invoices = [];
  if (scenario === 'empty') {
    data.projects = data.projects.filter((project) => project.companyId !== data.company.id);
    data.subscriptions = data.subscriptions.filter((sub) => sub.companyId !== data.company.id);
    data.payments = data.payments.filter((payment) => payment.companyId !== data.company.id);
    data.notifications = data.notifications.filter((notice) => notice.companyId !== data.company.id);
    data.memberships = [];
    data.deliveries = [];
    data.activeProjectId = undefined;
  }
  return withPeople(data);
}
