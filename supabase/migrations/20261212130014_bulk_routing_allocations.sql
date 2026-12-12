-- Confirmed bulk routing is an additional plan layer, separate from per-load routing and physical facts.
create table private.bulk_routing_revisions (
  project_id uuid primary key references public.projects(id),
  version integer not null default 0 check (version >= 0)
);
alter table private.bulk_routing_revisions enable row level security;
revoke all on private.bulk_routing_revisions from public, anon, authenticated, service_role;

create table public.op_bulk_routing_batches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  version integer not null check (version >= 1),
  published_at timestamptz not null default clock_timestamp(),
  published_by uuid references auth.users(id) on delete set null,
  unique (project_id, id),
  unique (project_id, version)
);

create table public.op_bulk_routing_portions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  batch_id uuid not null,
  load_id uuid not null,
  context_key text not null,
  quantity numeric(12,3) not null check (quantity between 0.001 and 9999999.999),
  unit text not null,
  gate text not null check (char_length(btrim(gate)) between 1 and 150),
  location text not null check (char_length(btrim(location)) between 1 and 250),
  instructions text not null check (char_length(btrim(instructions)) between 1 and 2000),
  site_contact text not null default '' check (char_length(site_contact) <= 150),
  mode text not null check (mode in ('flexible', 'sequential')),
  priority integer check (priority > 0),
  replaced_in_batch_id uuid,
  unique (project_id, id),
  foreign key (project_id, batch_id) references public.op_bulk_routing_batches(project_id, id),
  foreign key (project_id, load_id) references public.op_loads(project_id, id),
  foreign key (project_id, replaced_in_batch_id) references public.op_bulk_routing_batches(project_id, id),
  check ((mode = 'sequential') = (priority is not null))
);
create index op_bulk_routing_portions_load on public.op_bulk_routing_portions(project_id, load_id);
create index op_bulk_routing_portions_current_context on public.op_bulk_routing_portions(project_id, context_key, priority)
where replaced_in_batch_id is null;

create or replace function private.has_active_bulk_routing(target_project_id uuid, target_load_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.op_bulk_routing_portions portion where portion.project_id = target_project_id
    and portion.load_id = target_load_id and portion.replaced_in_batch_id is null);
$$;

create table public.op_bulk_routing_uses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  visit_id uuid not null,
  event_id uuid not null,
  portion_id uuid,
  observed_quantity numeric(12,3) check (observed_quantity between 0.001 and 9999999.999),
  observed_unit text check (char_length(btrim(observed_unit)) between 1 and 30),
  actual_location text check (char_length(btrim(actual_location)) between 1 and 250),
  vehicle_count boolean not null,
  consumed_quantity numeric(12,3) not null check (consumed_quantity >= 0),
  result text not null check (result in ('applied','excess','no_confirmed_allocation','allocation_changed',
    'unmeasured','incompatible_unit','unknown_location','location_differs','sequence_pending','vehicle_count_already_recorded','measurement_already_recorded')),
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (project_id, event_id),
  foreign key (project_id, visit_id) references public.op_visits(project_id, id),
  foreign key (project_id, portion_id) references public.op_bulk_routing_portions(project_id, id),
  check ((observed_quantity is null) = (observed_unit is null)),
  check (consumed_quantity = 0 or (portion_id is not null and observed_quantity is not null and consumed_quantity <= observed_quantity))
);
create index op_bulk_routing_uses_portion on public.op_bulk_routing_uses(project_id, portion_id);
create index op_bulk_routing_uses_visit on public.op_bulk_routing_uses(project_id, visit_id);
create unique index op_bulk_routing_one_counted_vehicle on public.op_bulk_routing_uses(project_id, visit_id)
  where vehicle_count and consumed_quantity > 0;
create unique index op_bulk_routing_one_measured_portion on public.op_bulk_routing_uses(project_id, visit_id, portion_id)
  where consumed_quantity > 0;

alter table public.op_bulk_routing_batches enable row level security;
alter table public.op_bulk_routing_portions enable row level security;
alter table public.op_bulk_routing_uses enable row level security;
revoke all on public.op_bulk_routing_batches, public.op_bulk_routing_portions, public.op_bulk_routing_uses
  from public, anon, authenticated, service_role;
