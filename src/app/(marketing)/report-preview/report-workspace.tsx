"use client";

import { Fragment, useId, useState } from "react";
import { ReportCharts } from "./report-charts";
import { examplePeriods, exampleProjects, exampleSuppliers, getExampleReport, type ReportSnapshot } from "./report-data";
import styles from "./report.module.css";

type Filters = { projectId: string; weekId: string; supplierId: string };
type Choice = { id: string; name: string };
type Exception = ReportSnapshot["exceptions"][number];

const defaultFilters: Filters = { projectId: "all", weekId: "all", supplierId: "all" };
const filterFields: { key: keyof Filters; label: string; all: string; options: readonly Choice[] }[] = [
  { key: "projectId", label: "Project", all: "All projects", options: exampleProjects },
  { key: "weekId", label: "Order week", all: "All weeks", options: examplePeriods },
  { key: "supplierId", label: "Supplier", all: "All suppliers", options: exampleSuppliers },
];

const count = new Intl.NumberFormat("en-GB");
const amount = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", trailingZeroDisplay: "stripIfInteger" });
const quantity = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const rate = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 });
const exceptionsPerPage = 8;

function exceptionImpact({ value, unit }: Exception) {
  if (unit === "GBP") return amount.format(value);
  if (unit === "t") return `${quantity.format(value)} t`;
  return `${count.format(value)} ${value === 1 ? "load" : "loads"}`;
}

