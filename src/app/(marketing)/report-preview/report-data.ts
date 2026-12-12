export const exampleProjects = [
  { id: "riverside", name: "Riverside Enabling Works" },
  { id: "foundry", name: "Foundry Access Road" },
  { id: "west-yard", name: "West Yard Formation" },
] as const;

export const examplePeriods = [
  { id: "2026-05-04", name: "4–10 May" },
  { id: "2026-05-11", name: "11–17 May" },
  { id: "2026-05-18", name: "18–24 May" },
  { id: "2026-05-25", name: "25–31 May" },
] as const;

const suppliers = [
  { id: "cedarline", name: "Cedarline Aggregates", unitPricePence: 2875 },
  { id: "wrenfield", name: "Wrenfield Materials", unitPricePence: 3425 },
  { id: "fellmere", name: "Fellmere Stone", unitPricePence: 2590 },
  { id: "ashwater", name: "Ashwater Supply", unitPricePence: 3875 },
  { id: "moorbank", name: "Moorbank Materials", unitPricePence: 3010 },
] as const;

export const exampleSuppliers = suppliers.map(({ id, name }) => ({ id, name }));

export type ReportFilters = {
  projectId?: string;
  weekId?: string;
  supplierId?: string;
};

type ReportWeek = {
  id: string;
  label: string;
  scheduledLoads: number;
  arrivals: number;
  onTimeLoads: number;
  orderedValue: number;
  acceptedValue: number;
  invoicedValue: number;
};

type SupplierSummary = {
  id: string;
  name: string;
  scheduledLoads: number;
  arrivals: number;
  onTimeLoads: number;
  lateLoads: number;
  shortfallTonnes: number;
};

export type ReportException = {
  id: string;
  project: string;
  supplier: string;
  reference: string;
  kind: "Invoice variance" | "Delivery shortfall" | "Rejected material" | "Late arrivals";
  value: number;
  unit: "GBP" | "t" | "loads";
  period: string;
  details: string;
};

export type ReportSnapshot = {
  orderCount: number;
  scheduledLoads: number;
  arrivals: number;
  onTimeLoads: number;
  orderedValue: number;
  acceptedValue: number;
  invoicedValue: number;
  openOverbilling: number;
  shortfallTonnes: number;
  rejectedTonnes: number;
  invoiceExceptionCount: number;
  weeks: ReportWeek[];
  invoiceStatus: { label: string; value: number }[];
  suppliers: SupplierSummary[];
  exceptions: ReportException[];
};

const currency = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const pounds = (pence: number) => pence / 100;

function exampleOrder(projectIndex: number, weekIndex: number, orderIndex: number) {
  const index = weekIndex * 9 + projectIndex * 3 + orderIndex;
  const project = exampleProjects[projectIndex];
  const week = examplePeriods[weekIndex];
  const supplier = suppliers[(index + projectIndex + weekIndex) % suppliers.length];
  const scheduledLoads = 4 + ((index * 7 + weekIndex + projectIndex * 2) % 5);
  const missingLoads = Number(index % 5 === 1) + Number(index % 11 === 3);
  const arrivals = scheduledLoads - missingLoads;
  const lateLoads = Number(index % 4 === 1) + Number(index % 9 === 4);
  const onTimeLoads = arrivals - lateLoads;
  const tonnesPerLoad = 20 + (index % 3) * 2;
  const scheduledTonnes = scheduledLoads * tonnesPerLoad;
  const deliveredTonnes = arrivals * tonnesPerLoad - (index % 6 === 2 ? 3 : 0);
  const rejectedTonnes = index % 7 === 5 ? 4 + (index % 3) : 0;
  const acceptedTonnes = deliveredTonnes - rejectedTonnes;
  const orderedPence = scheduledTonnes * supplier.unitPricePence;
  const acceptedPence = acceptedTonnes * supplier.unitPricePence;
  const invoiceRecorded = index % 6 !== 0;
  const billedTonnes = acceptedTonnes + (index % 5 === 2 ? 8 : index % 11 === 4 ? -3 : 0);
  const billedRate = supplier.unitPricePence + (index % 8 === 5 ? 150 : 0);
  const invoicedPence = invoiceRecorded ? billedTonnes * billedRate : 0;
  const variancePence = invoiceRecorded ? invoicedPence - acceptedPence : 0;

  return {
    project, week, supplier, scheduledLoads, arrivals, onTimeLoads, lateLoads,
    scheduledTonnes, deliveredTonnes, rejectedTonnes, acceptedTonnes,
    orderedPence, acceptedPence, invoiceRecorded, billedTonnes, billedRate, invoicedPence, variancePence,
    reference: `PO-${2401 + index}`,
  };
}

// Illustrative purchase orders, shared only by the public marketing report.
const orders = examplePeriods.flatMap((_, weekIndex) =>
  exampleProjects.flatMap((_, projectIndex) =>
    Array.from({ length: 3 }, (_, orderIndex) => exampleOrder(projectIndex, weekIndex, orderIndex)),
  ),
);

type ExampleOrder = (typeof orders)[number];

function total(rows: ExampleOrder[], value: (row: ExampleOrder) => number) {
  return rows.reduce((sum, row) => sum + value(row), 0);
}

