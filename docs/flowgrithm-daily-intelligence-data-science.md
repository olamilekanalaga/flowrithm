# Daily Intelligence data science architecture

## Eight layers

```mermaid
flowchart TD
  A["1 · Data collection<br/>Orders, approved routing, Gate and visitor events,<br/>goods receipts, equipment events, invoices and payments"]
  B["2 · Data engineering<br/>Authorised PostgreSQL source views and queries,<br/>record identity, units, dates and provenance"]
  C["3 · Descriptive analytics<br/>Personal, project, company and platform metrics,<br/>with sources and data freshness"]
  D["4 · Diagnostic analytics<br/>Evidence-backed rule findings and verified exceptions"]
  E["5 · Predictive analytics<br/>Future validated baselines, forecasts and uncertainty"]
  F["6 · Prescriptive analytics<br/>Future constrained recommendations for human review"]
  G["7 · AI interpretation<br/>Optional explanation of an authorised report version"]
  H["8 · Intelligence distribution<br/>Daily Intelligence, My Activity, manual records,<br/>suggestions and actionable in-app notifications"]
  A --> B --> C --> D --> H
  C -. Historical readiness .-> E -. Validated predictions .-> F
  F -. Approved future rollout .-> H
  C -. Eligible report version .-> G
  D -. Scoped report findings .-> G
  G -. Optional interpretation .-> H
```

Core includes descriptive reports and deterministic diagnostic findings. Optional AI entitlement controls interpretation and Ask independently of Core access. The predictive and prescriptive layers are design preparation. This increment runs no predictive models and makes no external AI calls.

## Departmental reporting

| Workspace | Report scope | Selected record families and findings |
| --- | --- | --- |
| Traffic Marshal | Authorised project, or the signed-in actor's Gate activity | Arrivals, recorded departures, vehicles on site, visitor totals, equipment movements and evidence exceptions |
| Site Management | Assigned project, with existing permissions | Scheduled activities, approved routing, missing or partial allocations, visits, visitor totals, collections and operational exceptions |
| Procurement | Assigned project purchasing and authorised equipment records | Orders, ordered and received quantities, residual deliveries, hire and off-hire milestones, supplier collections and order exceptions |
| Finance | Assigned project financial records | Commitments, accepted receipt value, unbilled hire estimates, invoice and payment balances, repair evidence and unresolved matches |
| Company Management | Authorised projects within the signed-in company | Project and supplier comparisons, expenditure, equipment hire and operational and commercial exceptions |
| Platform Owner | Platform business and security metadata | Company registrations, subscriptions, revenue, AI consumption, platform costs, usage and security event summaries |

My Activity groups authorised actions recorded by the signed-in employee. Project reports group records for the whole authorised workspace. Counts describe activity captured in Flowgrithm. Incomplete reporting, assignment changes and shift boundaries affect those counts. The platform report uses platform sources and excludes customer operational records.

## Metrics and evidence

| Metric | Definition and source |
| --- | --- |
| Activity expected | Count scheduled load or activity records with the selected working date. Keep expected quantities grouped by unit. A date-only schedule supports day-level comparisons. |
| Missing or partial routing | A scheduled load lacks an approved applicable route or has less approved allocated quantity than expected. Link the affected load and approved routing version where available. |
| Gate arrivals and departures | Count recorded arrival and departure events falling in the period independently. Multiple assets on one vehicle remain one vehicle visit. |
| Vehicles on site | For an as-of point, a visit has arrived and its departure is either absent or later than that point. Unknown departure means no departure is recorded at the report cutoff. |
| Visitor totals | Count separately in the authorised Gate or Site projection. Personal visitor details stay in the dedicated authorised record view. |
| Physical equipment and hire | Physical state uses equipment movement links and Gate departure. A hire or off-hire event has a separate effective time. A stopped charge and a physical collection can occur at different times. |
| Collection interval | Observed elapsed time from the defined off-hire milestone to recorded Gate OUT. An open collection is right-censored at the report cutoff. Keep that condition visible when presenting intervals. |
| Supplier punctuality | Compare observed departure against a documented collection cutoff at matching precision. A date-only appointment supports a late-day assessment. Use distinct vehicle events for a vehicle comparison. |
| Ordered and accepted | Read ordered quantities from purchase order lines. Derive accepted quantities from approved receipt lines, preserving units and project linkage. Compute accepted value at the verified order-line rate. |
| Outstanding order | Subtract approved accepted quantities from the corresponding order quantities, using identical units. Calculate the remaining order value at the originating line rate. |
| Invoiced and paid | Sum recorded invoice subtotals and append-only payment entries separately. Deductions and partial payments are linked to the invoice line. Missing payment evidence remains distinguishable from a recorded zero-value amount. |
| Outstanding invoice balance | Recorded invoice subtotal less approved supplier credits and recorded payments. Review unresolved lines separately and retain order, receipt and invoice references. |
| Estimated unbilled hire | Calculate contractual charge using recorded effective dates, rates and minimum terms, then deduct only credit-adjusted invoice amounts that are reliably attributable to the asset. Usage-priced terms without measured usage remain unavailable. |
| Repair expenditure | Use authorised repair order and invoice amounts linked to the equipment or repair event where recorded. An operational repair event alone does not establish expenditure. |
| Platform usage and revenue | Aggregate platform commercial records in their defined currency and period. Label simulated provider consumption, estimated usage cost and reconciled spend separately. |

Store timestamps consistently and bucket calendar-day reports in the project or configured reporting timezone. A local day starts at local midnight and ends at the next local midnight, including daylight-saving transitions. Distinguish event time, recording time, source freshness and report calculation time. An unrecorded measurement yields an unavailable value. A complete query with no matching rows can establish a zero count.