grant select on public.op_bulk_routing_batches, public.op_bulk_routing_portions, public.op_bulk_routing_uses to authenticated;
create policy bulk_batch_read on public.op_bulk_routing_batches for select to authenticated
using (private.ops_read_allowed(project_id, 'site-management'));
create policy bulk_portion_read on public.op_bulk_routing_portions for select to authenticated
using (private.ops_read_allowed(project_id, 'site-management'));
create policy bulk_use_read on public.op_bulk_routing_uses for select to authenticated
using (private.ops_read_allowed(project_id, 'site-management'));

create function private.bulk_normalize(value text)
returns text language sql immutable set search_path = ''
as $$ select lower(regexp_replace(btrim(value), '[[:space:]]+', ' ', 'g')); $$;

create function private.bulk_context(load public.op_loads, specification text)
returns text language sql stable set search_path = ''
as $$
  select encode(sha256(convert_to(jsonb_build_array(load.scheduled_date, load.activity_type,
    private.bulk_normalize(load.material), private.bulk_normalize(specification), private.bulk_normalize(load.unit))::text, 'UTF8')), 'hex');
$$;

create function private.bulk_portion_consumed(target_project_id uuid, target_portion_id uuid)
returns numeric language sql stable set search_path = ''
as $$
  select coalesce(sum(consumed_quantity), 0) from public.op_bulk_routing_uses
  where project_id = target_project_id and portion_id = target_portion_id;
$$;

create function private.bulk_available_to_plan(target_project_id uuid, target_load_id uuid, load_quantity numeric)
returns numeric language sql stable set search_path = ''
as $$
  select load_quantity - coalesce(sum(case when p.replaced_in_batch_id is null then p.quantity
    else private.bulk_portion_consumed(p.project_id, p.id) end), 0)
  from public.op_bulk_routing_portions p where p.project_id = target_project_id and p.load_id = target_load_id;
$$;

