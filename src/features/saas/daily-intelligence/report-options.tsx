import { Badge, Card, Field, Notice } from "@/components/ui";
import { prepareDailyInterpretation, saveDailySchedule } from "./actions";
import type { DailyReportQuery, DailyReportVersion, DailySchedule } from "./report";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const nextDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short",
});

type Options = {
  query: DailyReportQuery;
  version: DailyReportVersion | null;
  schedule: DailySchedule | null;
  result?: string | string[];
};

export function DailyReportOptions({ query, version, schedule, result }: Options) {
  if (!version && !schedule) return null;
  return <div id="report-options" className="stack">
    {result === "saved" && <div role="status"><Notice title="Report preferences saved" tone="positive" /></div>}
    {result === "prepared" && <div role="status"><Notice title="Interpretation draft ready" tone="positive" /></div>}
    {result === "invalid" && <Notice title="Check your schedule preferences" tone="warning" />}
    {result === "unavailable" && <Notice title="That change is unavailable" tone="warning">Check feature access and try again.</Notice>}
    {version && <Card title="Interpretation" action={<Badge>Report version {version.version}</Badge>}>
      {version.interpretation ? <div className="stack">
        <Badge>Deterministic draft · No model call</Badge>
        <p>{version.interpretation.summary}</p>
      </div> : version.ai_available ? <form action={prepareDailyInterpretation.bind(null, query)}>
        <button className="button button-secondary" type="submit">Prepare interpretation draft</button>
      </form> : <p className="subtle">Available with the optional Ask Flowgrithm upgrade.</p>}
    </Card>}
    {schedule && <Card title="Report timing">
      <form action={saveDailySchedule.bind(null, query)} className="stack">
        <div className="form-grid">
          <Field label="Report cadence"><select name="cadence" defaultValue={schedule.cadence ?? "off"}>
            <option value="off">Off</option><option value="daily">Daily</option>
            {query.scope === "personal" && <option value="end_of_shift">End of shift</option>}
            <option value="weekly">Weekly</option><option value="monthly">Monthly</option>
          </select></Field>
          <Field label="Local time"><input name="time" type="time" required defaultValue={(schedule.local_time ?? "17:00").slice(0, 5)} /></Field>
          <Field label="Time zone"><select name="timezone" defaultValue={schedule.timezone ?? "Europe/London"}>
            <option value="Europe/London">Europe/London</option><option value="UTC">UTC</option>
          </select></Field>
          <Field label="Day if weekly"><select name="weekday" defaultValue={String(schedule.weekday ?? 1)}>
            {weekdays.map((day, index) => <option key={day} value={String(index + 1)}>{day}</option>)}
          </select></Field>
          <Field label="Day if monthly"><input name="monthDay" type="number" min="1" max="31" required defaultValue={schedule.month_day ?? 1} /></Field>
        </div>
        {query.scope === "project" && <label className="flex items-start gap-2">
          <input type="checkbox" name="alerts" defaultChecked={schedule.rule_alerts} />
          <span>In-app event alerts</span>
        </label>}
        {schedule.next_due_at && <p className="subtle">Next scheduled time {nextDate.format(new Date(schedule.next_due_at))} (UK time)</p>}
        <div className="actions"><button type="submit" className="button button-secondary">Save report timing</button></div>
      </form>
    </Card>}
  </div>;
}
