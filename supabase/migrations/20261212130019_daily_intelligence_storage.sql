-- Store versions of authorised deterministic reports per viewer and scope. A
-- current permission-checked calculation is always the evidence for a cache hit.
create table private.daily_intelligence_versions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('personal','project','company','platform')),
  company_id uuid references public.companies(id) on delete cascade,
  project_id uuid,
  report_date date not null,
  version integer not null check (version > 0),
  definition_version integer not null check (definition_version > 0),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  report jsonb not null check (jsonb_typeof(report) = 'object'),
  calculated_at timestamptz not null default clock_timestamp(),
  calculation_ms integer not null check (calculation_ms >= 0),
  foreign key (project_id,company_id) references public.projects(id,company_id) on delete cascade,
  check (
    (scope in ('personal','project') and company_id is not null and project_id is not null)
    or (scope = 'company' and company_id is not null and project_id is null)
    or (scope = 'platform' and company_id is null and project_id is null)
  ),
  unique nulls not distinct (actor_id,scope,company_id,project_id,report_date,version)
);

-- The prototype uses an on-demand deterministic draft. No provider is invoked.
-- Future interpretations require a separate activation and use the same report-version binding.
create table private.daily_intelligence_interpretations (
  version_id uuid primary key references private.daily_intelligence_versions(id) on delete cascade,
  status text not null check (status = 'draft'),
  summary text not null check (char_length(btrim(summary)) between 1 and 1500),
  provider_cost_micros bigint not null default 0 check (provider_cost_micros = 0),
  created_at timestamptz not null default clock_timestamp()
);

create table private.daily_intelligence_schedules (
  actor_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('personal','project','company','platform')),
  company_id uuid references public.companies(id) on delete cascade,
  project_id uuid,
  cadence text not null check (cadence in ('off','daily','end_of_shift','weekly','monthly')),
  local_time time,
  timezone text not null,
  weekday integer,
  month_day integer,
  rule_alerts boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  foreign key (project_id,company_id) references public.projects(id,company_id) on delete cascade,
  check (
    (scope in ('personal','project') and company_id is not null and project_id is not null)
    or (scope = 'company' and company_id is not null and project_id is null)
    or (scope = 'platform' and company_id is null and project_id is null)
  ),
  check ((cadence = 'off' and local_time is null) or (cadence <> 'off' and local_time < time '24:00' and local_time is not null)),
  check ((cadence = 'weekly') = (weekday is not null)),
  check ((cadence = 'monthly') = (month_day is not null)),
  check (weekday between 1 and 7),
  check (month_day between 1 and 31),
  check (cadence <> 'end_of_shift' or scope = 'personal'),
  unique nulls not distinct (actor_id,scope,company_id,project_id)
);

-- An alert row stores source identity and acknowledgment only. Its title,
-- destination and visibility always come from the current authorised report.
create table private.daily_intelligence_alerts (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null,
  project_id uuid not null,
  rule text not null check (rule in ('missing_routing','overdue_departures','receipt_shortages','invoice_discrepancies')),
  record_kind text not null,
  record_id uuid not null,
  first_seen_at timestamptz not null default clock_timestamp(),
  acknowledged_at timestamptz,
  foreign key (project_id,company_id) references public.projects(id,company_id) on delete cascade,
  unique (actor_id,project_id,rule,record_kind,record_id)
);
create index daily_intelligence_alerts_actor_idx on private.daily_intelligence_alerts(actor_id,project_id,first_seen_at desc);

alter table private.daily_intelligence_versions enable row level security;
alter table private.daily_intelligence_interpretations enable row level security;
alter table private.daily_intelligence_schedules enable row level security;
alter table private.daily_intelligence_alerts enable row level security;
revoke all on private.daily_intelligence_versions,private.daily_intelligence_interpretations,
  private.daily_intelligence_schedules,private.daily_intelligence_alerts from public,anon,authenticated,service_role;

