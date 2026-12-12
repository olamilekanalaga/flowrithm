"use client";

import { useState } from "react";
import { Badge, Card, DataTable, Field, Notice, type Column } from "@/components/ui";
import { saveVisitor } from "./actions";
import { VisitorSubmit } from "./submit";

export type Visit = {
  id: string; full_name: string; organisation: string; purpose: string; person_visiting: string;
  vehicle_registration: string; arrived_at: string; departed_at: string | null;
};

type VisitorStatus = "all" | "on-site" | "departed";
const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const timestamp = (value: string) => <time dateTime={value}>{time.format(new Date(value))} UTC</time>;

export function VisitorRecords({ current, completed, projectId, writable }: {
  current: Visit[] | null; completed: Visit[] | null; projectId: string; writable: boolean;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<VisitorStatus>("all");
  const term = search.trim().toLocaleLowerCase("en-GB");
  const visible = [
    ...(status !== "departed" ? current ?? [] : []),
    ...(status !== "on-site" ? completed ?? [] : []),
  ].filter(visit => [visit.full_name, visit.organisation, visit.purpose, visit.person_visiting, visit.vehicle_registration]
    .some(value => value.toLocaleLowerCase("en-GB").includes(term)));
  const noSource = (status === "on-site" && current === null) || (status === "departed" && completed === null)
    || (current === null && completed === null);

  const columns: Column<Visit>[] = [
    { key: "full_name", label: "Visitor", minWidth: "10rem", wrap: "words" },
    { key: "status", label: "Status", minWidth: "7rem", wrap: "nowrap", sortValue: visit => visit.departed_at ? "Departed" : "On site",
      render: visit => <Badge tone={visit.departed_at ? "neutral" : "positive"}>{visit.departed_at ? "Departed" : "On site"}</Badge> },
    { key: "organisation", label: "Organisation", minWidth: "10rem", wrap: "words", sortValue: visit => visit.organisation,
      render: visit => visit.organisation || "—" },
    { key: "purpose", label: "Purpose", minWidth: "12rem", wrap: "words" },
    { key: "person_visiting", label: "Person visiting", minWidth: "10rem", wrap: "words", sortValue: visit => visit.person_visiting,
      render: visit => visit.person_visiting || "—" },
    { key: "vehicle_registration", label: "Vehicle registration", minWidth: "8rem", wrap: "nowrap", sortValue: visit => visit.vehicle_registration,
      render: visit => visit.vehicle_registration || "—" },
    { key: "arrived_at", label: "Arrival", minWidth: "12rem", wrap: "nowrap", sortValue: visit => visit.arrived_at,
      render: visit => timestamp(visit.arrived_at) },
    { key: "departed_at", label: "Departure", minWidth: "12rem", wrap: "nowrap", sortValue: visit => visit.departed_at ?? "",
      render: visit => visit.departed_at ? timestamp(visit.departed_at) : "—" },
    ...(writable && status !== "departed" ? [{
      key: "action", label: "Action", minWidth: "11rem",
      render: (visit: Visit) => visit.departed_at ? "—" : <form action={saveVisitor.bind(null, projectId, "departure")}>
        <input type="hidden" name="visit_id" value={visit.id} />
        <VisitorSubmit label="Record departure" secondary />
      </form>,
    }] : []),
  ];

  return <Card title="Visitor records" action={current && <Badge>{current.length} on site</Badge>}>
    <div className="form-grid">
      <Field label="Search current and recent visits">
        <input type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
      </Field>
      <Field label="Visitor status">
        <select value={status} onChange={event => setStatus(event.target.value as VisitorStatus)}>
          <option value="all">All visits</option><option value="on-site">On site</option><option value="departed">Departed</option>
        </select>
      </Field>
    </div>
    {current === null && status !== "departed" && <Notice title="Current visits are unavailable" tone="negative" />}
    {completed === null && status !== "on-site" && <Notice title="Visitor history is unavailable" tone="negative" />}
    {!noSource && <DataTable label="Visitor register" search={false} rows={visible} rowKey={visit => visit.id} columns={columns}
      empty={term ? "No matching visits" : status === "on-site" ? "No visitors on site" :
        status === "departed" ? "No departures recorded" : "No visits recorded"} />}
  </Card>;
}