## Generation, versioning and distribution

1. Validate the current authenticated actor and requested role, membership, report type, project and company before loading data or calculating restricted metrics. Reuse the verified RPCs and authorised PostgreSQL projections. Server-selected scope controls the calculation.
2. Build deterministic metrics and diagnostic findings from the source records. Give each finding its supporting identifiers and relevant permission-safe operational destination. Preserve units, date precision, approval status and freshness. Records and calculations stay authoritative in PostgreSQL.
3. Version results using viewer, report scope, date, metric definition and a fingerprint of the authorised result. Recheck current permissions and authorised content before reusing a cached version. Record calculation time. Changes to material source records, metric definitions or permissions can invalidate a result or disallow access.
4. Bind any later optional interpretation to the authorised report version and its permissions. Generate only when entitled and needed, and use a checked, idempotent worker to prevent duplicate work for competing opens. Reuse the cached interpretation for unchanged eligible reads. Accept interpretations that explain the supplied metrics and cite selected records. The deterministic report never depends on the provider.
5. Provide dated historical reports and self activity separately from actionable in-app notifications. Dedupe continuing conditions by scope, type and supporting identity. Resolve or suppress stale events when the source condition clears or the actor loses access. Store day and shift preferences without assuming a common finish time.
6. Track report calculation and interpretation independently. Capture measured calculation latency, cache version and provider-request usage where applicable. Keep raw provider costs and commercial margins in the authorised platform view only.

The local backend adds scoped report reads and a version layer for authorised Daily Intelligence. Scheduler preferences and identified alert candidates are separate from a deployed background schedule. An interpretation that can be requested in review is a deterministic, labelled draft.

## Contextual suggestions

The Daily Intelligence adapter supplies verified suggestion IDs, date, scope and counts from the same underlying records as the report. A role-specific registry binds each ID to a permitted prompt and manual route. The shared adaptive ranker combines applicable report context with local recency and selection history. Unknown conditions and rows belonging to another role are omitted. The Core view links directly to the relevant manual records. The optional Ask link passes a known suggestion ID, a calendar date and a recognised project scope. The Ask view checks the entitlement again and prefills an editable composer. Opening the link does not create a message or submit an action. Historical report questions retain their report date and use that dated report context.

## Diagnostic policy

Start with transparent business rules. An accepted quantity differing from the corresponding invoice quantity, an unpublished unloading destination, missing departure, or another recorded incident can be shown with the responsible source records. Repeated supplier delays or unusually long visits are observations. Time of day, incomplete schedules, gate processes and the mix of vehicle activities can affect comparisons. Review a threshold against the appropriate project and activity type before attributing patterns or changing operations. Keep measurements, assumptions and unavailable details visible.

## Predictive readiness and modelling plan

| Future outcome | Baseline and required evidence | Evaluation and uncertainty |
| --- | --- | --- |
| Supplier collection interval | Cohort median for observed intervals and a Kaplan–Meier estimate when uncollected assets are censored. Use one off-hire milestone definition and comparable equipment contracts. | Backtest on later periods and, where authorised, unseen projects. Evaluate interval coverage and time-dependent calibration with confidence intervals. |
| Delivery reliability | Historical on-time proportion by compatible schedule precision and activity type. Train a more complex model only after it improves a transparent baseline. | Hold out later deliveries and keep repeat loads or supplier cohorts from leaking across validation partitions. Report calibration, Brier score and Wilson intervals for proportions. |
| Vehicle turnaround | Median and empirical quantiles by gate and vehicle purpose. Compare against quantile regression only with supported, available-at-arrival inputs. | Use time-ordered out-of-sample evaluation, median absolute error and coverage of the predicted interval. Report open visits separately. |
| Operational anomalies | Business-rule thresholds followed by a robust median or seasonally matched baseline when history exists. Use a defined exposure denominator for rates. | Review false-positive and escalation rates alongside known examples. Incomplete data and unverified labels stay visible. |
| Equipment hire cost | Contractual calculation remains authoritative. A future forecast may reuse a validated interval model to express possible remaining time and charges under known terms. | Test on closed hire episodes. Report the error of estimated charges and coverage of the range, separated from invoice liabilities. |
| Financial discrepancy risk | Historical mismatch proportion for the same source scope and an eligible point-in-time feature set. Use verified match and resolution labels. | Split by invoice or supplier as appropriate, validate calibration and measure precision and recall at review-capacity thresholds. Exclude information only available after the prediction date. |

Before a pilot, verify entity-link coverage, timestamps, units, evidence availability, outcome consistency and independence within the intended cohort. Define the intended decision, target prevalence and tolerated error, then determine the necessary sample size. For a simple proportion, a 95% interval with a worst-case margin near ten percentage points needs about 97 independent observations as a planning calculation. Repeated loads, assets and supplier activity generally reduce the effective sample size. Use a cluster-aware analysis and the selected interval method to verify precision. Require sufficient complete periods in both training and held-out testing, and report uncertainty or withhold the estimate for sparse cohorts.

A future recommendation should state its evidential basis and limitations. Examples include reviewing a collection appointment with repeated verified delays or investigating a routing gap before a scheduled arrival. Treat operating constraints, approval roles and site traffic management instructions as hard requirements. Evaluate proposed changes offline and through authorised human review. Recommendations do not autonomously create orders, publish site instructions, or record operational or financial actions.

Train only on appropriately authorised data and validate within the permitted tenant scope. Keep cross-company training inactive until authority, safeguards and validation are established. This plan concerns the approved operational and commercial records. Material consumption, labour productivity, construction production and workforce planning are outside this increment.