create function private.daily_intelligence_today()
returns date language sql stable set search_path = ''
as $$ select (statement_timestamp() at time zone 'Europe/London')::date; $$;

-- Preferences and private writes need only membership checks. They never perform the
-- source report queries with definer privileges.
create function private.daily_intelligence_write_scope(p_scope text,p_company_id uuid,p_project_id uuid)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare
  scope_company uuid;
  scope_role text;
begin
  if p_scope in ('personal','project') and p_project_id is not null then
    select p.company_id into scope_company from public.projects p where p.id=p_project_id;
    if p_company_id is not null and p_company_id is distinct from scope_company then
      raise exception 'Daily Intelligence unavailable.' using errcode='42501';
    end if;
    scope_role := private.daily_project_role(p_project_id)::text;
  elsif p_scope='company' and p_company_id is not null and p_project_id is null
    and private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    scope_company := p_company_id;
    scope_role := 'company_admin';
  elsif p_scope='platform' and p_company_id is null and p_project_id is null and private.is_platform_owner() then
    scope_role := 'platform_owner';
  end if;
  if scope_role is null then raise exception 'Daily Intelligence unavailable.' using errcode='42501'; end if;
  return jsonb_build_object('company_id',scope_company,'project_id',p_project_id,'role',scope_role);
end
$$;

create function private.daily_intelligence_lock(p_scope text,p_company_id uuid,p_project_id uuid,p_report_date date)
returns void language sql volatile set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(jsonb_build_array(
    auth.uid(),p_scope,case when p_scope in ('personal','project') then p_project_id
      when p_scope='company' then p_company_id end,p_report_date
  )::text,516319))
$$;

