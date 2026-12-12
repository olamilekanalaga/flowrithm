"use client";

import { useState } from "react";
import { Badge, Card, EmptyState, Field, Notice } from "@/components/ui";
import { saveVisitor } from "./actions";
import { VisitorSubmit } from "./submit";

export type Visit = {
  id: string; full_name: string; organisation: string; purpose: string; person_visiting: string;
  vehicle_registration: string; arrived_at: string; departed_at: string | null;
};

const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function VisitTable({ visits, projectId, open, writable, filtered }: {
  visits: Visit[]; projectId: string; open: boolean; writable: boolean; filtered: boolean;
}) {
  const label = open ? "Visitors on site roll call" : "Recent departures";
  if (!visits.length) return <EmptyState title={filtered ? "No matching visits" : open ? "No visitors on site" : "No departures recorded"} />;
  const showLastColumn = !open || writable;
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label}>
      <thead><tr>
        <th scope="col">Visitor</th><th scope="col">Organisation</th><th scope="col">Purpose</th><th scope="col">Person visiting</th>
        <th scope="col">Vehicle registration</th><th scope="col">Arrival</th>
        {showLastColumn && <th scope="col">{open ? "Action" : "Departure"}</th>}
      </tr></thead>
      <tbody>{visits.map(visit => <tr key={visit.id}>
        <th scope="row">{visit.full_name}</th>
        <td>{visit.organisation || "—"}</td>
        <td>{visit.purpose}</td>
        <td>{visit.person_visiting || "—"}</td>
        <td>{visit.vehicle_registration || "—"}</td>
        <td><time dateTime={visit.arrived_at}>{time.format(new Date(visit.arrived_at))} UTC</time></td>
        {showLastColumn && <td>{visit.departed_at
          ? <time dateTime={visit.departed_at}>{time.format(new Date(visit.departed_at))} UTC</time>
          : <form action={saveVisitor.bind(null, projectId, "departure")}>
            <input type="hidden" name="visit_id" value={visit.id} />
            <VisitorSubmit label="Record departure" secondary />
          </form>}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function VisitorRecords({ current, completed, projectId, writable }: {
  current: Visit[] | null; completed: Visit[] | null; projectId: string; writable: boolean;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase("en-GB");
  const filtered = term.length > 0;
  function matches(visit: Visit) {
    return [visit.full_name, visit.organisation, visit.purpose, visit.person_visiting, visit.vehicle_registration]
      .some(value => value.toLocaleLowerCase("en-GB").includes(term));
  }

  return <>
    <Field label="Search current and recent visits">
      <input type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
    </Field>
    <Card title="Visitors on site" action={current && <Badge>{current.length} on site</Badge>}>
      {current === null ? <Notice title="Current visits are unavailable" tone="negative" />
        : <VisitTable visits={current.filter(matches)} projectId={projectId} open writable={writable} filtered={filtered} />}
    </Card>
    <Card title="Recent departures">
      {completed === null ? <Notice title="Visitor history is unavailable" tone="negative" />
        : <VisitTable visits={completed.filter(matches)} projectId={projectId} open={false} writable={false} filtered={filtered} />}
    </Card>
  </>;
}
