-- Operational facts stay with the gate record. Hire rates and invoice links live under separate RLS.
create function private.is_gate_schedulable(target_project_id uuid, target_load_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.ops_read_allowed(target_project_id, 'gate') and exists (
    select 1 from public.op_loads load where load.project_id = target_project_id and load.id = target_load_id
      and load.approved_at is not null
  );
$$;
revoke all on function private.is_gate_schedulable(uuid, uuid) from public, anon, authenticated;
grant execute on function private.is_gate_schedulable(uuid, uuid) to authenticated;

create sequence private.gate_visit_reference_seq;
alter table public.op_visits
  drop constraint if exists op_visits_check,
  drop constraint if exists op_visits_check1,
  add column reference text not null default ('G-' || nextval('private.gate_visit_reference_seq'::regclass)::text),
  add column direction text not null default 'inbound' check (direction in ('inbound','outbound')),
  add column loaded_supplier text not null default '' check (char_length(loaded_supplier) <= 150),
  add column driver_name text not null default '' check (char_length(driver_name) <= 150),
  add column vehicle_description text not null default '' check (char_length(vehicle_description) <= 150),
  add column observed_quantity numeric(12,3) check (observed_quantity between 0 and 9999999.999),
  add column observed_unit text not null default '' check (char_length(observed_unit) <= 30),
  add column evidence_reference text not null default '' check (char_length(evidence_reference) <= 250),
  add column registration_source text not null default 'manual' check (registration_source in ('manual','ocr')),
  add column departure_gate text not null default '' check (char_length(departure_gate) <= 150),
  add column departure_notes text not null default '' check (char_length(departure_notes) <= 2000),
  add column destination text not null default '' check (char_length(destination) <= 250),
  add column published_instructions text not null default '' check (char_length(published_instructions) <= 2000),
  add column published_site_contact text not null default '' check (char_length(published_site_contact) <= 150),
  add column routing_approved_at timestamptz,
  add column routing_approved_by uuid references auth.users(id) on delete set null,
  add unique (project_id, reference),
  add constraint op_visits_departure_time_valid check (departed_at >= arrived_at),
  add constraint op_visits_observed_unit_consistency check ((observed_quantity is null) = (observed_unit = ''));

update public.op_visits visit set
  destination = coalesce(load.unloading_location, ''),
  published_instructions = coalesce(load.marshal_instructions, ''),
  published_site_contact = coalesce(load.site_contact, ''),
  routing_approved_at = load.approved_at,
  routing_approved_by = load.approved_by
from public.op_loads load where visit.project_id = load.project_id and visit.load_id = load.id;

update public.op_visits set direction = 'outbound' where purpose in ('material-collection', 'plant-collection');
create index op_visits_project_departure on public.op_visits(project_id, departed_at desc)
  where departed_at is not null;

create table public.op_visit_loads (
  project_id uuid not null,
  visit_id uuid not null,
  load_id uuid not null,
  linked_at timestamptz not null default clock_timestamp(),
  linked_by uuid references auth.users(id) on delete set null,
  primary key (project_id, visit_id, load_id),
  unique (project_id, load_id),
  foreign key (project_id, visit_id) references public.op_visits(project_id, id),
  foreign key (project_id, load_id) references public.op_loads(project_id, id)
);
insert into public.op_visit_loads(project_id, visit_id, load_id, linked_at, linked_by)
  select project_id, id, load_id, arrived_at, recorded_by from public.op_visits where load_id is not null;
alter table public.op_visit_loads enable row level security;
revoke all on public.op_visit_loads from public, anon, authenticated;
grant select on public.op_visit_loads to authenticated;
create policy visit_loads_read on public.op_visit_loads for select to authenticated
  using (private.ops_read_allowed(project_id, 'gate'));

create function private.gate_load_purpose(activity_type text)
returns text
language sql immutable set search_path = ''
as $$
  select case activity_type
    when 'materials' then 'material-delivery'
    when 'material_collection' then 'material-collection'
    when 'equipment_hire' then 'plant-delivery'
    when 'equipment_delivery' then 'plant-delivery'
    when 'equipment_collection' then 'plant-collection'
    else 'service'
  end
$$;
revoke all on function private.gate_load_purpose(text) from public, anon, authenticated;

create function private.snapshot_approved_gate_load()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  selected_load public.op_loads%rowtype;
begin
  if new.load_id is null then
    return new;
  end if;
  select * into selected_load from public.op_loads
    where project_id = new.project_id and id = new.load_id and private.is_gate_schedulable(new.project_id, new.load_id) for share;
  if not found then
    raise exception 'Select an approved load in this project.' using errcode = '22023';
  end if;
  new.purpose := private.gate_load_purpose(selected_load.activity_type::text);
  new.direction := case when new.purpose in ('material-collection','plant-collection') then 'outbound' else 'inbound' end;
  new.destination := case when selected_load.approved_at is not null then coalesce(selected_load.unloading_location, '') else '' end;
  new.published_instructions := case when selected_load.approved_at is not null then coalesce(selected_load.marshal_instructions, '') else '' end;
  new.published_site_contact := case when selected_load.approved_at is not null then coalesce(selected_load.site_contact, '') else '' end;
  new.routing_approved_at := selected_load.approved_at;
  new.routing_approved_by := selected_load.approved_by;
  return new;
end;
$$;
revoke all on function private.snapshot_approved_gate_load() from public, anon, authenticated;
create trigger snapshot_approved_gate_load
before insert on public.op_visits for each row execute function private.snapshot_approved_gate_load();

create function private.link_primary_gate_load()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.load_id is not null then
    insert into public.op_visit_loads(project_id, visit_id, load_id, linked_by)
      values (new.project_id, new.id, new.load_id, new.recorded_by);
  end if;
  return new;
end
$$;
revoke all on function private.link_primary_gate_load() from public, anon, authenticated;
create trigger link_primary_gate_load after insert on public.op_visits
  for each row execute function private.link_primary_gate_load();

create table public.op_equipment_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  reference text not null check (char_length(btrim(reference)) between 1 and 70),
  equipment_name text not null check (char_length(btrim(equipment_name)) between 1 and 150),
  serial_number text not null default '' check (char_length(serial_number) <= 150),
  fleet_number text not null default '' check (char_length(fleet_number) <= 150),
  hire_reference text not null default '' check (char_length(hire_reference) <= 150),
  delivery_note_reference text not null default '' check (char_length(delivery_note_reference) <= 150),
  site_location text not null default '' check (char_length(site_location) <= 250),
  order_id uuid,
  order_reference text not null default '' check (char_length(order_reference) <= 70),
  supplier_name text not null default '' check (char_length(supplier_name) <= 150),
  hired boolean not null,
  notes text not null default '' check (char_length(notes) <= 2000),
  off_hired_at timestamptz,
  off_hired_by uuid references auth.users(id) on delete set null,
  off_hire_effective_at timestamptz,
  off_hire_effective_by uuid references auth.users(id) on delete set null,
  expected_collection_date date check (isfinite(expected_collection_date)),
  expected_collection_load_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (project_id, id),
  foreign key (project_id, order_id) references public.op_orders(project_id, id),
  foreign key (project_id, expected_collection_load_id) references public.op_loads(project_id, id),
  check (hired or off_hired_at is null),
  check (off_hire_effective_at is null or (off_hired_at is not null and off_hire_effective_at >= off_hired_at))
);
create unique index op_equipment_assets_project_reference on public.op_equipment_assets(project_id, upper(reference));

