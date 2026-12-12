import Link from "next/link";
import { ArrowRight } from "./product-content";
import { getExampleReport, type ReportSnapshot } from "./report-preview/report-data";
import styles from "./report-miniature.module.css";

const wholeNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const tonnes = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
});

function PreviewHeader({ id, title }: { id: string; title: string }) {
  return (
    <div className={styles.previewHeader}>
      <div>
        <h2 id={id}>{title}</h2>
        <p>May 2026</p>
      </div>
      <span className={styles.dataLabel}>Illustrative data</span>
    </div>
  );
}

function ExampleReportLink() {
  return (
    <Link className={styles.reportLink} href="/report-preview">
      View example report <ArrowRight />
    </Link>
  );
}

function DeliveryBars({ weeks }: { weeks: ReportSnapshot["weeks"] }) {
  const latestWeeks = weeks.slice(-4);
  const peak = Math.max(4, ...latestWeeks.map((week) => Math.max(week.scheduledLoads, week.arrivals)));
  const ceiling = Math.ceil(peak / 4) * 4;

  return (
    <figure className={styles.delivery}>
      <figcaption className={styles.chartHeading}>
        <h3>Loads by week</h3>
        <div className={styles.legend}>
          <span><i className={styles.scheduledBar} aria-hidden="true" /> Scheduled</span>
          <span><i className={styles.arrivedBar} aria-hidden="true" /> Arrived</span>
        </div>
      </figcaption>
      <div className={styles.chart}>
        <div className={styles.chartScale} aria-hidden="true">
          <span>{wholeNumber.format(ceiling)}</span>
          <span>{wholeNumber.format(ceiling / 2)}</span>
          <span>0</span>
        </div>
        <ol className={styles.weeks} role="list">
          {latestWeeks.map((week) => {
            const summary = `${wholeNumber.format(week.scheduledLoads)} scheduled, ${wholeNumber.format(week.arrivals)} arrived`;
            return (
              <li key={week.id} title={summary}>
                <div className={styles.weekBars} aria-hidden="true">
                  <span className={styles.scheduledBar} style={{ height: `${week.scheduledLoads / ceiling * 100}%` }} />
                  <span className={styles.arrivedBar} style={{ height: `${week.arrivals / ceiling * 100}%` }} />
                </div>
                <span className={styles.weekLabel}>{week.label}</span>
                <span className={styles.visuallyHidden}>, {summary}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </figure>
  );
}

export function ProjectReportPreview() {
  const report = getExampleReport({});
  const { scheduledLoads, arrivals, onTimeLoads } = report;
  const onTime = arrivals > 0 ? `${wholeNumber.format(onTimeLoads / arrivals * 100)}%` : "—";
  const stats = [
    ["Scheduled loads", wholeNumber.format(scheduledLoads)],
    ["Arrivals", wholeNumber.format(arrivals)],
    ["On-time arrivals", onTime],
  ];

  return (
    <section className={`${styles.preview} ${styles.overview}`} aria-labelledby="hero-report-title">
      <PreviewHeader id="hero-report-title" title="Project intelligence" />
      <dl className={styles.stats}>
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <DeliveryBars weeks={report.weeks} />
      <ExampleReportLink />
    </section>
  );
}

export function ReconciliationReportPreview() {
  const { orderedValue, acceptedValue, invoicedValue, openOverbilling, invoiceExceptionCount, shortfallTonnes, rejectedTonnes } = getExampleReport({});
  const values = [
    { label: "Ordered", amount: orderedValue, style: styles.orderedFill },
    { label: "Accepted", amount: acceptedValue, style: styles.acceptedFill },
    { label: "Invoiced", amount: invoicedValue, style: styles.invoicedFill },
  ];
  const total = Math.max(1, ...values.map(({ amount }) => amount));

  return (
    <section className={styles.preview} aria-labelledby="reconciliation-preview-title">
      <PreviewHeader id="reconciliation-preview-title" title="Reconciliation at a glance" />
      <div className={styles.reconciliation}>
        <div className={styles.reportCard}>
          <h3>Order, receipt and invoice values</h3>
          <dl className={styles.spend}>
            {values.map(({ label, amount, style }) => (
              <div key={label} className={styles.spendRow}>
                <dt>{label}</dt>
                <dd>
                  {pounds.format(amount)}
                  <span className={styles.spendTrack} aria-hidden="true">
                    <span className={style} style={{ width: `${amount / total * 100}%` }} />
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className={styles.reportCard}>
          <h3>Exceptions to review</h3>
          <dl className={styles.review}>
            <div>
              <dt>Invoice exceptions</dt>
              <dd>{wholeNumber.format(invoiceExceptionCount)}</dd>
            </div>
            <div>
              <dt>Open overbilling</dt>
              <dd>{pounds.format(openOverbilling)}</dd>
            </div>
            <div>
              <dt>Delivery shortfall</dt>
              <dd>{tonnes.format(shortfallTonnes)} t</dd>
            </div>
            <div>
              <dt>Rejected on delivery</dt>
              <dd>{tonnes.format(rejectedTonnes)} t</dd>
            </div>
          </dl>
        </div>
      </div>
      <ExampleReportLink />
    </section>
  );
}