function matches(value: string, selection?: string) {
  return !selection || selection === "all" || selection === value;
}

function exceptionsFor(row: ExampleOrder): ReportException[] {
  const base = { project: row.project.name, supplier: row.supplier.name, reference: row.reference, period: row.week.name };
  const exceptions: ReportException[] = [];
  if (row.variancePence !== 0) {
    exceptions.push({
      ...base, id: row.reference + "-invoice", kind: "Invoice variance", unit: "GBP", value: pounds(row.variancePence),
      details: `${row.acceptedTonnes} t accepted at the agreed rate of ${currency.format(pounds(row.supplier.unitPricePence))}/t. ${row.billedTonnes} t invoiced at ${currency.format(pounds(row.billedRate))}/t. Accepted value ${currency.format(pounds(row.acceptedPence))}, invoiced value ${currency.format(pounds(row.invoicedPence))}.`,
    });
  }
  if (row.scheduledTonnes > row.deliveredTonnes) {
    exceptions.push({
      ...base, id: row.reference + "-shortfall", kind: "Delivery shortfall", unit: "t", value: row.scheduledTonnes - row.deliveredTonnes,
      details: `${row.scheduledTonnes} t scheduled across ${row.scheduledLoads} loads. ${row.deliveredTonnes} t recorded across ${row.arrivals} arrivals.`,
    });
  }
  if (row.rejectedTonnes > 0) {
    exceptions.push({
      ...base, id: row.reference + "-receipt", kind: "Rejected material", unit: "t", value: row.rejectedTonnes,
      details: `${row.deliveredTonnes} t delivered. ${row.acceptedTonnes} t accepted on the receipt.`,
    });
  }
  if (row.lateLoads > 0) {
    exceptions.push({
      ...base, id: row.reference + "-arrivals", kind: "Late arrivals", unit: "loads", value: row.lateLoads,
      details: `${row.arrivals} loads arrived. ${row.onTimeLoads} arrived within their scheduled slot.`,
    });
  }
  return exceptions;
}

const exceptionPriority: Record<ReportException["kind"], number> = {
  "Invoice variance": 0,
  "Delivery shortfall": 1,
  "Rejected material": 2,
  "Late arrivals": 3,
};

export function getExampleReport(filters: ReportFilters = {}): ReportSnapshot {
  const rows = orders.filter(row =>
    matches(row.project.id, filters.projectId) &&
    matches(row.week.id, filters.weekId) &&
    matches(row.supplier.id, filters.supplierId),
  );
  const invoiceExceptionCount = rows.filter(row => row.variancePence !== 0).length;
  const matchedCount = rows.filter(row => row.invoiceRecorded && row.variancePence === 0).length;

  return {
    orderCount: rows.length,
    scheduledLoads: total(rows, row => row.scheduledLoads),
    arrivals: total(rows, row => row.arrivals),
    onTimeLoads: total(rows, row => row.onTimeLoads),
    orderedValue: pounds(total(rows, row => row.orderedPence)),
    acceptedValue: pounds(total(rows, row => row.acceptedPence)),
    invoicedValue: pounds(total(rows, row => row.invoicedPence)),
    openOverbilling: pounds(total(rows, row => Math.max(0, row.variancePence))),
    shortfallTonnes: total(rows, row => row.scheduledTonnes - row.deliveredTonnes),
    rejectedTonnes: total(rows, row => row.rejectedTonnes),
    invoiceExceptionCount,
    weeks: examplePeriods.filter(period => matches(period.id, filters.weekId)).map(period => {
      const weekRows = rows.filter(row => row.week.id === period.id);
      return {
        id: period.id,
        label: period.name,
        scheduledLoads: total(weekRows, row => row.scheduledLoads),
        arrivals: total(weekRows, row => row.arrivals),
        onTimeLoads: total(weekRows, row => row.onTimeLoads),
        orderedValue: pounds(total(weekRows, row => row.orderedPence)),
        acceptedValue: pounds(total(weekRows, row => row.acceptedPence)),
        invoicedValue: pounds(total(weekRows, row => row.invoicedPence)),
      };
    }),
    invoiceStatus: [
      { label: "Matched", value: matchedCount },
      { label: "Variance to review", value: invoiceExceptionCount },
      { label: "Awaiting invoice", value: rows.filter(row => !row.invoiceRecorded).length },
    ],
    suppliers: exampleSuppliers.flatMap(supplier => {
      const supplierRows = rows.filter(row => row.supplier.id === supplier.id);
      return supplierRows.length ? [{
        ...supplier,
        scheduledLoads: total(supplierRows, row => row.scheduledLoads),
        arrivals: total(supplierRows, row => row.arrivals),
        onTimeLoads: total(supplierRows, row => row.onTimeLoads),
        lateLoads: total(supplierRows, row => row.lateLoads),
        shortfallTonnes: total(supplierRows, row => row.scheduledTonnes - row.deliveredTonnes),
      }] : [];
    }).sort((a, b) => b.arrivals - a.arrivals || a.name.localeCompare(b.name)),
    exceptions: rows.flatMap(exceptionsFor).sort((a, b) =>
      exceptionPriority[a.kind] - exceptionPriority[b.kind] || Math.abs(b.value) - Math.abs(a.value),
    ),
  };
}
