-- Personal visits have their own register and never enter operational vehicle metrics or feeds.
create table public.project_visitor_visits (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  organisation text not null default '' check (char_length(organisation) <= 120),
  purpose text not null check (char_length(btrim(purpose)) between 1 and 200),
  person_visiting text not null default '' check (char_length(person_visiting) <= 120),
  vehicle_registration text not null default ''
    check (vehicle_registration = '' or vehicle_registration ~ '^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$'),
  arrived_at timestamptz not null default clock_timestamp(),
  arrived_by uuid references auth.users(id) on delete set null,
  departed_at timestamptz check (departed_at >= arrived_at),
  departed_by uuid references auth.users(id) on delete set null
);
create index project_visitor_visits_open on public.project_visitor_visits(project_id, arrived_at desc)
  where departed_at is null;
create index project_visitor_visits_history on public.project_visitor_visits(project_id, departed_at desc)
  where departed_at is not null;

alter table public.project_visitor_visits enable row level security;
revoke all on public.project_visitor_visits from public, anon, authenticated;
grant select on public.project_visitor_visits to authenticated;
create policy project_visitor_visit_read on public.project_visitor_visits
  for select to authenticated using (private.project_signal_allowed(project_id, 'visitors'));

create function private.record_project_visitor(
  target_project_id uuid, target_visit_id uuid, operation text, visitor_name text, visitor_organisation text, visit_purpose text,
  visitor_person text, visitor_registration text
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  target_company_id uuid;
  period_end timestamptz;
  recorded_id uuid;
  registration text := upper(regexp_replace(btrim(coalesce(visitor_registration, '')), '[[:space:]]+', ' ', 'g'));
begin
  if actor is null or not coalesce(
    private.can_write_project(target_project_id, array['traffic_marshal']::public.siteflow_role[]), false
  ) then
    raise exception 'This project role or subscription does not permit visitor records.' using errcode = '42501';
  end if;
  select project.company_id, subscription.current_period_end into target_company_id, period_end
  from public.projects project
  join public.subscriptions subscription on subscription.project_id = project.id and subscription.company_id = project.company_id
  where project.id = target_project_id and project.status = 'active'
    and subscription.status in ('active', 'trialing', 'cancelling')
    and subscription.current_period_start <= clock_timestamp() and subscription.current_period_end > clock_timestamp()
  for share of project, subscription;
  if not found or not private.has_project_role(target_project_id, array['traffic_marshal']::public.siteflow_role[]) then
    raise exception 'This project role or subscription does not permit visitor records.' using errcode = '42501';
  end if;

  if target_visit_id is null or operation not in ('arrival','departure') or operation is null then
    raise exception 'Select a valid visitor operation.' using errcode = '22023';
  end if;
  if operation = 'arrival' then
    insert into public.project_visitor_visits
      (id, project_id, full_name, organisation, purpose, person_visiting, vehicle_registration, arrived_by)
    values (target_visit_id, target_project_id, btrim(visitor_name), coalesce(btrim(visitor_organisation), ''),
      btrim(visit_purpose), coalesce(btrim(visitor_person), ''), registration, actor)
    on conflict (id) do nothing
    returning id into recorded_id;
    if not found then
      -- An exact retry reuses the initial write and avoids a second audit event.
      if exists (
        select 1 from public.project_visitor_visits visit
        where visit.id = target_visit_id and visit.project_id = target_project_id and visit.arrived_by = actor
          and visit.full_name = btrim(visitor_name) and visit.organisation = coalesce(btrim(visitor_organisation), '')
          and visit.purpose = btrim(visit_purpose)
          and visit.person_visiting = coalesce(btrim(visitor_person), '') and visit.vehicle_registration = registration
      ) then return target_visit_id; end if;
      raise exception 'This visit could not be recorded.' using errcode = '22023';
    end if;
  else
    update public.project_visitor_visits
    set departed_at = clock_timestamp(), departed_by = actor
    where id = target_visit_id and project_id = target_project_id and departed_at is null
    returning id into recorded_id;
    if not found then
      if exists (
        select 1 from public.project_visitor_visits visit
        where visit.id = target_visit_id and visit.project_id = target_project_id and visit.departed_by = actor
      ) then return target_visit_id; end if;
      raise exception 'Select a visitor who is currently on site.' using errcode = '22023';
    end if;
  end if;

  if clock_timestamp() >= period_end then
    raise exception 'The project subscription period has ended.' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
    values (actor, target_company_id, target_project_id, 'visitor_' || operation, 'visitor_visit', recorded_id, '{}'::jsonb);
  perform private.bump_project_revision(target_project_id, 'visitors');
  return recorded_id;
end;
$$;
revoke all on function private.record_project_visitor(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.record_project_visitor(uuid, uuid, text, text, text, text, text, text) to authenticated;

create function public.record_project_visitor(
  target_project_id uuid, target_visit_id uuid, operation text,
  visitor_name text default null, visitor_organisation text default null, visit_purpose text default null,
  visitor_person text default null, visitor_registration text default null
)
returns uuid
language sql security invoker
set search_path = ''
as $$
  select private.record_project_visitor(target_project_id, target_visit_id, operation,
    visitor_name, visitor_organisation, visit_purpose, visitor_person, visitor_registration);
$$;
revoke all on function public.record_project_visitor(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_project_visitor(uuid, uuid, text, text, text, text, text, text) to authenticated;