create table public.op_equipment_movements (
  project_id uuid not null,
  asset_id uuid not null,
  visit_id uuid not null,
  movement text not null check (movement in ('delivery','collection')),
  expected_asset_mismatch boolean not null default false,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (project_id, asset_id, movement),
  unique (project_id, asset_id, visit_id),
  foreign key (project_id, asset_id) references public.op_equipment_assets(project_id, id),
  foreign key (project_id, visit_id) references public.op_visits(project_id, id)
);
create index op_equipment_movements_visit on public.op_equipment_movements(project_id, visit_id);

create table public.op_equipment_hires (
  project_id uuid not null,
  asset_id uuid not null,
  rate_period text not null check (rate_period in ('day','week','month','fixed','usage')),
  rate_pence integer not null check (rate_pence between 0 and 100000000),
  minimum_periods integer not null default 0 check (minimum_periods between 0 and 999),
  billing_ends_on text not null check (billing_ends_on in ('off_hire','collection')),
  agreed_start_at timestamptz not null check (isfinite(agreed_start_at)),
  usage_units numeric(12,3) check (usage_units between 0 and 9999999.999),
  usage_unit text not null default '' check (char_length(usage_unit) <= 30),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references auth.users(id) on delete set null,
  primary key (project_id, asset_id),
  foreign key (project_id, asset_id) references public.op_equipment_assets(project_id, id),
  check ((rate_period = 'usage' and usage_unit <> '') or
    (rate_period <> 'usage' and usage_units is null and usage_unit = ''))
);

create table public.op_equipment_invoice_links (
  project_id uuid not null,
  asset_id uuid not null,
  invoice_id uuid not null,
  linked_at timestamptz not null default clock_timestamp(),
  linked_by uuid references auth.users(id) on delete set null,
  primary key (project_id, asset_id, invoice_id),
  foreign key (project_id, asset_id) references public.op_equipment_assets(project_id, id),
  foreign key (project_id, invoice_id) references public.op_invoices(project_id, id)
);
create index op_equipment_invoice_links_invoice on public.op_equipment_invoice_links(project_id, invoice_id);

