import type { DemoData } from './models';

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function byId<T extends { id: string }>(records: T[], description: string): Map<string, T> {
  invariant(Array.isArray(records), 'The saved workspace data is incomplete.');
  const result = new Map<string, T>();
  for (const record of records) {
    invariant(record?.id && !result.has(record.id), 'Duplicate or missing ' + description + ' identifier.');
    result.set(record.id, record);
  }
  return result;
}

function nonNegative(value: number) {
  return Number.isFinite(value) && value >= 0;
}

export function validateDemoData(data: DemoData): void {
  invariant(data?.company?.id, 'A company account is required.');
  invariant(Array.isArray(data.ownerCompanies), 'The saved company list is incomplete.');
  const companies = byId([data.company, ...data.ownerCompanies], 'company');
  const projects = byId(data.projects, 'project');
  const suppliers = byId(data.suppliers, 'supplier');
  const orders = byId(data.orders, 'purchase order');
  const deliveries = byId(data.deliveries, 'delivery');
  const visits = byId(data.visits, 'vehicle visit');
  const receipts = byId(data.receipts, 'goods receipt');
  const invoices = byId(data.invoices, 'invoice');
  const subscriptions = byId(data.subscriptions, 'subscription');
  const memberships = byId(data.memberships, 'membership');
  const notifications = byId(data.notifications, 'notification');
  const payments = byId(data.payments, 'payment');

  for (const project of projects.values()) {
    invariant(companies.has(project.companyId), 'A project must belong to a registered company.');
  }
  for (const membership of memberships.values()) {
    invariant(projects.has(membership.projectId), 'An access request must belong to an existing project.');
    invariant(membership.status !== 'approved' || membership.role, 'Assign a role before approving an access request.');
    invariant(membership.role !== 'platform-owner' && membership.requestedRole !== 'platform-owner', 'Platform owner is a separate workspace.');
  }
  for (const supplier of suppliers.values()) {
    invariant(companies.has(supplier.companyId), 'A supplier must belong to a registered company.');
  }

  for (const order of orders.values()) {
    const project = projects.get(order.projectId);
    const supplier = suppliers.get(order.supplierId);
    invariant(project && supplier?.companyId === project.companyId, 'Select a supplier from the project’s company.');
    invariant(order.items.length > 0, 'Add at least one purchase order item.');
    byId(order.items, 'order item');
    for (const item of order.items) {
      invariant(nonNegative(item.quantity) && item.quantity > 0, 'Enter a positive order quantity.');
      invariant(nonNegative(item.unitPrice), 'Enter a valid unit price.');
    }
  }
  const scheduled = new Map<string, number>();
  for (const load of deliveries.values()) {
    invariant(projects.has(load.projectId), 'A delivery must belong to an existing project.');
    invariant(nonNegative(load.quantity), 'Enter a valid scheduled quantity.');
    if (!load.orderId) continue;
    const order = orders.get(load.orderId);
    invariant(order?.projectId === load.projectId, 'The delivery and purchase order must belong to the same project.');
    const item = load.itemId ? order.items.find((line) => line.id === load.itemId) : order.items[0];
    invariant(item, 'Select an item from this purchase order.');
    const key = order.id + '/' + item.id;
    const total = (scheduled.get(key) ?? 0) + load.quantity;
    invariant(total <= item.quantity + 0.000001, 'Scheduled loads cannot exceed the ordered quantity.');
    scheduled.set(key, total);
  }
  for (const visit of visits.values()) {
    invariant(projects.has(visit.projectId), 'A vehicle visit must belong to an existing project.');
    if (visit.deliveryId) {
      const load = deliveries.get(visit.deliveryId);
      invariant(load?.projectId === visit.projectId, 'The vehicle visit and delivery must belong to the same project.');
      invariant(load.routing === 'approved', 'Approve unloading instructions before recording the scheduled arrival.');
    }
    const arrived = Date.parse(visit.arrivedAt);
    invariant(Number.isFinite(arrived), 'Enter a valid arrival date and time.');
    invariant(!visit.departedAt || Date.parse(visit.departedAt) >= arrived, 'Departure cannot be before arrival.');
  }

  for (const receipt of receipts.values()) {
    const load = deliveries.get(receipt.deliveryId);
    const visit = visits.get(receipt.visitId);
    invariant(load?.projectId === receipt.projectId && visit?.projectId === receipt.projectId && visit.deliveryId === load.id, 'The receipt must identify a matching delivery and vehicle visit.');
    invariant([receipt.delivered, receipt.accepted, receipt.rejected, receipt.shortage].every(nonNegative), 'Enter valid receipt quantities.');
    invariant(receipt.accepted + receipt.rejected <= receipt.delivered + 0.000001, 'Accepted and rejected quantities cannot exceed the delivered quantity.');
  }
  for (const invoice of invoices.values()) {
    const order = orders.get(invoice.orderId);
    invariant(order?.projectId === invoice.projectId && order.supplierId === invoice.supplierId, 'The invoice, supplier and purchase order must match the same project.');
    invariant([invoice.quantity, invoice.unitPrice, invoice.credit].every(nonNegative), 'Enter valid invoice quantities, price and credit.');
    invariant(invoice.credit <= Math.round(invoice.quantity * invoice.unitPrice * 100) / 100, 'The credit cannot be greater than the invoice value.');
    if (invoice.receiptId) {
      const receipt = receipts.get(invoice.receiptId);
      const load = receipt ? deliveries.get(receipt.deliveryId) : undefined;
      invariant(receipt?.projectId === invoice.projectId && load?.orderId === invoice.orderId, 'The selected receipt must belong to the invoice’s purchase order.');
    }
  }
  for (const subscription of subscriptions.values()) {
    invariant(projects.get(subscription.projectId)?.companyId === subscription.companyId, 'A subscription must belong to the project’s company.');
    invariant(nonNegative(subscription.monthlyAmount), 'Enter a valid monthly subscription amount.');
  }
  for (const event of [...notifications.values(), ...payments.values()]) {
    invariant(companies.has(event.companyId), 'The company must exist before recording billing activity.');
    invariant(!event.projectId || projects.get(event.projectId)?.companyId === event.companyId, 'Billing activity must belong to the project’s company.');
  }
}
