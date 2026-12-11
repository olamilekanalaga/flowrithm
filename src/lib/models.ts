export type Role =
  | 'main-manager'
  | 'site-manager'
  | 'procurement'
  | 'traffic-marshal'
  | 'supervisor'
  | 'finance'
  | 'commercial'
  | 'platform-owner';

export type Purpose =
  | 'material-delivery'
  | 'material-collection'
  | 'plant-delivery'
  | 'plant-collection'
  | 'service';

export interface Company {
  id: string;
  name: string;
  registrationNumber: string;
  contactName: string;
  email: string;
  registeredAt: string;
  phone?: string;
}

export interface Project {
  id: string;
  companyId: string;
  name: string;
  location: string;
  createdAt: string;
}

/** Assigned example identities, with no password or authentication credentials. */
export interface User {
  id: string;
  companyId?: string;
  name: string;
  email: string;
  roles: Role[];
}

export interface Membership {
  id: string;
  projectId: string;
  name: string;
  email: string;
  requestedRole: Role;
  role?: Role;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedAt?: string;
}

export interface Supplier {
  id: string;
  companyId: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
}

export interface OrderItem {
  id: string;
  material: string;
  specification: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

export interface PurchaseOrder {
  id: string;
  projectId: string;
  reference: string;
  supplierId: string;
  orderedAt: string;
  status: 'draft' | 'ordered' | 'completed';
  items: OrderItem[];
  notes?: string;
}

export interface Delivery {
  id: string;
  projectId: string;
  orderId?: string;
  itemId?: string;
  reference: string;
  scheduledAt: string;
  quantity: number;
  gate: string;
  unloadingLocation: string;
  instructions: string;
  routing: 'pending' | 'approved';
  status: 'expected' | 'on-site' | 'departed';
  purpose: Purpose;
}

export interface VehicleVisit {
  id: string;
  projectId: string;
  deliveryId?: string;
  reference: string;
  registration: string;
  purpose: Purpose;
  arrivedAt: string;
  departedAt?: string;
  gate: string;
  notes?: string;
  reviewStatus?: 'pending' | 'approved';
  unloadingLocation?: string;
  instructions?: string;
  capture?: 'manual' | 'simulated-anpr';
}

export interface GoodsReceipt {
  id: string;
  projectId: string;
  deliveryId: string;
  visitId: string;
  reference: string;
  delivered: number;
  accepted: number;
  rejected: number;
  shortage: number;
  damage: boolean;
  notes?: string;
  evidence?: string;
  recordedAt: string;
  status: 'approved' | 'exception';
}

export interface Invoice {
  id: string;
  projectId: string;
  orderId: string;
  receiptId?: string;
  reference: string;
  supplierId: string;
  issuedAt: string;
  dueAt: string;
  quantity: number;
  unitPrice: number;
  credit: number;
  paidAt?: string;
  resolution?: string;
  evidence?: string;
  paymentReference?: string;
  paymentAmount?: number;
  vatRate?: number;
  status: 'pending' | 'disputed' | 'resolved' | 'paid';
}

export interface Subscription {
  id: string;
  companyId: string;
  projectId: string;
  monthlyAmount: number;
  activatedAt: string;
  renewsAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  status: 'active' | 'pending-payment' | 'past-due' | 'cancelling' | 'cancelled';
}

export interface Notification {
  id: string;
  companyId: string;
  projectId?: string;
  type: 'registration' | 'activation' | 'payment-failed' | 'cancellation';
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  referenceId?: string;
}

export interface OwnerPayment {
  id: string;
  companyId: string;
  projectId?: string;
  date: string;
  amount: number;
  status: 'paid' | 'failed';
  reference: string;
}

export interface DemoData {
  company: Company;
  ownerCompanies: Company[];
  projects: Project[];
  memberships: Membership[];
  suppliers: Supplier[];
  orders: PurchaseOrder[];
  deliveries: Delivery[];
  visits: VehicleVisit[];
  receipts: GoodsReceipt[];
  invoices: Invoice[];
  subscriptions: Subscription[];
  notifications: Notification[];
  payments: OwnerPayment[];
  /** Persist the selected customer project without coupling views to storage. */
  activeProjectId?: string;
}