create function private.persist_daily_intelligence_version(p_report jsonb,p_prepare_draft boolean,p_calculation_ms integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  definition constant integer := 1;
  actor uuid := auth.uid();
  report_scope text := p_report->>'scope';
  company_scope uuid := (p_report->>'company_id')::uuid;
  project_scope uuid := (p_report->>'project_id')::uuid;
  report_day date := (p_report->>'report_date')::date;
  current_scope jsonb;
  stable_report jsonb;
  digest text;
  current_version private.daily_intelligence_versions%rowtype;
  interpretation private.daily_intelligence_interpretations%rowtype;
  eligible boolean;
  findings integer;
begin
  if actor is null or report_day is null or jsonb_typeof(p_report) is distinct from 'object' then
    raise exception 'Daily Intelligence unavailable.' using errcode='42501';
  end if;
  current_scope := private.daily_intelligence_write_scope(report_scope,company_scope,project_scope);
  if p_report->>'role' is distinct from current_scope->>'role' then
    raise exception 'The report did not resolve to this requested role.' using errcode='42501';
  end if;
  stable_report := p_report - 'as_of';
  digest := encode(extensions.digest(convert_to(jsonb_build_object(
    'definition',definition,'viewer',actor,'report',stable_report
  )::text,'UTF8'),'sha256'),'hex');

  -- Compare the authorised current content with the most recent stored version.
  -- The version is usable only when both the fingerprint and exact projection match.
  perform private.daily_intelligence_lock(report_scope,company_scope,project_scope,report_day);
  select * into current_version from private.daily_intelligence_versions v
    where v.actor_id=actor and v.scope=report_scope and v.company_id is not distinct from company_scope
      and v.project_id is not distinct from project_scope and v.report_date=report_day
    order by v.version desc limit 1;
  if not found or current_version.fingerprint<>digest or current_version.report<>stable_report then
    insert into private.daily_intelligence_versions(actor_id,scope,company_id,project_id,report_date,version,
      definition_version,fingerprint,report,calculation_ms)
    values (actor,report_scope,company_scope,project_scope,report_day,coalesce(current_version.version,0)+1,
      definition,digest,stable_report,greatest(0,coalesce(p_calculation_ms,0)))
    returning * into current_version;
  end if;

  -- Company-wide AI access is the separately funded company entitlement.
  eligible := report_scope<>'platform' and coalesce(private.ai_has_scope_access(company_scope,project_scope),false);
  if eligible and p_prepare_draft is true then
    select count(*) into findings from jsonb_array_elements(stable_report->'sections') section
      cross join lateral jsonb_array_elements(section->'findings') finding;
    insert into private.daily_intelligence_interpretations(version_id,status,summary)
    values (current_version.id,'draft',case
      when findings=0 then 'No findings are listed in this report version.'
      when findings=1 then 'Review the finding and its linked records.'
      else format('Review the %s findings and their linked records.',findings)
    end)
    on conflict do nothing;
  end if;
  if eligible then
    select * into interpretation from private.daily_intelligence_interpretations i where i.version_id=current_version.id;
  end if;
  return jsonb_build_object(
    'version_id',current_version.id,'version',current_version.version,'calculated_at',current_version.calculated_at,
    'ai_available',eligible,
    'interpretation',case when interpretation.version_id is not null then jsonb_build_object(
      'status',interpretation.status,'summary',interpretation.summary,
      'created_at',interpretation.created_at,'cost_micros',interpretation.provider_cost_micros
    ) end
  );
end
$$;

create function private.next_daily_intelligence_due(
  p_cadence text,p_local_time time,p_timezone text,p_weekday integer,p_month_day integer,p_now timestamptz
)
returns timestamptz language plpgsql stable set search_path = ''
as $$
declare
  local_day date;
  due_day date;
  month_start date;
  next_launch timestamptz;
begin
  if p_cadence='off' or p_local_time is null then return null; end if;
  local_day := (p_now at time zone p_timezone)::date;
  if p_cadence in ('daily','end_of_shift') then
    next_launch := (local_day+p_local_time) at time zone p_timezone;
    return case when next_launch>p_now then next_launch else (local_day+1+p_local_time) at time zone p_timezone end;
  end if;
  if p_cadence='weekly' then
    due_day := local_day+((p_weekday-extract(isodow from local_day)::integer+7)%7);
    next_launch := (due_day+p_local_time) at time zone p_timezone;
    return case when next_launch>p_now then next_launch else (due_day+7+p_local_time) at time zone p_timezone end;
  end if;
  if p_cadence='monthly' then
    month_start := date_trunc('month',local_day::timestamp)::date;
    due_day := least(month_start+p_month_day-1,(month_start+interval '1 month')::date-1);
    next_launch := (due_day+p_local_time) at time zone p_timezone;
    if next_launch>p_now then return next_launch; end if;
    month_start := (month_start+interval '1 month')::date;
    due_day := least(month_start+p_month_day-1,(month_start+interval '1 month')::date-1);
    return (due_day+p_local_time) at time zone p_timezone;
  end if;
  return null;
end
$$;

create function private.daily_intelligence_schedule(
  p_scope text,p_company_id uuid,p_project_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  scope_report jsonb;
  preference private.daily_intelligence_schedules%rowtype;
begin
  scope_report := private.daily_intelligence_write_scope(p_scope,p_company_id,p_project_id);
  select * into preference from private.daily_intelligence_schedules s where s.actor_id=auth.uid()
    and s.scope=p_scope and s.company_id is not distinct from (scope_report->>'company_id')::uuid
    and s.project_id is not distinct from (scope_report->>'project_id')::uuid;
  return jsonb_build_object('configured',found,'cadence',coalesce(preference.cadence,'off'),
    'local_time',preference.local_time,'timezone',coalesce(preference.timezone,'Europe/London'),
    'weekday',preference.weekday,'month_day',preference.month_day,'rule_alerts',coalesce(preference.rule_alerts,true),
    'next_due_at',private.next_daily_intelligence_due(preference.cadence,preference.local_time,preference.timezone,
      preference.weekday,preference.month_day,statement_timestamp()));
end
$$;

create function private.save_daily_intelligence_schedule(
  p_scope text,p_company_id uuid,p_project_id uuid,p_cadence text,p_local_time time,p_timezone text,
  p_weekday integer,p_month_day integer,p_rule_alerts boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  scope_report jsonb;
  preference private.daily_intelligence_schedules%rowtype;
begin
  if p_cadence is null or p_cadence not in ('off','daily','end_of_shift','weekly','monthly')
    or (p_cadence='end_of_shift' and p_scope<>'personal')
    or (p_cadence<>'off' and (p_local_time is null or p_local_time>=time '24:00'))
    or (p_cadence='weekly' and (p_weekday is null or p_weekday not between 1 and 7))
    or (p_cadence='monthly' and (p_month_day is null or p_month_day not between 1 and 31))
    or p_rule_alerts is null
    or not exists(select 1 from pg_catalog.pg_timezone_names tz where tz.name=p_timezone) then
    raise exception 'Select a valid cadence, local time and time zone.' using errcode='22023';
  end if;

  scope_report := private.daily_intelligence_write_scope(p_scope,p_company_id,p_project_id);
  insert into private.daily_intelligence_schedules(actor_id,scope,company_id,project_id,cadence,local_time,timezone,weekday,month_day,rule_alerts)
  values (auth.uid(),p_scope,(scope_report->>'company_id')::uuid,(scope_report->>'project_id')::uuid,
    p_cadence,case when p_cadence<>'off' then p_local_time end,p_timezone,
    case when p_cadence='weekly' then p_weekday end,case when p_cadence='monthly' then p_month_day end,p_rule_alerts)
  on conflict (actor_id,scope,company_id,project_id) do update
    set cadence=excluded.cadence,local_time=excluded.local_time,timezone=excluded.timezone,
      weekday=excluded.weekday,month_day=excluded.month_day,rule_alerts=excluded.rule_alerts,updated_at=clock_timestamp()
  returning * into preference;
  return jsonb_build_object('configured',true,'cadence',preference.cadence,'local_time',preference.local_time,
    'timezone',preference.timezone,'weekday',preference.weekday,'month_day',preference.month_day,
    'rule_alerts',preference.rule_alerts,'next_due_at',private.next_daily_intelligence_due(preference.cadence,
      preference.local_time,preference.timezone,preference.weekday,preference.month_day,statement_timestamp()));
end
$$;

create function private.daily_intelligence_alert_candidates(p_report jsonb,p_project_id uuid)
returns table(rule text,title text,level text,record_kind text,record_id uuid,label text,href text)
language sql immutable set search_path = ''
as $$
  select distinct on (finding->>'key',ref->>'kind',(ref->>'id')::uuid)
    finding->>'key',finding->>'title',finding->>'level',ref->>'kind',(ref->>'id')::uuid,ref->>'label',ref->>'href'
  from jsonb_array_elements(p_report->'sections') section
  cross join lateral jsonb_array_elements(section->'findings') finding
  cross join lateral jsonb_array_elements(finding->'references') ref
  where (finding->>'key',ref->>'kind') in (
    ('missing_routing','load'),('overdue_departures','visit'),('receipt_shortages','receipt'),('invoice_discrepancies','invoice')
  ) and (finding->>'count')::numeric > 0
    and ref->>'id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and starts_with(ref->>'href','/app/projects/'||p_project_id::text||'/')
  order by finding->>'key',ref->>'kind',(ref->>'id')::uuid,ref->>'href'
$$;

create function private.sync_projected_daily_intelligence_alerts(p_report jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_scope jsonb;
  company_scope uuid := (p_report->>'company_id')::uuid;
  project_scope uuid := (p_report->>'project_id')::uuid;
  alerts jsonb;
begin
  if actor is null then raise exception 'Daily Intelligence unavailable.' using errcode='42501'; end if;
  current_scope := private.daily_intelligence_write_scope('project',company_scope,project_scope);
  if p_report->>'scope' is distinct from 'project' or p_report->>'role' is distinct from current_scope->>'role'
    or (p_report->>'report_date')::date is distinct from private.daily_intelligence_today() then
    raise exception 'Daily Intelligence unavailable.' using errcode='42501';
  end if;
  if exists(select 1 from private.daily_intelligence_schedules s where s.actor_id=actor and s.scope='project'
      and s.company_id=company_scope and s.project_id=project_scope and not s.rule_alerts) then
    return '[]'::jsonb;
  end if;
  if private.can_write_project(project_scope) then
    insert into private.daily_intelligence_alerts(actor_id,company_id,project_id,rule,record_kind,record_id)
    select actor,company_scope,project_scope,c.rule,c.record_kind,c.record_id
    from private.daily_intelligence_alert_candidates(p_report,project_scope) c
    on conflict (actor_id,project_id,rule,record_kind,record_id) do nothing;
  end if;
  select coalesce(jsonb_agg(to_jsonb(row) order by row.first_seen_at desc,row.id desc),'[]'::jsonb) into alerts
  from (
    select a.id,a.rule,c.title,c.level,a.record_id,a.record_kind,c.label,c.href,a.first_seen_at,a.acknowledged_at
    from private.daily_intelligence_alerts a
    join private.daily_intelligence_alert_candidates(p_report,project_scope) c
      on c.rule=a.rule and c.record_kind=a.record_kind and c.record_id=a.record_id
    where a.actor_id=actor and a.company_id=company_scope and a.project_id=project_scope
    order by a.first_seen_at desc,a.id desc limit 100
  ) row;
  return alerts;
end
$$;

create function private.daily_intelligence_alert_scope(p_alert_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  alert private.daily_intelligence_alerts%rowtype;
begin
  select * into alert from private.daily_intelligence_alerts a where a.id=p_alert_id and a.actor_id=auth.uid();
  if not found then return null; end if;
  return private.daily_intelligence_write_scope('project',alert.company_id,alert.project_id);
end
$$;

create function private.acknowledge_projected_daily_intelligence_alert(p_alert_id uuid,p_report jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  alert private.daily_intelligence_alerts%rowtype;
  current_scope jsonb;
begin
  select * into alert from private.daily_intelligence_alerts a where a.id=p_alert_id and a.actor_id=auth.uid() for update;
  if not found then return false; end if;
  current_scope := private.daily_intelligence_write_scope('project',alert.company_id,alert.project_id);
  if p_report->>'scope' is distinct from 'project' or p_report->>'role' is distinct from current_scope->>'role'
    or (p_report->>'report_date')::date is distinct from private.daily_intelligence_today()
    or (p_report->>'company_id')::uuid is distinct from alert.company_id
    or (p_report->>'project_id')::uuid is distinct from alert.project_id
    or not exists(select 1 from private.daily_intelligence_alert_candidates(p_report,alert.project_id) c
      where c.rule=alert.rule and c.record_kind=alert.record_kind and c.record_id=alert.record_id) then
    return false;
  end if;
  update private.daily_intelligence_alerts a set acknowledged_at=coalesce(a.acknowledged_at,clock_timestamp()) where a.id=p_alert_id;
  return true;
end
$$;

revoke all on function private.daily_intelligence_write_scope(text,uuid,uuid),
  private.next_daily_intelligence_due(text,time,text,integer,integer,timestamptz),
  private.daily_intelligence_alert_candidates(jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function private.daily_intelligence_today(),private.daily_intelligence_lock(text,uuid,uuid,date)
  from public,anon,authenticated,service_role;
grant execute on function private.daily_intelligence_today(),private.daily_intelligence_lock(text,uuid,uuid,date)
  to authenticated;

-- Compute the report as the authenticated SQL role so every source's RLS remains active.
-- The definer helper persists only the prepared projection in this user's scope.
create function public.daily_intelligence_version(
  p_scope text,p_report_date date,p_company_id uuid default null,p_project_id uuid default null,p_prepare_draft boolean default false
)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  started_at timestamptz;
  current_report jsonb;
  duration_ms integer;
begin
  perform private.daily_intelligence_lock(p_scope,p_company_id,p_project_id,p_report_date);
  started_at := clock_timestamp();
  current_report := private.get_daily_intelligence(p_scope,p_report_date,p_company_id,p_project_id);
  duration_ms := greatest(0,least(2147483647,round(extract(epoch from clock_timestamp()-started_at)*1000)))::integer;
  return private.persist_daily_intelligence_version(current_report,p_prepare_draft,duration_ms)
    || jsonb_build_object('report',current_report);
end
$$;
revoke all on function private.persist_daily_intelligence_version(jsonb,boolean,integer),
  public.daily_intelligence_version(text,date,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.persist_daily_intelligence_version(jsonb,boolean,integer),
  public.daily_intelligence_version(text,date,uuid,uuid,boolean) to authenticated;

create function public.daily_intelligence_schedule(p_scope text,p_company_id uuid default null,p_project_id uuid default null)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.daily_intelligence_schedule(p_scope,p_company_id,p_project_id); $$;
revoke all on function private.daily_intelligence_schedule(text,uuid,uuid),
  public.daily_intelligence_schedule(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.daily_intelligence_schedule(text,uuid,uuid),
  public.daily_intelligence_schedule(text,uuid,uuid) to authenticated;

create function public.save_daily_intelligence_schedule(
  p_scope text,p_company_id uuid,p_project_id uuid,p_cadence text,p_local_time time,p_timezone text,
  p_weekday integer,p_month_day integer,p_rule_alerts boolean
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_daily_intelligence_schedule(p_scope,p_company_id,p_project_id,p_cadence,p_local_time,p_timezone,
  p_weekday,p_month_day,p_rule_alerts); $$;
revoke all on function private.save_daily_intelligence_schedule(text,uuid,uuid,text,time,text,integer,integer,boolean),
  public.save_daily_intelligence_schedule(text,uuid,uuid,text,time,text,integer,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function private.save_daily_intelligence_schedule(text,uuid,uuid,text,time,text,integer,integer,boolean),
  public.save_daily_intelligence_schedule(text,uuid,uuid,text,time,text,integer,integer,boolean) to authenticated;

create function public.sync_my_daily_intelligence_alerts(p_company_id uuid,p_project_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$
  select private.sync_projected_daily_intelligence_alerts(
    private.get_daily_intelligence('project',private.daily_intelligence_today(),p_company_id,p_project_id)
  );
$$;
revoke all on function private.sync_projected_daily_intelligence_alerts(jsonb),
  public.sync_my_daily_intelligence_alerts(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.sync_projected_daily_intelligence_alerts(jsonb),
  public.sync_my_daily_intelligence_alerts(uuid,uuid) to authenticated;

create function public.acknowledge_daily_intelligence_alert(p_alert_id uuid)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  alert_scope jsonb := private.daily_intelligence_alert_scope(p_alert_id);
begin
  if alert_scope is null then return false; end if;
  return private.acknowledge_projected_daily_intelligence_alert(p_alert_id,
    private.get_daily_intelligence('project',private.daily_intelligence_today(),
      (alert_scope->>'company_id')::uuid,(alert_scope->>'project_id')::uuid));
end
$$;
revoke all on function private.daily_intelligence_alert_scope(uuid),private.acknowledge_projected_daily_intelligence_alert(uuid,jsonb),
  public.acknowledge_daily_intelligence_alert(uuid) from public,anon,authenticated,service_role;
grant execute on function private.daily_intelligence_alert_scope(uuid),private.acknowledge_projected_daily_intelligence_alert(uuid,jsonb),
  public.acknowledge_daily_intelligence_alert(uuid) to authenticated;
