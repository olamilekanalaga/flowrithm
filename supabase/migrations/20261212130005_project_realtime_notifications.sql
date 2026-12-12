-- Keep Realtime payloads separate from operational, identity and billing data.
create table public.project_revisions (
  project_id uuid not null references public.projects(id) on delete cascade,
  audience text not null check (audience in ('gate', 'orders', 'routing', 'receipts', 'equipment', 'visitors')),
  revision bigint not null default 1 check (revision > 0),
  primary key (project_id, audience)
);

create table public.project_operational_notices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  audience text not null check (audience in ('gate', 'orders', 'routing', 'receipts', 'equipment', 'visitors')),
  kind text not null check (kind in (
    'delivery_scheduled', 'routing_missing', 'delivery_published', 'routing_changed', 'unexpected_in', 'unexpected_out',
    'receipt_approved', 'unexpected_routing_published', 'equipment_movement', 'equipment_collection_scheduled', 'equipment_collected',
    'hire_registered', 'off_hire_requested', 'off_hire_effective'
  )),
  entity_id uuid not null,
  created_at timestamptz not null default clock_timestamp()
);
create index project_operational_notices_recent on public.project_operational_notices (project_id, created_at desc, id desc);
alter table public.project_revisions enable row level security;
alter table public.project_operational_notices enable row level security;
revoke all on public.project_revisions, public.project_operational_notices from public, anon, authenticated;
grant select on public.project_revisions, public.project_operational_notices to authenticated;

create function private.project_signal_allowed(target_project_id uuid, target_audience text)
returns boolean
language sql stable
set search_path = ''
as $$
  select case target_audience
    when 'gate' then private.ops_read_allowed(target_project_id, 'gate')
    when 'orders' then private.ops_read_allowed(target_project_id, 'orders')
    when 'routing' then private.ops_read_allowed(target_project_id, 'site-management')
    when 'receipts' then private.ops_read_allowed(target_project_id, 'receipts')
    when 'equipment' then private.ops_read_allowed(target_project_id, 'gate')
    when 'visitors' then private.has_project_role(target_project_id,
      array['company_admin','site_manager','supervisor','traffic_marshal']::public.siteflow_role[])
    else false
  end;
$$;
revoke all on function private.project_signal_allowed(uuid, text) from public, anon, authenticated;
grant execute on function private.project_signal_allowed(uuid, text) to authenticated;

create policy project_revisions_read on public.project_revisions
  for select to authenticated using (private.project_signal_allowed(project_id, audience));
create policy project_operational_notices_read on public.project_operational_notices
  for select to authenticated using (private.project_signal_allowed(project_id, audience));

do $$
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime for table public.project_revisions with (publish = 'insert, update');
  elsif not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_revisions'
  ) then
    alter publication supabase_realtime add table public.project_revisions;
  end if;
end;
$$;

create function private.bump_project_revision(target_project_id uuid, target_audience text)
returns void
language sql
set search_path = ''
as $$
  insert into public.project_revisions (project_id, audience)
  values (target_project_id, target_audience)
  on conflict (project_id, audience) do update set revision = project_revisions.revision + 1;
$$;