create or replace function private.bulk_routing_is_complete(p_project_id uuid, p_load_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.ops_read_allowed(p_project_id, 'site-management') and exists (
    select 1 from public.op_loads load
    where load.project_id = p_project_id and load.id = p_load_id
      and private.bulk_available_to_plan(load.project_id, load.id, load.quantity) <= 0
  );
$$;

create function private.bulk_write_window(target_project_id uuid)
returns table (company_id uuid, period_end timestamptz)
language sql volatile set search_path = ''
as $$
  select p.company_id, subscription.current_period_end from public.projects p
  join public.subscriptions subscription on subscription.project_id = p.id and subscription.company_id = p.company_id
  where p.id = target_project_id and p.status = 'active' and subscription.status in ('active', 'trialing', 'cancelling')
    and subscription.current_period_start <= clock_timestamp() and subscription.current_period_end > clock_timestamp()
  for share of p, subscription;
$$;

create function private.lock_bulk_revision(target_project_id uuid)
returns integer language plpgsql set search_path = ''
as $$
declare version_locked integer;
begin
  insert into private.bulk_routing_revisions (project_id) values (target_project_id) on conflict (project_id) do nothing;
  select version into strict version_locked from private.bulk_routing_revisions where project_id = target_project_id for update;
  return version_locked;
end;
$$;

-- Gate visibility includes actively published bulk segments. The original per-load route is unaltered.
create or replace function private.is_gate_schedulable(target_project_id uuid, target_load_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.ops_read_allowed(target_project_id, 'gate') and exists (
    select 1 from public.op_loads load where load.project_id = target_project_id and load.id = target_load_id
      and (load.approved_at is not null or exists (
        select 1 from public.op_bulk_routing_portions p where p.project_id = load.project_id and p.load_id = load.id
          and (p.replaced_in_batch_id is null or private.bulk_portion_consumed(p.project_id, p.id) > 0)
      ))
  );
$$;

-- The gate projects an allowlist and masks legacy draft fields even on a published bulk line.
create view public.op_gate_schedulable_loads with (security_barrier = true) as
  select load.project_id, load.id, load.reference, load.order_reference, load.supplier_name, load.material,
    load.unit, load.quantity, load.scheduled_date, load.scheduled_for, load.driver_name, load.vehicle_registration,
    load.approved_at, load.activity_type,
    case when load.approved_at is not null then load.gate end as gate,
    case when load.approved_at is not null then load.unloading_location end as unloading_location,
    case when load.approved_at is not null then load.marshal_instructions end as marshal_instructions,
    case when load.approved_at is not null then load.site_contact end as site_contact
  from public.op_loads load
  where private.is_gate_schedulable(load.project_id, load.id);
revoke all on public.op_gate_schedulable_loads from public, anon, authenticated, service_role;
grant select on public.op_gate_schedulable_loads to authenticated;

create function private.publish_bulk_routing_batch(
  p_project_id uuid, p_expected_version integer, p_confirmed boolean, p_portions jsonb, p_replace_portions uuid[]
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  write_window record;
  version_locked integer;
  batch uuid;
  entry jsonb;
  load public.op_loads%rowtype;
  specification text;
  key text;
  selected_quantity numeric;
  changed_count integer;
begin
  if actor is null or not private.can_write_project(p_project_id)
     or not private.has_site_management_permission(p_project_id, 'routing.approve') then
    raise exception 'Bulk routing approval is unavailable to the current role.' using errcode = '42501';
  end if;
  if p_confirmed is distinct from true or p_expected_version is null or p_expected_version < 0
     or jsonb_typeof(p_portions) is distinct from 'array' then
    raise exception 'Confirm the reviewed allocation version and its portions.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_portions) = 0 and coalesce(cardinality(p_replace_portions), 0) = 0 then
    raise exception 'Select at least one allocation change.' using errcode = '22023';
  end if;
  select * into write_window from private.bulk_write_window(p_project_id);
  if not found then raise exception 'Project is read-only.' using errcode = '42501'; end if;
  version_locked := private.lock_bulk_revision(p_project_id);
  if version_locked <> p_expected_version then
    raise exception 'The allocation plan has changed. Review the latest version.' using errcode = '40001';
  end if;
  if not private.has_site_management_permission(p_project_id, 'routing.approve') then
    raise exception 'Bulk routing approval is unavailable to the current role.' using errcode = '42501';
  end if;

  insert into public.op_bulk_routing_batches (project_id, version, published_by)
    values (p_project_id, version_locked + 1, actor) returning id into batch;
  if coalesce(cardinality(p_replace_portions), 0) > 0 then
    update public.op_bulk_routing_portions p set replaced_in_batch_id = batch
      where p.project_id = p_project_id and p.id = any(p_replace_portions) and p.replaced_in_batch_id is null;
    get diagnostics changed_count = row_count;
    if changed_count <> cardinality(p_replace_portions) then
      raise exception 'Select current allocation portions in this project.' using errcode = '22023';
    end if;
  end if;

  for entry in select value from jsonb_array_elements(p_portions) loop
    select l.* into load from public.op_loads l where l.project_id = p_project_id and l.id = (entry->>'load_id')::uuid for update;
    if not found then raise exception 'Select a scheduled line in this project.' using errcode = '22023'; end if;
    if load.approved_at is not null then
      raise exception 'This scheduled line already has individually published routing.' using errcode = '22023';
    end if;
    -- Arrived lines may still be allocated by a manager, including after a flagged actual. Approved receipts close planning for that line.
    if exists (select 1 from public.op_receipts r where r.project_id = p_project_id and r.load_id = load.id) then
      raise exception 'The scheduled line already has an approved receipt.' using errcode = '22023';
    end if;
    select i.specification into strict specification from public.op_order_items i
      where i.project_id = p_project_id and i.id = load.item_id;
    key := private.bulk_context(load, specification);
    selected_quantity := (entry->>'quantity')::numeric;
    if selected_quantity is null or selected_quantity <> trunc(selected_quantity, 3)
       or not (selected_quantity between 0.001 and private.bulk_available_to_plan(p_project_id, load.id, load.quantity)) then
      raise exception 'Portion quantity exceeds the available balance for the scheduled line.' using errcode = '22023';
    end if;
    if exists (select 1 from public.op_bulk_routing_portions p where p.project_id = p_project_id
      and p.context_key = key and p.replaced_in_batch_id is null and p.mode <> entry->>'mode') then
      raise exception 'Choose the same allocation mode for the active portions of this group.' using errcode = '22023';
    end if;
    insert into public.op_bulk_routing_portions (project_id, batch_id, load_id, context_key, quantity, unit,
      gate, location, instructions, site_contact, mode, priority)
    values (p_project_id, batch, load.id, key, selected_quantity, load.unit, btrim(entry->>'gate'), btrim(entry->>'location'),
      btrim(entry->>'instructions'), btrim(coalesce(entry->>'site_contact','')), entry->>'mode', (entry->>'priority')::integer);
  end loop;

  if clock_timestamp() >= write_window.period_end or not private.has_site_management_permission(p_project_id, 'routing.approve') then
    raise exception 'Bulk routing approval is unavailable to the current role.' using errcode = '42501';
  end if;
  update private.bulk_routing_revisions set version = version_locked + 1 where project_id = p_project_id;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values (actor, write_window.company_id, p_project_id, 'publish_bulk_routing_batch', 'bulk_routing_batch', batch,
    jsonb_build_object('version', version_locked + 1, 'portions', jsonb_array_length(p_portions), 'replacements', coalesce(cardinality(p_replace_portions),0)));
  perform private.bump_project_revision(p_project_id, 'routing');
  perform private.bump_project_revision(p_project_id, 'gate');
  return jsonb_build_object('id', batch, 'version', version_locked + 1);
end;
$$;

create function private.bulk_routing_sequence_ready(portion public.op_bulk_routing_portions)
returns boolean language sql stable set search_path = ''
as $$
  select portion.mode <> 'sequential' or not exists (
    select 1 from public.op_bulk_routing_portions earlier where earlier.project_id = portion.project_id
      and earlier.context_key = portion.context_key and earlier.priority < portion.priority and earlier.replaced_in_batch_id is null
      and private.bulk_portion_consumed(earlier.project_id, earlier.id) < earlier.quantity
  );
$$;

create function private.gate_bulk_allocation_options(p_project_id uuid, p_visit_id uuid, p_load_id uuid)
returns table (
  portion_id uuid, load_id uuid, reference text, gate text, location text, instructions text, site_contact text,
  mode text, priority integer, remaining_quantity numeric, unit text, sequence_ready boolean
)
language sql stable security definer set search_path = ''
as $$
  select portion.id, portion.load_id, load.reference, portion.gate, portion.location, portion.instructions, portion.site_contact,
    portion.mode, portion.priority, portion.quantity - private.bulk_portion_consumed(portion.project_id, portion.id),
    portion.unit, private.bulk_routing_sequence_ready(portion)
  from public.op_bulk_routing_portions portion
  join public.op_loads load on load.project_id = portion.project_id and load.id = portion.load_id
  where portion.project_id = p_project_id and portion.replaced_in_batch_id is null
    and (portion.load_id = p_load_id or exists (select 1 from public.op_visit_loads matching
      where matching.project_id = portion.project_id and matching.load_id = portion.load_id and matching.visit_id = p_visit_id))
    and private.has_project_role(p_project_id, array['company_admin','site_manager','supervisor','traffic_marshal']::public.siteflow_role[])
    and portion.quantity > private.bulk_portion_consumed(portion.project_id, portion.id)
  order by portion.priority nulls last, load.reference, portion.id;
$$;

create function private.record_gate_bulk_allocation_use(
  p_project_id uuid, p_visit_id uuid, p_event_id uuid, p_portion_id uuid, p_observed_quantity numeric,
  p_observed_unit text, p_actual_location text, p_count_vehicle boolean
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  gate_roles public.siteflow_role[] := array['traffic_marshal']::public.siteflow_role[];
  write_window record;
  portion public.op_bulk_routing_portions%rowtype;
  recorded public.op_bulk_routing_uses%rowtype;
  quantity_observed numeric := p_observed_quantity;
  unit_observed text := nullif(btrim(p_observed_unit), '');
  location_observed text := nullif(btrim(p_actual_location), '');
  count_vehicle boolean := coalesce(p_count_vehicle, false);
  available numeric;
  consumed numeric := 0;
  outcome text;
begin
  if actor is null or not private.can_write_project(p_project_id, gate_roles) then
    raise exception 'Bulk route capture is unavailable to the current role.' using errcode = '42501';
  end if;
  if p_event_id is null or p_visit_id is null then
    raise exception 'An existing visit and recording reference are required.' using errcode = '22023';
  end if;
  if quantity_observed is not null and (not (quantity_observed between 0.001 and 9999999.999)
    or quantity_observed <> trunc(quantity_observed, 3) or unit_observed is null or count_vehicle) then
    raise exception 'Enter a measured amount with a unit, or confirm one vehicle load.' using errcode = '22023';
  end if;
  select * into write_window from private.bulk_write_window(p_project_id);
  if not found then raise exception 'Project is read-only.' using errcode = '42501'; end if;
  perform private.lock_bulk_revision(p_project_id);
  if not private.has_project_role(p_project_id, gate_roles) then
    raise exception 'Bulk route capture is unavailable to the current role.' using errcode = '42501';
  end if;
  perform 1 from public.op_visits visit where visit.project_id = p_project_id and visit.id = p_visit_id for share;
  if not found then raise exception 'Select a gate visit in this project.' using errcode = '22023'; end if;
  select * into recorded from public.op_bulk_routing_uses event where event.project_id = p_project_id and event.event_id = p_event_id;
  if found then
    if recorded.visit_id <> p_visit_id or recorded.recorded_by is distinct from actor then
      raise exception 'Use a unique recording reference for this visit.' using errcode = '22023';
    end if;
    return jsonb_build_object('id', recorded.id, 'result', recorded.result, 'consumed', recorded.consumed_quantity);
  end if;
  if count_vehicle then
    quantity_observed := 1;
    unit_observed := 'loads';
  elsif quantity_observed is null then
    unit_observed := null;
  end if;

  select selected.* into portion from public.op_bulk_routing_portions selected
    join public.op_visit_loads matching on matching.project_id = selected.project_id and matching.load_id = selected.load_id
    where selected.project_id = p_project_id and selected.id = p_portion_id and matching.visit_id = p_visit_id;
  if not found then
    outcome := 'no_confirmed_allocation';
  elsif portion.replaced_in_batch_id is not null then
    outcome := 'allocation_changed';
  elsif quantity_observed is null then
    outcome := 'unmeasured';
  elsif private.bulk_normalize(unit_observed) <> private.bulk_normalize(portion.unit) then
    outcome := 'incompatible_unit';
  elsif location_observed is null then
    outcome := 'unknown_location';
  elsif private.bulk_normalize(location_observed) <> private.bulk_normalize(portion.location) then
    outcome := 'location_differs';
  elsif count_vehicle and exists (
    select 1 from public.op_bulk_routing_uses prior where prior.project_id = p_project_id and prior.visit_id = p_visit_id
      and prior.vehicle_count and prior.consumed_quantity > 0
  ) then
    outcome := 'vehicle_count_already_recorded';
  elsif exists (
    select 1 from public.op_bulk_routing_uses prior where prior.project_id = p_project_id and prior.visit_id = p_visit_id
      and prior.portion_id = portion.id and prior.consumed_quantity > 0
  ) then
    outcome := 'measurement_already_recorded';
  elsif not private.bulk_routing_sequence_ready(portion) then
    outcome := 'sequence_pending';
  else
    available := greatest(portion.quantity - private.bulk_portion_consumed(p_project_id, portion.id), 0);
    consumed := least(available, quantity_observed);
    outcome := case when quantity_observed > available then 'excess' else 'applied' end;
  end if;
  if clock_timestamp() >= write_window.period_end or not private.has_project_role(p_project_id, gate_roles) then
    raise exception 'Bulk route capture is unavailable to the current role.' using errcode = '42501';
  end if;
  insert into public.op_bulk_routing_uses (project_id, visit_id, event_id, portion_id, observed_quantity, observed_unit,
    actual_location, vehicle_count, consumed_quantity, result, recorded_by)
  values (p_project_id, p_visit_id, p_event_id, portion.id, quantity_observed, unit_observed, location_observed,
    count_vehicle, consumed, outcome, actor) returning * into recorded;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values (actor, write_window.company_id, p_project_id, 'record_gate_bulk_allocation_use', 'bulk_routing_use', recorded.id,
    jsonb_build_object('visit_id', p_visit_id, 'portion_id', portion.id, 'result', outcome));
  perform private.bump_project_revision(p_project_id, 'gate');
  perform private.bump_project_revision(p_project_id, 'routing');
  return jsonb_build_object('id', recorded.id, 'result', outcome, 'consumed', consumed);
end;
$$;

create function private.bulk_routing_workspace(p_project_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with permitted as (
    select 1 where private.ops_read_allowed(p_project_id, 'site-management')
  ), schedules as (
    select load.id, load.reference, load.order_reference, load.supplier_name, load.scheduled_date, load.activity_type, load.material,
      item.specification, load.unit, load.quantity, load.approved_at as separate_routing_at,
      private.bulk_context(load, item.specification) as context_key,
      private.bulk_available_to_plan(load.project_id, load.id, load.quantity) as available
    from permitted, public.op_loads load
    join public.op_order_items item on item.project_id = load.project_id and item.id = load.item_id
    where load.project_id = p_project_id and not exists (
      select 1 from public.op_receipts r where r.project_id = load.project_id and r.load_id = load.id
    )
  ), active as (
    select portion.id, portion.load_id, load.reference, portion.quantity, portion.unit, portion.gate, portion.location, portion.instructions,
      portion.site_contact, portion.mode, portion.priority, batch.version, batch.published_at,
      coalesce(person.full_name, 'Former account') as published_by,
      portion.quantity - private.bulk_portion_consumed(portion.project_id, portion.id) as remaining
    from permitted, public.op_bulk_routing_portions portion
    join public.op_loads load on load.project_id = portion.project_id and load.id = portion.load_id
    join public.op_bulk_routing_batches batch on batch.project_id = portion.project_id and batch.id = portion.batch_id
    left join public.profiles person on person.id = batch.published_by
    where portion.project_id = p_project_id and portion.replaced_in_batch_id is null
  ), observed as (
    select event.id, visit.reference as visit_reference, event.observed_quantity, event.observed_unit, event.actual_location,
      event.consumed_quantity, event.result, event.recorded_at, portion.location as planned_location
    from permitted, public.op_bulk_routing_uses event
    join public.op_visits visit on visit.project_id = event.project_id and visit.id = event.visit_id
    left join public.op_bulk_routing_portions portion on portion.project_id = event.project_id and portion.id = event.portion_id
    where event.project_id = p_project_id
    order by event.recorded_at desc, event.id desc limit 100
  )
  select jsonb_build_object(
    'version', coalesce((select version from private.bulk_routing_revisions where project_id = p_project_id),0),
    'can_publish', private.can_write_project(p_project_id) and private.has_site_management_permission(p_project_id, 'routing.approve'),
    'schedules', coalesce((select jsonb_agg(s order by s.scheduled_date,s.reference) from schedules s),'[]'::jsonb),
    'portions', coalesce((select jsonb_agg(a order by a.version desc,a.priority) from active a),'[]'::jsonb),
    'observations', coalesce((select jsonb_agg(o order by o.recorded_at desc) from observed o),'[]'::jsonb),
    'reminders', jsonb_build_object(
      'missing', (select count(*) from schedules where available = quantity and separate_routing_at is null),
      'partial', (select count(*) from schedules where available between 0.001 and quantity - 0.001),
      'tomorrow_missing', (select count(*) from schedules where scheduled_date = (now() at time zone 'Europe/London')::date + 1
        and available > 0 and (available < quantity or separate_routing_at is null)),
      'excess', (select count(*) from public.op_bulk_routing_uses where project_id = p_project_id and result = 'excess'),
      'revised', (select count(distinct replaced_in_batch_id) from public.op_bulk_routing_portions where project_id = p_project_id),
      'unallocated_actuals', (select count(*) from public.op_bulk_routing_uses where project_id = p_project_id and result = 'no_confirmed_allocation')
    )
  ) from permitted;
$$;

create function public.publish_bulk_routing_batch(p_project_id uuid, p_expected_version integer, p_confirmed boolean,
  p_portions jsonb, p_replace_portions uuid[] default array[]::uuid[])
returns jsonb language sql security invoker set search_path = ''
as $$ select private.publish_bulk_routing_batch(p_project_id, p_expected_version, p_confirmed, p_portions, p_replace_portions); $$;
create function public.gate_bulk_allocation_options(p_project_id uuid, p_visit_id uuid)
returns table (
  portion_id uuid, load_id uuid, reference text, gate text, location text, instructions text, site_contact text,
  mode text, priority integer, remaining_quantity numeric, unit text, sequence_ready boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.gate_bulk_allocation_options(p_project_id, p_visit_id, null); $$;
create function public.gate_bulk_routing_for_load(p_project_id uuid, p_load_id uuid)
returns table (
  portion_id uuid, load_id uuid, reference text, gate text, location text, instructions text, site_contact text,
  mode text, priority integer, remaining_quantity numeric, unit text, sequence_ready boolean
)
language sql stable security invoker set search_path = ''
as $$ select * from private.gate_bulk_allocation_options(p_project_id, null, p_load_id); $$;
create function public.record_gate_bulk_allocation_use(p_project_id uuid, p_visit_id uuid, p_event_id uuid,
  p_portion_id uuid default null, p_observed_quantity numeric default null, p_observed_unit text default null,
  p_actual_location text default null, p_count_vehicle boolean default false)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.record_gate_bulk_allocation_use(p_project_id, p_visit_id, p_event_id,
  p_portion_id, p_observed_quantity, p_observed_unit, p_actual_location, p_count_vehicle); $$;
create function public.bulk_routing_workspace(p_project_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.bulk_routing_workspace(p_project_id); $$;

revoke all on function private.bulk_normalize(text), private.bulk_context(public.op_loads,text),
  private.bulk_portion_consumed(uuid,uuid), private.bulk_available_to_plan(uuid,uuid,numeric),
  private.bulk_write_window(uuid), private.lock_bulk_revision(uuid), private.bulk_routing_sequence_ready(public.op_bulk_routing_portions),
  private.publish_bulk_routing_batch(uuid,integer,boolean,jsonb,uuid[]), private.gate_bulk_allocation_options(uuid,uuid,uuid),
  private.record_gate_bulk_allocation_use(uuid,uuid,uuid,uuid,numeric,text,text,boolean), private.bulk_routing_workspace(uuid),
  public.publish_bulk_routing_batch(uuid,integer,boolean,jsonb,uuid[]), public.gate_bulk_allocation_options(uuid,uuid), public.gate_bulk_routing_for_load(uuid,uuid),
  public.record_gate_bulk_allocation_use(uuid,uuid,uuid,uuid,numeric,text,text,boolean), public.bulk_routing_workspace(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.publish_bulk_routing_batch(uuid,integer,boolean,jsonb,uuid[]), private.gate_bulk_allocation_options(uuid,uuid,uuid),
  private.record_gate_bulk_allocation_use(uuid,uuid,uuid,uuid,numeric,text,text,boolean), private.bulk_routing_workspace(uuid),
  public.publish_bulk_routing_batch(uuid,integer,boolean,jsonb,uuid[]), public.gate_bulk_allocation_options(uuid,uuid), public.gate_bulk_routing_for_load(uuid,uuid),
  public.record_gate_bulk_allocation_use(uuid,uuid,uuid,uuid,numeric,text,text,boolean), public.bulk_routing_workspace(uuid)
  to authenticated;