function KeyFigures({ report }: { report: ReportSnapshot }) {
  const figures = [
    { label: "Purchase orders", value: count.format(report.orderCount), detail: "Orders raised" },
    { label: "Scheduled loads", value: count.format(report.scheduledLoads), detail: "Delivery bookings" },
    { label: "Arrivals recorded", value: count.format(report.arrivals), detail: "Loads checked in" },
    { label: "On-time arrivals", value: count.format(report.onTimeLoads),
      detail: report.arrivals ? `${rate.format(report.onTimeLoads / report.arrivals)} of recorded arrivals` : "No recorded arrivals" },
    { label: "Delivery shortfall", value: `${quantity.format(report.shortfallTonnes)} t`, detail: "Scheduled less delivered, including unarrived loads", issue: report.shortfallTonnes > 0 },
    { label: "Ordered value", value: amount.format(report.orderedValue), detail: "Based on agreed order rates" },
    { label: "Accepted value", value: amount.format(report.acceptedValue), detail: "Value of approved quantities" },
    { label: "Invoiced value", value: amount.format(report.invoicedValue), detail: "Supplier invoice subtotals" },
    { label: "Open overbilling", value: amount.format(report.openOverbilling), detail: "Positive open invoice variances", issue: report.openOverbilling > 0 },
    { label: "Rejected material", value: `${quantity.format(report.rejectedTonnes)} t`, detail: "Delivered quantity refused", issue: report.rejectedTonnes > 0 },
  ];

  return (
    <section className={styles.figures} aria-labelledby="report-figures">
      <h2 id="report-figures">Key figures</h2>
      <dl className={styles.kpis}>
        {figures.map(({ label, value, detail, issue }) => (
          <div key={label} className={styles.kpi} data-issue={issue || undefined}>
            <dt>{label}</dt>
            <dd><strong>{value}</strong><span>{detail}</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ExceptionsTable({ exceptions, invoiceExceptionCount }: {
  exceptions: ReportSnapshot["exceptions"];
  invoiceExceptionCount: number;
}) {
  const detailPrefix = useId();
  const [page, setPage] = useState(1);
  const [openException, setOpenException] = useState<string | null>(null);
  const start = (page - 1) * exceptionsPerPage;
  const visible = exceptions.slice(start, start + exceptionsPerPage);
  const lastPage = Math.ceil(exceptions.length / exceptionsPerPage);

  function changePage(next: number) {
    setPage(next);
    setOpenException(null);
  }

  return (
    <section className={styles.exceptions} aria-labelledby="report-exceptions">
      <header className={styles.exceptionsHeader}>
        <div>
          <h2 id="report-exceptions">Exception register</h2>
          <p>Open a reference to inspect the recorded issue.</p>
        </div>
        <span className={styles.exceptionCount}>{count.format(invoiceExceptionCount)} invoice {invoiceExceptionCount === 1 ? "exception" : "exceptions"}</span>
      </header>
      {exceptions.length ? (
        <div className={styles.tableRegion} role="region" aria-label="Project exceptions table" tabIndex={0}>
          <table className={styles.table}>
            <caption className="sr-only">Fictional project exceptions for the current filters</caption>
            <thead>
              <tr>
                <th scope="col">Reference</th>
                <th scope="col">Project</th>
                <th scope="col">Supplier</th>
                <th scope="col">Week</th>
                <th scope="col">Issue</th>
                <th scope="col" className={styles.impact}>Impact</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((exception) => {
                const expanded = openException === exception.id;
                const detailId = `${detailPrefix}-${exception.id}`;
                return (
                  <Fragment key={exception.id}>
                    <tr className={styles.exceptionRow} data-expanded={expanded || undefined}>
                      <th scope="row">
                        <button type="button" className={styles.disclosure} aria-expanded={expanded}
                          aria-controls={detailId} onClick={() => setOpenException((current) => current === exception.id ? null : exception.id)}>
                          <span className={styles.chevron} aria-hidden="true" />{exception.reference}
                        </button>
                      </th>
                      <td>{exception.project}</td>
                      <td>{exception.supplier}</td>
                      <td>{exception.period}</td>
                      <td><span className={styles.issue}>{exception.kind}</span></td>
                      <td className={styles.impact}>{exceptionImpact(exception)}</td>
                    </tr>
                    <tr className={styles.detailRow} hidden={!expanded} id={detailId}>
                      <td colSpan={6}>
                        <div className={styles.exceptionDetails}>
                          <h3>{exception.reference} · {exception.kind}</h3>
                          <p className={styles.exceptionContext}>{exception.project} · {exception.supplier} · {exception.period}</p>
                          <p>{exception.details}</p>
                          <p><strong>Impact</strong> {exceptionImpact(exception)}</p>
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className={styles.empty}>No exceptions in this selection.</p>}
      {exceptions.length > 0 && (
        <nav className={styles.pagination} aria-label="Exception pages">
          <p role="status">{count.format(start + 1)}–{count.format(start + visible.length)} of {count.format(exceptions.length)} exceptions</p>
          {lastPage > 1 && <div>
            <button className={styles.reset} type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
            <button className={styles.reset} type="button" disabled={page === lastPage} onClick={() => changePage(page + 1)}>Next</button>
          </div>}
        </nav>
      )}
    </section>
  );
}

export function ReportWorkspace() {
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const report = getExampleReport(filters);
  const isFiltered = filterFields.some((field) => filters[field.key] !== "all");
  const selectedScope = filterFields.map(({ key, all, options }) => options.find((option) => option.id === filters[key])?.name ?? all);

  function updateFilter(key: keyof Filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function resetFilters() {
    setFilters(defaultFilters);
  }

  return (
    <div className={styles.workspace}>
      <section className={styles.filters} aria-labelledby="report-filters">
        <div className={styles.filterHeader}>
          <h2 id="report-filters">Report filters</h2>
          <button type="button" className={styles.reset} onClick={resetFilters} disabled={!isFiltered}>Reset filters</button>
        </div>
        <div className={styles.filterGrid}>
          {filterFields.map(({ key, label, all, options }) => (
            <label key={key} className={styles.selectField}>
              <span>{label}</span>
              <select value={filters[key]} onChange={(event) => updateFilter(key, event.target.value)}>
                <option value="all">{all}</option>
                {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p className={styles.scope} role="status">{selectedScope.join(" · ")} · May 2026 · {count.format(report.orderCount)} {report.orderCount === 1 ? "order" : "orders"}</p>
      </section>
      <KeyFigures report={report} />
      <ReportCharts report={report} />
      <ExceptionsTable key={filterFields.map(({ key }) => filters[key]).join(":")}
        exceptions={report.exceptions} invoiceExceptionCount={report.invoiceExceptionCount} />
    </div>
  );
}
