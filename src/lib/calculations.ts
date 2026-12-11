import type { DemoData, Invoice, PurchaseOrder, Purpose, VehicleVisit } from './models';

export const purposeLabels: Record<Purpose, string> = {
  'material-delivery': 'Material delivery',
  'material-collection': 'Material collection',
  'plant-delivery': 'Plant delivery',
  'plant-collection': 'Plant collection',
  service: 'Service vehicle',
};

const currency = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function gbp(value: number): string {
  return currency.format(value);
}

export function formatDate(value: string): string {
  const calendarDate = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0];
  const parsed = new Date(calendarDate ? calendarDate + 'T00:00:00Z' : value);
  return Number.isNaN(parsed.getTime()) ? '—' : date.format(parsed);
}

function asPounds(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100 || 0;
}

export function orderValue(order: PurchaseOrder): number {
  return asPounds(order.items.reduce((total, item) => total + asPounds(item.quantity * item.unitPrice), 0));
}

export function invoiceValue(invoice: Invoice): number {
  return asPounds(invoice.quantity * invoice.unitPrice);
}

export function reconciliation(data: DemoData, invoice: Invoice) {
  const order = data.orders.find((record) => record.id === invoice.orderId && record.projectId === invoice.projectId);
  const receipt = data.receipts.find((record) => record.id === invoice.receiptId && record.projectId === invoice.projectId);
  const delivery = receipt && data.deliveries.find((record) => record.id === receipt.deliveryId && record.projectId === invoice.projectId);
  const visit = receipt && data.visits.find((record) => record.id === receipt.visitId && record.projectId === invoice.projectId);
  const item = delivery?.itemId ? order?.items.find((record) => record.id === delivery.itemId) : order?.items[0];
  const invoiced = invoiceValue(invoice);
  const credit = asPounds(invoice.credit);
  const matched = receipt && delivery?.orderId === order?.id && visit?.deliveryId === delivery?.id && item;
  const accepted = matched ? asPounds(receipt.accepted * item.unitPrice) : null;
  const difference = accepted === null ? null : asPounds(invoiced - credit - accepted);
  return { order, item, delivery, visit, receipt, invoiced, accepted, credit, difference };
}

export function variance(data: DemoData, invoice: Invoice): number | null {
  return reconciliation(data, invoice).difference;
}

export function turnaround(visit: VehicleVisit): number | null {
  if (!visit.departedAt) return null;
  const duration = Date.parse(visit.departedAt) - Date.parse(visit.arrivedAt);
  return !Number.isFinite(duration) || duration < 0 ? null : Math.round(duration / 60_000);
}
