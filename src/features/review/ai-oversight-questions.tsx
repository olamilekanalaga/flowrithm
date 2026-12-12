"use client";

import { useState } from "react";
import { Button, Card, Field } from "@/components/ui";
import {
  countQuestions, oversightCompanies, oversightDate, oversightDay, oversightNumber, oversightProjects,
  oversightRate, oversightTimestamp, oversightUSD, questionEvents, useQuestionInteractions, type QuestionEvent,
} from "./ai-oversight-data";
import { OversightTable, RankedCounts } from "./ai-oversight-shared";
import { ReviewFactTable, ReviewMatrix } from "./review-tables";
import styles from "./ai-oversight.module.css";

const defaultFilters = { days: "7", company: "", project: "", department: "" };
const formatCount = (value: number) => oversightNumber.format(value);
const formatRate = (completed: number, count: number) => count ? oversightRate.format(completed / count) : "—";
type UsageDimension = "department" | "companyId" | "projectId";

export function AiQuestionIntelligence() {
  const [filters, setFilters] = useState(defaultFilters);
  const [dimension, setDimension] = useState<UsageDimension>("department");
  const [limit, setLimit] = useState(8);
  const [focused, setFocused] = useState<QuestionEvent>();
  const recorded = useQuestionInteractions();
  const events = [...recorded, ...questionEvents];
  const departments = [...new Set(events.map(row => row.department))];
  const days = Number(filters.days);
  const cutoff = oversightDate - days * oversightDay;
  const scoped = events.filter(row =>
    (!filters.company || row.companyId === filters.company)
    && (!filters.project || row.projectId === filters.project)
    && (!filters.department || row.department === filters.department));
  const current = scoped.filter(row => Date.parse(row.at) > cutoff);
  const prior = scoped.filter(row => Date.parse(row.at) <= cutoff && Date.parse(row.at) > cutoff - days * oversightDay);
  const completed = current.filter(row => row.outcome === "Completed").length;
  const suggestionUses = current.filter(row => row.suggestion);
  const suggestedCompletion = suggestionUses.filter(row => row.outcome === "Completed").length;
  const direct = current.filter(row => !row.suggestion);
  const usage = countQuestions(current, dimension);
  const functions = countQuestions(current, "functionName");
  const historicFunctions = new Map(countQuestions(prior, "functionName").map(row => [row.label, row.count]));
  const emerging = functions.map(row => ({
    ...row, prior: historicFunctions.get(row.label) ?? 0, change: row.count - (historicFunctions.get(row.label) ?? 0),
  })).filter(row => row.change > 0).sort((a, b) => b.change - a.change || b.count - a.count).slice(0, 5);
  const unsuccessful = countQuestions(current.filter(row =>
    ["Failed", "Unsupported", "Permission denied", "Out of domain"].includes(row.outcome)), "functionName");
  const unsupported = countQuestions(current.filter(row => row.outcome === "Unsupported"), "functionName");
  const eligibleProjects = Object.entries(oversightProjects)
    .filter(([, project]) => !filters.company || project.companyId === filters.company);

  function changeFilters(updates: Partial<typeof filters>) {
    setFilters(previous => ({ ...previous, ...updates }));
    setFocused(undefined);
    setLimit(8);
  }

  return <div className={styles.workspace}>
    <Card title="Question analytics" subtitle="Aggregated intent and outcome metrics from fictional Ask Flowgrithm interactions."
      action={<Button variant="secondary" onClick={() => changeFilters(defaultFilters)}>Reset filters</Button>}>
      <div className={styles.fields}>
        <Field label="Period"><select value={filters.days} onChange={event => changeFilters({ days: event.currentTarget.value })}>
          <option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option>
        </select></Field>
        <Field label="Company"><select value={filters.company} onChange={event => changeFilters({ company: event.currentTarget.value, project: "" })}>
          <option value="">All companies</option>
          {Object.entries(oversightCompanies).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></Field>
        <Field label="Project"><select value={filters.project} onChange={event => changeFilters({ project: event.currentTarget.value })}>
          <option value="">All projects</option>
          {eligibleProjects.map(([id, project]) => <option key={id} value={id}>{project.name}</option>)}
        </select></Field>
        <Field label="Department"><select value={filters.department} onChange={event => changeFilters({ department: event.currentTarget.value })}>
          <option value="">All departments</option>
          {departments.map(department => <option key={department}>{department}</option>)}
        </select></Field>
      </div>
    </Card>
    <Card title="Question outcomes">
      <ReviewMatrix label="Question outcomes" columns={["Metric", "Value", "Basis"]} rows={[
        ["Questions", formatCount(current.length), "Period ending 14 Dec 2026"],
        ["Completed tasks", formatCount(completed), "Selected period"],
        ["Successful completion", formatRate(completed, current.length), "All questions in the selected period"],
        ["Suggestion completion", formatRate(suggestedCompletion, suggestionUses.length), formatCount(suggestionUses.length) + " uses"],
      ]} />
    </Card>
    <div className={styles.twoColumn}>
      <Card title="Frequently requested functions"><RankedCounts name="Frequently requested functions" column="Function" rows={functions.slice(0, 6)} /></Card>
      <Card title="Question categories"><RankedCounts name="Question categories" column="Category" rows={countQuestions(current, "category").slice(0, 6)} /></Card>
    </div>
    <Card title="Usage by scope">
      <div className="stack">
        <div role="group" aria-label="Break down question volume" className={styles.actions}>
          <Button variant="secondary" aria-pressed={dimension === "department"} onClick={() => setDimension("department")}>Department</Button>
          <Button variant="secondary" aria-pressed={dimension === "companyId"} onClick={() => setDimension("companyId")}>Company</Button>
          <Button variant="secondary" aria-pressed={dimension === "projectId"} onClick={() => setDimension("projectId")}>Project</Button>
        </div>
        <OversightTable name="Question usage by scope" columns={[
          { label: "Scope", style: "wide" }, { label: "Questions" }, { label: "Completed" }, { label: "Completion rate" },
        ]} rows={usage.map(row => ({ key: row.label, cells: [
          row.label, formatCount(row.count), formatCount(row.completed), formatRate(row.completed, row.count),
        ] }))} />
      </div>
    </Card>
    <div className={styles.twoColumn}>
      <Card title="Emerging needs" subtitle={`Compared with the preceding ${days} days.`}>
        <OversightTable name="Emerging needs" columns={[
          { label: "Function", style: "wide" }, { label: "Current" }, { label: "Prior" }, { label: "Change" },
        ]} rows={emerging.map(row => ({ key: row.label, cells: [row.label, formatCount(row.count), formatCount(row.prior), "+" + row.change] }))} />
      </Card>
      <Card title="Common clarification needs"><RankedCounts name="Common clarification needs" column="Missing information" rows={countQuestions(current, "missing")} /></Card>
      <Card title="Frequently unsuccessful requests"><RankedCounts name="Frequently unsuccessful requests" column="Function" rows={unsuccessful.slice(0, 6)} /></Card>
      <Card title="Unsupported feature requests"><RankedCounts name="Unsupported feature requests" column="Function" rows={unsupported} /></Card>
    </div>
    <Card title="Suggested question effectiveness">
      <OversightTable name="Suggested question effectiveness" columns={[
        { label: "Entry method", style: "wide" }, { label: "Questions" }, { label: "Completed" }, { label: "Completion rate" },
      ]} rows={[
        { key: "suggestion", cells: ["Suggested question", formatCount(suggestionUses.length), formatCount(suggestedCompletion),
          formatRate(suggestedCompletion, suggestionUses.length)] },
        { key: "direct", cells: ["Direct question", formatCount(direct.length), formatCount(completed - suggestedCompletion),
          formatRate(completed - suggestedCompletion, direct.length)] },
      ]} />
    </Card>
    <Card title="Interaction metadata" subtitle="Structured events with pseudonymous employees.">
      <div className="stack">
        <OversightTable name="Question interaction metadata" columns={[
          { label: "Event", style: "nowrap" }, { label: "Intent", style: "wide" }, { label: "Project", style: "wide" },
          { label: "Outcome", style: "nowrap" }, { label: "Recorded", style: "nowrap" }, { label: "Inspect" },
        ]} rows={current.slice(0, limit).map(row => ({ key: row.id, cells: [
          row.id, row.intent, oversightProjects[row.projectId].name, row.outcome, oversightTimestamp.format(new Date(row.at)),
          <Button key="details" variant="secondary" onClick={() => setFocused(row)} aria-label={"Inspect " + row.id}>Details</Button>,
        ] }))} />
        {current.length > limit && <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setLimit(previous => previous + 8)}>Show more interactions</Button>
          <span className={styles.caption}>{limit} of {formatCount(current.length)}</span>
        </div>}
        {focused && <div className={"stack " + styles.phase} aria-label="Selected question event">
          <div className={styles.actions}><Button variant="ghost" onClick={() => setFocused(undefined)}>Close details</Button></div>
          <ReviewFactTable label="Selected question event" rows={[
            { label: "Event", value: focused.id },
            { label: "Company", value: oversightCompanies[focused.companyId] },
            { label: "Project", value: oversightProjects[focused.projectId].name },
            { label: "Pseudonymous employee", value: focused.employee },
            { label: "Department / role", value: focused.department + " · " + focused.role },
            { label: "Category / function", value: focused.category + " · " + focused.functionName },
            { label: "Clarifications", value: focused.clarificationCount },
            { label: "Missing information", value: focused.missing ?? "—" },
            { label: "Suggestion selected", value: focused.suggestion ?? "—" },
            { label: "Model", value: focused.model },
            { label: "Tokens", value: formatCount(focused.tokens) },
            { label: "Simulated API cost", value: oversightUSD.format(focused.costUsdMicros / 1_000_000) },
            { label: "Latency", value: formatCount(focused.latencyMs) + " ms" },
            { label: "Feedback", value: focused.feedback ?? "—" },
          ]} />
        </div>}
      </div>
    </Card>
  </div>;
}