create function private.add_project_operational_notice(target_project_id uuid, target_audience text, notice_kind text, target_entity_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.project_operational_notices (project_id, audience, kind, entity_id)
  values (target_project_id, target_audience, notice_kind, target_entity_id);
$$;
revoke all on function private.bump_project_revision(uuid, text) from public, anon, authenticated, service_role;
revoke all on function private.add_project_operational_notice(uuid, text, text, uuid) from public, anon, authenticated, service_role;

create function private.notify_project_load()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;

  -- Procurement reads schedule records. The separate routing audience can review them in Site Management.
  perform private.bump_project_revision(new.project_id, 'orders');
  perform private.bump_project_revision(new.project_id, 'routing');
  if tg_op = 'INSERT' and new.approved_at is null then
    perform private.add_project_operational_notice(new.project_id, 'routing', case
      when new.gate is null or new.unloading_location is null or new.marshal_instructions is null then 'routing_missing'
      else 'delivery_scheduled'
    end, new.id);
  end if;

  if new.approved_at is not null then
    perform private.bump_project_revision(new.project_id, 'gate');
    if tg_op = 'INSERT' or old.approved_at is null then
      perform private.add_project_operational_notice(new.project_id, 'gate', 'delivery_published', new.id);
    elsif (old.gate, old.unloading_location, old.marshal_instructions, old.site_contact)
      is distinct from (new.gate, new.unloading_location, new.marshal_instructions, new.site_contact) then
      perform private.add_project_operational_notice(new.project_id, 'gate', 'routing_changed', new.id);
    end if;
  elsif tg_op = 'UPDATE' and old.approved_at is not null then
    perform private.bump_project_revision(new.project_id, 'gate');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_project_load() from public, anon, authenticated, service_role;

create trigger notify_project_load
after insert or update of approved_at, gate, unloading_location, marshal_instructions, site_contact,
  scheduled_date, scheduled_for on public.op_loads
for each row execute function private.notify_project_load();

create function private.notify_project_visit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  perform private.bump_project_revision(new.project_id, 'gate');
  if new.load_id is null then
    if tg_op = 'INSERT' then
      perform private.add_project_operational_notice(new.project_id, 'gate',
        case new.direction when 'outbound' then 'unexpected_out' else 'unexpected_in' end, new.id);
    elsif old.routing_approved_at is null and new.routing_approved_at is not null then
      perform private.add_project_operational_notice(new.project_id, 'gate', 'unexpected_routing_published', new.id);
    end if;
  end if;
  if tg_op = 'UPDATE' and old.departed_at is null and new.departed_at is not null then
    insert into public.project_operational_notices (project_id, audience, kind, entity_id)
    select new.project_id, 'equipment', 'equipment_collected', movement.asset_id
    from public.op_equipment_movements movement
    where movement.project_id = new.project_id and movement.visit_id = new.id and movement.movement = 'collection';
  end if;
  return new;
end;
$$;
revoke all on function private.notify_project_visit() from public, anon, authenticated, service_role;

create trigger notify_project_visit
after insert or update of arrived_at, departed_at, routing_approved_at on public.op_visits
for each row execute function private.notify_project_visit();

create function private.notify_project_receipt()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  perform private.bump_project_revision(new.project_id, 'receipts');
  perform private.add_project_operational_notice(new.project_id, 'receipts', 'receipt_approved', new.id);
  return new;
end;
$$;
revoke all on function private.notify_project_receipt() from public, anon, authenticated, service_role;

create trigger notify_project_receipt after insert on public.op_receipts
for each row execute function private.notify_project_receipt();

create function private.signal_project_order()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    perform private.bump_project_revision(new.project_id, 'orders');
  end if;
  return new;
end;
$$;
revoke all on function private.signal_project_order() from public, anon, authenticated, service_role;

create trigger signal_project_supplier after insert on public.op_suppliers
for each row execute function private.signal_project_order();
create trigger signal_project_order after insert on public.op_orders
for each row execute function private.signal_project_order();
create trigger signal_project_order_item after insert on public.op_order_items
for each row execute function private.signal_project_order();

create function private.notify_project_equipment_asset()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  perform private.bump_project_revision(new.project_id, 'equipment');
  if tg_op = 'INSERT' and new.hired then
    perform private.add_project_operational_notice(new.project_id, 'equipment', 'hire_registered', new.id);
  elsif tg_op = 'UPDATE' and old.off_hired_at is null and new.off_hired_at is not null then
    perform private.add_project_operational_notice(new.project_id, 'equipment', 'off_hire_requested', new.id);
  elsif tg_op = 'UPDATE' and old.off_hire_effective_at is null and new.off_hire_effective_at is not null then
    perform private.add_project_operational_notice(new.project_id, 'equipment', 'off_hire_effective', new.id);
  elsif tg_op = 'UPDATE' and new.expected_collection_date is not null
    and (old.expected_collection_date, old.expected_collection_load_id)
      is distinct from (new.expected_collection_date, new.expected_collection_load_id) then
    perform private.add_project_operational_notice(new.project_id, 'equipment', 'equipment_collection_scheduled', new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_project_equipment_asset() from public, anon, authenticated, service_role;

create trigger notify_project_equipment_asset
after insert or update of off_hired_at, off_hire_effective_at, expected_collection_date, expected_collection_load_id on public.op_equipment_assets
for each row execute function private.notify_project_equipment_asset();

create function private.notify_project_equipment_movement()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  perform private.bump_project_revision(new.project_id, 'equipment');
  perform private.add_project_operational_notice(new.project_id, 'equipment', 'equipment_movement', new.asset_id);
  return new;
end;
$$;
revoke all on function private.notify_project_equipment_movement() from public, anon, authenticated, service_role;

create trigger notify_project_equipment_movement after insert on public.op_equipment_movements
for each row execute function private.notify_project_equipment_movement();

create function private.signal_project_visit_load_link()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and exists (
    select 1 from public.op_visits visit
    where (visit.project_id, visit.id) = (new.project_id, new.visit_id)
      and visit.load_id is distinct from new.load_id
  ) then
    perform private.bump_project_revision(new.project_id, 'gate');
  end if;
  return new;
end;
$$;
revoke all on function private.signal_project_visit_load_link() from public, anon, authenticated, service_role;
create trigger signal_project_visit_load_link after insert on public.op_visit_loads
for each row execute function private.signal_project_visit_load_link();

-- Derive current overdue loads from approved schedules and actual visits. Date-only loads are due through their UTC schedule date.
create function public.project_overdue_deliveries(target_project_id uuid)
returns table (
  id uuid, reference text, scheduled_date date, scheduled_for timestamptz
)
language sql stable security invoker
set search_path = ''
as $$
  select load.id, load.reference, load.scheduled_date, load.scheduled_for
  from public.op_loads load
  where load.project_id = target_project_id
    and load.approved_at is not null
    and coalesce(load.scheduled_for, (load.scheduled_date + 1)::timestamp at time zone 'UTC') < now()
    and not exists (
      select 1 from public.op_visit_loads assignment
      where (assignment.project_id, assignment.load_id) = (load.project_id, load.id)
    )
  order by load.scheduled_date, load.scheduled_for nulls last, load.id
  limit 50;
$$;
revoke all on function public.project_overdue_deliveries(uuid) from public, anon, authenticated, service_role;
grant execute on function public.project_overdue_deliveries(uuid) to authenticated;

create function private.bulk_routing_is_complete(p_project_id uuid, p_load_id uuid)
returns boolean language sql stable set search_path = '' as $$ select false; $$;
revoke all on function private.bulk_routing_is_complete(uuid, uuid) from public, anon, authenticated;
grant execute on function private.bulk_routing_is_complete(uuid, uuid) to authenticated;

-- Current reminders are derived from the source states once, so resolving work clears a reminder.
create function public.project_reminder_counts(target_project_id uuid)
returns table (kind text, total bigint)
language sql stable security invoker
set search_path = ''
as $$
  with current_day as (
    select (now() at time zone 'UTC')::date as today
  ), loads as materialized (
    select load.id, load.project_id, load.approved_at, load.scheduled_date, load.scheduled_for, load.activity_type,
      assignment.visit_id
    from public.op_loads load
    left join public.op_visit_loads assignment on (assignment.project_id, assignment.load_id) = (load.project_id, load.id)
    where load.project_id = target_project_id
  ), unlinked_visits as materialized (
    select visit.purpose, visit.departed_at, visit.routing_approved_at
    from public.op_visits visit
    where visit.project_id = target_project_id and visit.load_id is null
      and not exists (
        select 1 from public.op_visit_loads assignment
        where (assignment.project_id, assignment.visit_id) = (visit.project_id, visit.id)
      )
  ), equipment_pending as materialized (
    select case
      when asset.collection_expected_date < today then 'overdue_collection'
      when asset.collection_expected_date = today then 'collection_today'
      when asset.collection_expected_date = today + 1 then 'collection_tomorrow'
      when asset.off_hired_at is not null and asset.off_hire_effective_at is null then 'awaiting_effective_off_hire'
      when asset.off_hire_effective_at is not null then 'awaiting_collection'
    end as kind
    from public.op_equipment_lifecycle asset, current_day
    where asset.project_id = target_project_id and asset.collected_at is null
      and (asset.off_hired_at is not null or asset.collection_expected_date is not null)
  ), finance as materialized (
    select invoice.has_discrepancy, invoice.outstanding_pence
    from public.finance_invoice_balances(target_project_id) invoice
  ), reminders as (
    select 'routing_due'::text as kind, count(*) as total
    from loads, current_day
    where private.ops_read_allowed(target_project_id, 'site-management')
      and approved_at is null and scheduled_date <= today and not private.bulk_routing_is_complete(project_id, id)
    union all
    select 'routing_tomorrow', count(*)
    from loads, current_day
    where private.ops_read_allowed(target_project_id, 'site-management')
      and approved_at is null and scheduled_date = today + 1 and not private.bulk_routing_is_complete(project_id, id)
    union all
    select 'expected_tomorrow', count(*)
    from loads, current_day
    where approved_at is not null and scheduled_date = today + 1 and visit_id is null
    union all
    select 'overdue_delivery', count(*)
    from loads
    where approved_at is not null and visit_id is null
      and coalesce(scheduled_for, (scheduled_date + 1)::timestamp at time zone 'UTC') < now()
    union all
    select 'unexpected_routing', count(*)
    from unlinked_visits
    where departed_at is null and routing_approved_at is null
    union all
    select 'unlinked_material_visits', count(*)
    from unlinked_visits
    where purpose in ('material-delivery', 'material-collection')
      and (departed_at is not null or routing_approved_at is not null)
      and private.has_project_role(target_project_id,
        array['company_admin','site_manager','traffic_marshal']::public.siteflow_role[])
    union all
    select 'awaiting_receipt', count(*)
    from loads
    where private.ops_read_allowed(target_project_id, 'site-management')
      and activity_type = 'materials' and visit_id is not null
      and not exists (
        select 1 from public.op_receipts receipt
        where (receipt.project_id, receipt.load_id) = (loads.project_id, loads.id)
      )
    union all
    select equipment_pending.kind, count(*)
    from equipment_pending
    where equipment_pending.kind is not null
    group by equipment_pending.kind
    union all
    select 'awaiting_invoice', count(*)
    from public.op_receipts receipt
    where receipt.project_id = target_project_id and receipt.accepted_quantity > 0
      and private.can_read_project_finance(target_project_id)
      and not exists (
        select 1 from public.op_invoices invoice
        where (invoice.project_id, invoice.receipt_id) = (receipt.project_id, receipt.id)
      )
    union all
    select 'invoice_exception', count(*)
    from finance
    where has_discrepancy
    union all
    select 'invoice_payment_due', count(*)
    from finance
    where not has_discrepancy and outstanding_pence::bigint > 0
  )
  select reminders.kind, reminders.total from reminders where reminders.total > 0;
$$;
revoke all on function public.project_reminder_counts(uuid) from public, anon, authenticated, service_role;
grant execute on function public.project_reminder_counts(uuid) to authenticated;