create table public.op_equipment_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  asset_id uuid not null,
  visit_id uuid,
  event_type text not null check (event_type in ('damage','repair','service')),
  outcome text not null default 'recorded' check (outcome in ('recorded','attended','completed','follow_up')),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  occurred_at timestamptz not null check (isfinite(occurred_at)),
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (project_id, asset_id) references public.op_equipment_assets(project_id, id),
  foreign key (project_id, visit_id) references public.op_visits(project_id, id)
);
create index op_equipment_events_asset on public.op_equipment_events(project_id, asset_id, occurred_at desc);
create index op_equipment_events_visit on public.op_equipment_events(project_id, visit_id) where visit_id is not null;

create function private.equipment_commercial_allowed(target_project_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select private.can_read_project(target_project_id) and private.has_project_role(
    target_project_id, array['company_admin','procurement','finance','commercial']::public.siteflow_role[]
  )
$$;
revoke all on function private.equipment_commercial_allowed(uuid) from public, anon, authenticated;
grant execute on function private.equipment_commercial_allowed(uuid) to authenticated;

alter table public.op_equipment_assets enable row level security;
alter table public.op_equipment_movements enable row level security;
alter table public.op_equipment_hires enable row level security;
alter table public.op_equipment_invoice_links enable row level security;
alter table public.op_equipment_events enable row level security;
revoke all on public.op_equipment_assets, public.op_equipment_movements, public.op_equipment_hires,
  public.op_equipment_invoice_links, public.op_equipment_events from public, anon, authenticated;
grant select on public.op_equipment_assets, public.op_equipment_movements, public.op_equipment_hires,
  public.op_equipment_invoice_links, public.op_equipment_events to authenticated;
create policy equipment_operational_read on public.op_equipment_assets for select to authenticated
  using (private.ops_read_allowed(project_id, 'gate'));
create policy equipment_movements_read on public.op_equipment_movements for select to authenticated
  using (private.ops_read_allowed(project_id, 'gate'));
create policy equipment_hires_read on public.op_equipment_hires for select to authenticated
  using (private.equipment_commercial_allowed(project_id));
create policy equipment_invoice_links_read on public.op_equipment_invoice_links for select to authenticated
  using (private.equipment_commercial_allowed(project_id));
create policy equipment_events_read on public.op_equipment_events for select to authenticated
  using (private.ops_read_allowed(project_id, 'gate'));

create view public.op_equipment_lifecycle
with (security_invoker = true)
as
select asset.id, asset.project_id, asset.reference, asset.equipment_name, asset.serial_number, asset.fleet_number,
  asset.hire_reference, asset.delivery_note_reference, asset.site_location, asset.order_id, asset.order_reference,
  asset.supplier_name, asset.hired, asset.notes, asset.off_hired_at, asset.off_hire_effective_at, asset.created_at,
  delivery_visit.id as delivery_visit_id, delivery_visit.reference as delivery_reference,
  delivery_visit.arrived_at as delivered_at,
  collection_visit.id as collection_visit_id, collection_visit.reference as collection_reference,
  collection_visit.arrived_at as collection_arrived_at, collection_visit.departed_at as collected_at,
  coalesce(asset.expected_collection_date, collection_load.scheduled_date) as collection_expected_date,
  collection_load.scheduled_for as collection_expected_at,
  asset.expected_collection_load_id, coalesce(collection.expected_asset_mismatch, false) as collection_mismatch,
  case when delivery_visit.arrived_at is not null then
    greatest(0, ceil(extract(epoch from (coalesce(collection_visit.departed_at, now()) - delivery_visit.arrived_at)) / 86400))::int
  end as physical_days
from public.op_equipment_assets asset
left join public.op_equipment_movements delivery
  on delivery.project_id = asset.project_id and delivery.asset_id = asset.id and delivery.movement = 'delivery'
left join public.op_visits delivery_visit
  on delivery_visit.project_id = delivery.project_id and delivery_visit.id = delivery.visit_id
left join public.op_equipment_movements collection
  on collection.project_id = asset.project_id and collection.asset_id = asset.id and collection.movement = 'collection'
left join public.op_visits collection_visit
  on collection_visit.project_id = collection.project_id and collection_visit.id = collection.visit_id
left join public.op_loads collection_load
  on collection_load.project_id = asset.project_id and collection_load.id = coalesce(asset.expected_collection_load_id, collection_visit.load_id);

create view public.op_equipment_hire_estimates
with (security_invoker = true)
as
select asset.project_id, asset.id as asset_id, asset.reference, asset.equipment_name,
  hire.agreed_start_at as started_at, coalesce(endpoint.at, now()) as estimate_end_at,
  hire.rate_period, hire.rate_pence, hire.minimum_periods, hire.billing_ends_on, hire.usage_units, hire.usage_unit,
  estimate.periods as estimated_periods, round(estimate.periods * hire.rate_pence)::bigint as estimated_pence,
  hire.agreed_start_at <= now() and endpoint.at is null as estimate_open
from public.op_equipment_hires hire
join public.op_equipment_lifecycle asset on asset.project_id = hire.project_id and asset.id = hire.asset_id
cross join lateral (
  select case when hire.billing_ends_on = 'off_hire' then asset.off_hire_effective_at
    else asset.collected_at end as at
) endpoint
cross join lateral (
  select greatest(interval '0', coalesce(endpoint.at, now()) - hire.agreed_start_at) as elapsed,
    age(coalesce(endpoint.at, now()) at time zone 'UTC', hire.agreed_start_at at time zone 'UTC') as calendar_elapsed
) duration
cross join lateral (
  select case
    when coalesce(endpoint.at, now()) < hire.agreed_start_at then 0::numeric
    when hire.rate_period = 'usage' and hire.usage_units is null then null::numeric
    else greatest(hire.minimum_periods, case hire.rate_period
      when 'day' then ceil(extract(epoch from duration.elapsed) / 86400)
      when 'week' then ceil(extract(epoch from duration.elapsed) / 604800)
      when 'month' then extract(year from duration.calendar_elapsed) * 12 + extract(month from duration.calendar_elapsed)
        + case when extract(day from duration.calendar_elapsed) <> 0 or extract(hour from duration.calendar_elapsed) <> 0
          or extract(minute from duration.calendar_elapsed) <> 0 or extract(second from duration.calendar_elapsed) <> 0 then 1 else 0 end
      when 'fixed' then 1
      when 'usage' then hire.usage_units
    end)
  end as periods
) estimate;
revoke all on public.op_equipment_lifecycle, public.op_equipment_hire_estimates from public, anon, authenticated;
grant select on public.op_equipment_lifecycle, public.op_equipment_hire_estimates to authenticated;

create function private.gate_equipment_write_roles(operation text)
returns public.siteflow_role[]
language sql immutable set search_path = ''
as $$
  select case
    when operation in ('record_gate_arrival','record_gate_departure') then array['traffic_marshal']::public.siteflow_role[]
    when operation = 'attach_equipment' then array['company_admin','site_manager','traffic_marshal']::public.siteflow_role[]
    when operation = 'match_visit_loads' then array['company_admin','site_manager','traffic_marshal']::public.siteflow_role[]
    when operation = 'approve_gate_routing' then array['company_admin','site_manager','supervisor']::public.siteflow_role[]
    when operation in ('off_hire_equipment','schedule_equipment_collection') then array['company_admin','site_manager','procurement']::public.siteflow_role[]
    when operation = 'confirm_off_hire_effective' then array['company_admin','site_manager','procurement']::public.siteflow_role[]
    when operation in ('register_equipment','update_equipment_details') then array['company_admin','site_manager','procurement']::public.siteflow_role[]
    when operation = 'record_equipment_event' then array['company_admin','site_manager','supervisor']::public.siteflow_role[]
    when operation = 'save_hire_terms' then array['company_admin','procurement','finance']::public.siteflow_role[]
    when operation = 'link_equipment_invoice' then array['company_admin','finance']::public.siteflow_role[]
  end
$$;
revoke all on function private.gate_equipment_write_roles(text) from public, anon, authenticated;

create function private.attach_gate_equipment(target_visit public.op_visits, asset_ids jsonb, actor uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  selected_assets uuid[];
  selected_asset public.op_equipment_assets%rowtype;
  handled_count integer := 0;
  movement_type text;
  previous_delivery timestamptz;
  mismatch boolean;
begin
  if jsonb_typeof(asset_ids) <> 'array' or jsonb_array_length(asset_ids) > 100 then
    raise exception 'Select up to 100 equipment records.' using errcode = '22023';
  end if;
  if jsonb_array_length(asset_ids) = 0 then
    return;
  end if;
  if target_visit.purpose not in ('plant-delivery','plant-collection') or target_visit.departed_at is not null then
    raise exception 'Select an open equipment delivery or collection.' using errcode = '22023';
  end if;
  select array_agg(distinct asset_id::uuid) into selected_assets from jsonb_array_elements_text(asset_ids) as chosen(asset_id);
  movement_type := case when target_visit.purpose = 'plant-delivery' then 'delivery' else 'collection' end;
  for selected_asset in
    select * from public.op_equipment_assets asset
      where asset.project_id = target_visit.project_id and asset.id = any(selected_assets)
      order by asset.id for update
  loop
    if movement_type = 'collection' then
      select visit.arrived_at into previous_delivery from public.op_equipment_movements movement
      join public.op_visits visit on visit.project_id = movement.project_id and visit.id = movement.visit_id
      where movement.project_id = target_visit.project_id and movement.asset_id = selected_asset.id and movement.movement = 'delivery';
      if not found or previous_delivery > target_visit.arrived_at then
        raise exception 'Record the equipment delivery before the collection.' using errcode = '22023';
      end if;
    end if;
    mismatch := movement_type = 'collection' and exists (
      select 1 from public.op_visit_loads link
      join public.op_equipment_assets planned on planned.project_id = link.project_id and planned.expected_collection_load_id = link.load_id
      where link.project_id = target_visit.project_id and link.visit_id = target_visit.id
    ) and not exists (
      select 1 from public.op_visit_loads link
      where link.project_id = target_visit.project_id and link.visit_id = target_visit.id
        and link.load_id = selected_asset.expected_collection_load_id
    );
    insert into public.op_equipment_movements(project_id, asset_id, visit_id, movement, recorded_by, expected_asset_mismatch)
      values (target_visit.project_id, selected_asset.id, target_visit.id, movement_type, actor, mismatch);
    handled_count := handled_count + 1;
  end loop;
  if handled_count <> cardinality(selected_assets) then
    raise exception 'Select equipment from this project.' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.attach_gate_equipment(public.op_visits, jsonb, uuid) from public, anon, authenticated;

create function private.link_gate_loads(target_visit public.op_visits, load_ids jsonb, actor uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  selected_ids uuid[];
  selected_load public.op_loads%rowtype;
  handled_count integer := 0;
begin
  if jsonb_typeof(load_ids) <> 'array' or jsonb_array_length(load_ids) > 50 then
    raise exception 'Select up to 50 approved loads.' using errcode = '22023';
  end if;
  if jsonb_array_length(load_ids) = 0 then
    return;
  end if;
  select array_agg(distinct load_id::uuid) into selected_ids from jsonb_array_elements_text(load_ids) chosen(load_id);
  for selected_load in
    select * from public.op_loads load where load.project_id = target_visit.project_id
      and private.is_gate_schedulable(target_visit.project_id, load.id) and load.id = any(selected_ids)
      order by load.id for share
  loop
    if private.gate_load_purpose(selected_load.activity_type::text) <> target_visit.purpose then
      raise exception 'Each load must match this visit’s operational purpose.' using errcode = '22023';
    end if;
    insert into public.op_visit_loads(project_id, visit_id, load_id, linked_by)
      values (target_visit.project_id, target_visit.id, selected_load.id, actor)
      on conflict (project_id, visit_id, load_id) do nothing;
    handled_count := handled_count + 1;
  end loop;
  if handled_count <> cardinality(selected_ids) then
    raise exception 'Select approved loads in this project.' using errcode = '22023';
  end if;
end
$$;
revoke all on function private.link_gate_loads(public.op_visits, jsonb, uuid) from public, anon, authenticated;

create function private.write_gate_equipment(target_project_id uuid, operation text, payload jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  roles public.siteflow_role[] := private.gate_equipment_write_roles(operation);
  target_company uuid;
  writable_period_end timestamptz;
  target_id uuid;
  visit public.op_visits%rowtype;
  asset public.op_equipment_assets%rowtype;
  selected_load public.op_loads%rowtype;
  recorded_time timestamptz;
  measured numeric;
  selected_purpose text;
  entity text;
  requested_collection date;
  selected_order public.op_orders%rowtype;
begin
  if actor is null or roles is null or not coalesce(private.can_write_project(target_project_id, roles), false) then
    raise exception 'This operation is not available to the current project role.' using errcode = '42501';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'An operation payload is required.' using errcode = '22023';
  end if;
  select project.company_id, subscription.current_period_end into target_company, writable_period_end
    from public.projects project join public.subscriptions subscription
      on subscription.project_id = project.id and subscription.company_id = project.company_id
    where project.id = target_project_id and project.status = 'active'
      and subscription.status in ('active','trialing','cancelling')
      and subscription.current_period_start <= clock_timestamp() and subscription.current_period_end > clock_timestamp()
    for share of project, subscription;
  if not found or not private.has_project_role(target_project_id, roles) then
    raise exception 'This operation is not available to the current project role.' using errcode = '42501';
  end if;

  if operation = 'record_gate_arrival' then
    recorded_time := coalesce(nullif(payload->>'arrived_at','')::timestamptz, clock_timestamp());
    if not isfinite(recorded_time) or recorded_time > clock_timestamp() + interval '5 minutes' then
      raise exception 'Enter an arrival time that has already occurred.' using errcode = '22023';
    end if;
    if nullif(payload->>'load_id','') is not null then
      select * into selected_load from public.op_loads
        where project_id = target_project_id and id = (payload->>'load_id')::uuid
          and private.is_gate_schedulable(target_project_id, id) for share;
      if not found then
        raise exception 'Select an approved load in this project.' using errcode = '22023';
      end if;
    end if;
    selected_purpose := coalesce(nullif(payload->>'purpose',''), 'material-delivery');
    measured := nullif(payload->>'observed_quantity','')::numeric;
    if measured is not null and (not (measured between 0 and 9999999.999) or measured <> trunc(measured, 3)) then
      raise exception 'Enter an observed quantity with up to three decimal places.' using errcode = '22023';
    end if;
    insert into public.op_visits (
      project_id, load_id, vehicle_plate, purpose, direction, gate, notes, arrived_at, recorded_by,
      loaded_supplier, driver_name, vehicle_description, observed_quantity, observed_unit, evidence_reference, registration_source
    ) values (
      target_project_id, selected_load.id, upper(regexp_replace(btrim(payload->>'vehicle_plate'), '[[:space:]]+', ' ', 'g')),
      selected_purpose, coalesce(nullif(payload->>'direction',''), case when selected_purpose in ('material-collection','plant-collection') then 'outbound' else 'inbound' end),
      coalesce(nullif(btrim(payload->>'gate'),''), case when selected_load.approved_at is not null then selected_load.gate end), btrim(coalesce(payload->>'notes','')),
      recorded_time, actor, btrim(coalesce(payload->>'loaded_supplier','')), btrim(coalesce(payload->>'driver_name','')),
      btrim(coalesce(payload->>'vehicle_description','')), measured,
      case when measured is null then '' else coalesce(nullif(btrim(payload->>'observed_unit'),''), selected_load.unit, '') end,
      btrim(coalesce(payload->>'evidence_reference','')), coalesce(nullif(payload->>'registration_source',''), 'manual')
    ) returning * into visit;
    perform private.link_gate_loads(visit, coalesce(payload->'load_ids','[]'::jsonb), actor);
    perform private.attach_gate_equipment(visit, coalesce(payload->'asset_ids','[]'::jsonb), actor);
    target_id := visit.id;
    entity := 'vehicle_visit';
  elsif operation in ('record_gate_departure','approve_gate_routing','attach_equipment','match_visit_loads') then
    select * into visit from public.op_visits
      where project_id = target_project_id and id = (payload->>'visit_id')::uuid for update;
    if not found or (visit.departed_at is not null and operation <> 'match_visit_loads') then
      raise exception 'Select a vehicle currently on this project.' using errcode = '22023';
    end if;
    if operation = 'record_gate_departure' then
      recorded_time := coalesce(nullif(payload->>'departed_at','')::timestamptz, clock_timestamp());
      if not isfinite(recorded_time) or recorded_time < visit.arrived_at or recorded_time > clock_timestamp() + interval '5 minutes' then
        raise exception 'Departure must be after arrival and cannot be in the future.' using errcode = '22023';
      end if;
      update public.op_visits set departed_at = recorded_time, departure_recorded_by = actor,
        departure_gate = coalesce(nullif(btrim(payload->>'departure_gate'),''), visit.gate),
        departure_notes = btrim(coalesce(payload->>'departure_notes',''))
        where project_id = target_project_id and id = visit.id;
    elsif operation = 'approve_gate_routing' then
      if not coalesce(private.has_site_management_permission(target_project_id, 'routing.approve'), false) then
        raise exception 'This operation is not available to the current project role.' using errcode = '42501';
      end if;
      if visit.load_id is not null or visit.routing_approved_at is not null
        or nullif(btrim(payload->>'destination'),'') is null
        or nullif(btrim(payload->>'published_instructions'),'') is null then
        raise exception 'Enter directions for an unexpected visit awaiting approval.' using errcode = '22023';
      end if;
      update public.op_visits set destination = btrim(payload->>'destination'), published_instructions = btrim(payload->>'published_instructions'),
        published_site_contact = btrim(coalesce(payload->>'published_site_contact','')), routing_approved_at = clock_timestamp(),
        routing_approved_by = actor where project_id = target_project_id and id = visit.id;
    elsif operation = 'match_visit_loads' then
      if coalesce(jsonb_array_length(payload->'load_ids'), 0) = 0 then
        raise exception 'Select approved loads to link.' using errcode = '22023';
      end if;
      perform private.link_gate_loads(visit, payload->'load_ids', actor);
    else
      if coalesce(jsonb_array_length(payload->'asset_ids'), 0) = 0 then
        raise exception 'Select equipment records to link.' using errcode = '22023';
      end if;
      perform private.attach_gate_equipment(visit, payload->'asset_ids', actor);
    end if;
    target_id := visit.id;
    entity := 'vehicle_visit';
  elsif operation = 'register_equipment' then
    if nullif(payload->>'order_id','') is not null then
      select * into selected_order from public.op_orders
        where project_id = target_project_id and id = (payload->>'order_id')::uuid;
      if not found then raise exception 'Select an order from this project.' using errcode = '22023'; end if;
    end if;
    insert into public.op_equipment_assets(project_id, reference, equipment_name, serial_number, fleet_number, hire_reference,
      delivery_note_reference, site_location, order_id, order_reference, supplier_name, hired, notes, created_by)
      values (target_project_id, upper(btrim(payload->>'reference')), btrim(payload->>'equipment_name'),
        btrim(coalesce(payload->>'serial_number','')), btrim(coalesce(payload->>'fleet_number','')), btrim(coalesce(payload->>'hire_reference','')),
        btrim(coalesce(payload->>'delivery_note_reference','')), btrim(coalesce(payload->>'site_location','')),
        selected_order.id, coalesce(selected_order.reference,''), btrim(coalesce(payload->>'supplier_name','')),
        coalesce((payload->>'hired')::boolean, true), btrim(coalesce(payload->>'notes','')), actor)
      returning id into target_id;
    entity := 'equipment_asset';
  elsif operation in ('update_equipment_details','schedule_equipment_collection') then
    select * into asset from public.op_equipment_assets where project_id = target_project_id and id = (payload->>'asset_id')::uuid for update;
    if not found then
      raise exception 'Select equipment from this project.' using errcode = '22023';
    end if;
    if operation = 'update_equipment_details' then
      if nullif(payload->>'order_id','') is not null then
        select * into selected_order from public.op_orders
          where project_id = target_project_id and id = (payload->>'order_id')::uuid;
        if not found then raise exception 'Select an order from this project.' using errcode = '22023'; end if;
      end if;
      update public.op_equipment_assets set equipment_name = btrim(payload->>'equipment_name'),
        serial_number = btrim(coalesce(payload->>'serial_number','')), fleet_number = btrim(coalesce(payload->>'fleet_number','')),
        hire_reference = btrim(coalesce(payload->>'hire_reference','')), delivery_note_reference = btrim(coalesce(payload->>'delivery_note_reference','')),
        site_location = btrim(coalesce(payload->>'site_location','')), order_id = selected_order.id, order_reference = coalesce(selected_order.reference,''),
        supplier_name = btrim(coalesce(payload->>'supplier_name','')), notes = btrim(coalesce(payload->>'notes',''))
        where project_id = target_project_id and id = asset.id;
    else
      if exists (select 1 from public.op_equipment_movements where project_id = target_project_id and asset_id = asset.id and movement = 'collection') then
        raise exception 'This asset already has a collection visit.' using errcode = '22023';
      end if;
      if nullif(payload->>'expected_collection_load_id','') is not null then
        select * into selected_load from public.op_loads
          where project_id = target_project_id and id = (payload->>'expected_collection_load_id')::uuid
            and activity_type = 'equipment_collection' and private.is_gate_schedulable(target_project_id, id) for share;
        if not found then
          raise exception 'Select a published equipment collection from this project.' using errcode = '22023';
        end if;
      end if;
      requested_collection := coalesce(selected_load.scheduled_date, nullif(payload->>'expected_collection_date','')::date);
      if requested_collection is null or not isfinite(requested_collection) then
        raise exception 'Enter an expected collection date.' using errcode = '22023';
      end if;
      update public.op_equipment_assets set expected_collection_date = requested_collection, expected_collection_load_id = selected_load.id
        where project_id = target_project_id and id = asset.id;
    end if;
    target_id := asset.id;
    entity := 'equipment_asset';
  elsif operation = 'record_equipment_event' then
    select * into asset from public.op_equipment_assets
      where project_id = target_project_id and id = (payload->>'asset_id')::uuid;
    if not found then
      raise exception 'Select equipment from this project.' using errcode = '22023';
    end if;
    if nullif(payload->>'visit_id','') is not null then
      select * into visit from public.op_visits where project_id = target_project_id and id = (payload->>'visit_id')::uuid;
      if not found or (payload->>'event_type' in ('repair','service') and visit.purpose <> 'service') then
        raise exception 'Select an appropriate visit from this project.' using errcode = '22023';
      end if;
    end if;
    recorded_time := coalesce(nullif(payload->>'occurred_at','')::timestamptz, clock_timestamp());
    if not isfinite(recorded_time) or recorded_time > clock_timestamp() + interval '5 minutes' then
      raise exception 'Enter a time that has already occurred.' using errcode = '22023';
    end if;
    insert into public.op_equipment_events(project_id, asset_id, visit_id, event_type, outcome, description, occurred_at, recorded_by)
      values (target_project_id, asset.id, visit.id, payload->>'event_type', coalesce(nullif(payload->>'outcome',''), 'recorded'),
        btrim(payload->>'description'), recorded_time, actor);
    target_id := asset.id;
    entity := 'equipment_asset';
  elsif operation in ('off_hire_equipment','confirm_off_hire_effective','save_hire_terms','link_equipment_invoice') then
    select * into asset from public.op_equipment_assets
      where project_id = target_project_id and id = (payload->>'asset_id')::uuid and hired for update;
    if not found then
      raise exception 'Select hired equipment in this project.' using errcode = '22023';
    end if;
    if operation = 'off_hire_equipment' then
      recorded_time := coalesce(nullif(payload->>'occurred_at','')::timestamptz, clock_timestamp());
      if asset.off_hired_at is not null or not isfinite(recorded_time) or recorded_time > clock_timestamp() + interval '5 minutes'
        or not exists (
          select 1 from public.op_equipment_movements movement
            join public.op_visits delivered on delivered.project_id = movement.project_id and delivered.id = movement.visit_id
            where movement.project_id = target_project_id and movement.asset_id = asset.id
              and movement.movement = 'delivery' and delivered.arrived_at <= recorded_time
        ) then
        raise exception 'Equipment must be delivered and awaiting an off-hire record.' using errcode = '22023';
      end if;
      update public.op_equipment_assets set off_hired_at = recorded_time, off_hired_by = actor
        where project_id = target_project_id and id = asset.id;
    elsif operation = 'confirm_off_hire_effective' then
      recorded_time := coalesce(nullif(payload->>'occurred_at','')::timestamptz, clock_timestamp());
      if asset.off_hired_at is null or asset.off_hire_effective_at is not null or not isfinite(recorded_time)
        or recorded_time < asset.off_hired_at or recorded_time > clock_timestamp() + interval '5 minutes' then
        raise exception 'The effective time must be on or after the off-hire request.' using errcode = '22023';
      end if;
      update public.op_equipment_assets set off_hire_effective_at = recorded_time, off_hire_effective_by = actor
        where project_id = target_project_id and id = asset.id;
    elsif operation = 'save_hire_terms' then
      measured := nullif(payload->>'usage_units','')::numeric;
      if payload->>'rate_period' = 'usage' and measured is not null
        and (not (measured between 0 and 9999999.999) or measured <> trunc(measured, 3)) then
        raise exception 'Enter usage with up to three decimal places.' using errcode = '22023';
      end if;
      select delivered_at into recorded_time from public.op_equipment_lifecycle
        where project_id = target_project_id and id = asset.id;
      insert into public.op_equipment_hires(project_id, asset_id, rate_period, rate_pence, minimum_periods, billing_ends_on,
        agreed_start_at, usage_units, usage_unit, updated_by)
        values (target_project_id, asset.id, payload->>'rate_period', (payload->>'rate_pence')::integer,
          coalesce(nullif(payload->>'minimum_periods','')::integer, 0), payload->>'billing_ends_on',
          coalesce(nullif(payload->>'agreed_start_at','')::timestamptz, recorded_time),
          case when payload->>'rate_period' = 'usage' then measured end,
          case when payload->>'rate_period' = 'usage' then btrim(coalesce(payload->>'usage_unit','')) else '' end, actor)
      on conflict (project_id, asset_id) do update set rate_period = excluded.rate_period, rate_pence = excluded.rate_pence,
        minimum_periods = excluded.minimum_periods, billing_ends_on = excluded.billing_ends_on, agreed_start_at = excluded.agreed_start_at,
        usage_units = excluded.usage_units, usage_unit = excluded.usage_unit, updated_at = clock_timestamp(), updated_by = actor;
    else
      if asset.order_id is not null and not exists (
        select 1 from public.op_invoices invoice where invoice.project_id = target_project_id
          and invoice.id = (payload->>'invoice_id')::uuid and invoice.order_id = asset.order_id
      ) then
        raise exception 'Select an invoice for this equipment’s linked order.' using errcode = '22023';
      end if;
      insert into public.op_equipment_invoice_links(project_id, asset_id, invoice_id, linked_by)
        values (target_project_id, asset.id, (payload->>'invoice_id')::uuid, actor);
    end if;
    target_id := asset.id;
    entity := 'equipment_asset';
  end if;

  if clock_timestamp() >= writable_period_end then
    raise exception 'The project subscription period has ended.' using errcode = '42501';
  end if;
  insert into public.audit_logs(actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
    values (actor, target_company, target_project_id, operation, entity, target_id, '{}'::jsonb);
  return target_id;
end;
$$;
revoke all on function private.write_gate_equipment(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function private.write_gate_equipment(uuid, text, jsonb) to authenticated;

create function public.write_gate_equipment(target_project_id uuid, operation text, payload jsonb)
returns uuid
language sql security invoker set search_path = ''
as $$ select private.write_gate_equipment(target_project_id, operation, payload) $$;
revoke all on function public.write_gate_equipment(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.write_gate_equipment(uuid, text, jsonb) to authenticated;
