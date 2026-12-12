-- Procurement defines order/schedule details. Site Management publishes routing.
create type public.order_activity_type as enum (
  'materials', 'material_collection', 'equipment_hire', 'equipment_delivery', 'equipment_collection',
  'welfare', 'repair', 'maintenance', 'other_service'
);

alter table public.op_orders add column activity_type public.order_activity_type not null default 'materials';
alter table public.op_loads
  add column activity_type public.order_activity_type not null default 'materials',
  add column scheduled_date date,
  add column driver_name text check (char_length(driver_name) between 1 and 120),
  add column vehicle_registration text check (vehicle_registration ~ '^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$'),
  alter column scheduled_for drop not null,
  alter column gate drop not null,
  alter column unloading_location drop not null,
  alter column marshal_instructions drop not null;

update public.op_loads set scheduled_date = (scheduled_for at time zone 'UTC')::date;
alter table public.op_loads
  alter column scheduled_date set not null,
  add constraint op_loads_scheduled_date_check check (
    isfinite(scheduled_date) and (scheduled_for is null or (scheduled_for at time zone 'UTC')::date = scheduled_date)
  ),
  add constraint op_loads_approved_routing_check check (
    approved_at is null or (gate is not null and unloading_location is not null and marshal_instructions is not null)
  );
create index op_loads_project_scheduled_date on public.op_loads (project_id, scheduled_date, scheduled_for);

create function private.has_active_bulk_routing(target_project_id uuid, target_load_id uuid)
returns boolean language sql stable set search_path = '' as $$ select false; $$;
revoke all on function private.has_active_bulk_routing(uuid, uuid) from public, anon, authenticated;

create table public.op_routing_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  load_id uuid not null,
  version integer not null check (version >= 1),
  gate text not null,
  unloading_location text not null,
  marshal_instructions text not null,
  site_contact text not null,
  published_at timestamptz not null,
  published_by uuid references auth.users(id) on delete set null,
  unique (project_id, load_id, version),
  foreign key (project_id, load_id) references public.op_loads(project_id, id)
);
insert into public.op_routing_versions (project_id, load_id, version, gate, unloading_location, marshal_instructions,
  site_contact, published_at, published_by)
select project_id, id, 1, gate, unloading_location, marshal_instructions, site_contact, approved_at, approved_by
from public.op_loads where approved_at is not null;
alter table public.op_routing_versions enable row level security;
revoke all on public.op_routing_versions from public, anon, authenticated;
grant select on public.op_routing_versions to authenticated;

create or replace function private.ops_read_allowed(target_project_id uuid, resource text)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.can_read_project(target_project_id) and case resource
    when 'orders' then private.has_project_role(target_project_id, array['company_admin','procurement','finance','commercial']::public.siteflow_role[])
    when 'gate' then private.has_project_role(target_project_id, array['company_admin','site_manager','procurement','traffic_marshal','supervisor','finance','commercial']::public.siteflow_role[])
    when 'receipts' then private.has_project_role(target_project_id, array['company_admin','site_manager','procurement','supervisor','finance','commercial']::public.siteflow_role[])
    when 'invoices' then private.has_project_role(target_project_id, array['company_admin','finance','commercial']::public.siteflow_role[])
    when 'site-management' then private.has_project_role(target_project_id, array['company_admin','site_manager','supervisor']::public.siteflow_role[])
    else false
  end
$$;

create policy project_routing_versions_read on public.op_routing_versions for select to authenticated
using (private.ops_read_allowed(project_id, 'site-management'));

alter policy loads_project_read on public.op_loads using (
  private.ops_read_allowed(project_id, 'gate') and (
    approved_at is not null or private.ops_read_allowed(project_id, 'orders') or private.ops_read_allowed(project_id, 'site-management')
  )
);

create or replace function private.ops_write_roles(operation text)
returns public.siteflow_role[]
language sql immutable
set search_path = ''
as $$
  select case
    when operation in ('create_supplier', 'create_order', 'add_order_item', 'schedule_load')
      then array['procurement']::public.siteflow_role[]
    when operation in ('approve_load', 'revise_load_routing', 'record_receipt')
      then array['company_admin', 'site_manager', 'supervisor']::public.siteflow_role[]
    when operation in ('record_arrival','record_departure')
      then array['traffic_marshal']::public.siteflow_role[]
    when operation in ('record_invoice','resolve_invoice')
      then array['finance']::public.siteflow_role[]
  end
$$;

create or replace function public.project_operations_permissions(target_project_id uuid)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'project_readable', private.can_read_project(target_project_id),
    'project_writable', private.can_write_project(target_project_id),
    'orders', private.ops_read_allowed(target_project_id, 'orders'),
    'gate', private.ops_read_allowed(target_project_id, 'gate'),
    'receipts', private.ops_read_allowed(target_project_id, 'receipts'),
    'invoices', private.ops_read_allowed(target_project_id, 'invoices'),
    'site-management', private.ops_read_allowed(target_project_id, 'site-management'),
    'actions', coalesce((
      select jsonb_agg(operation) from unnest(array[
        'create_supplier','create_order','add_order_item','schedule_load','approve_load','revise_load_routing','record_arrival',
        'record_departure','record_receipt','record_invoice','resolve_invoice'
      ]) as allowed(operation)
      where private.can_write_project(target_project_id, private.ops_write_roles(operation))
        and case operation
          when 'approve_load' then private.has_site_management_permission(target_project_id, 'routing.approve')
          when 'revise_load_routing' then private.has_site_management_permission(target_project_id, 'routing.approve')
          when 'record_receipt' then private.has_site_management_permission(target_project_id, 'receipts.approve')
          else true
        end
    ), '[]'::jsonb)
  )
$$;

-- Names only, derived from actors on this project's operations and never from the company directory.
create function private.project_operation_authors(target_project_id uuid)
returns table (user_id uuid, full_name text)
language sql stable security definer
set search_path = ''
as $$
  select person.id, person.full_name from public.profiles person
  where private.ops_read_allowed(target_project_id, 'site-management') and person.id in (
    select created_by from public.op_loads where project_id = target_project_id
    union
    select approved_by from public.op_loads where project_id = target_project_id
    union
    select published_by from public.op_routing_versions where project_id = target_project_id
    union
    select approved_by from public.op_receipts where project_id = target_project_id
  )
$$;
revoke all on function private.project_operation_authors(uuid) from public, anon, authenticated, service_role;
grant execute on function private.project_operation_authors(uuid) to authenticated;

create function public.project_operation_authors(target_project_id uuid)
returns table (user_id uuid, full_name text)
language sql stable security invoker
set search_path = ''
as $$
  select * from private.project_operation_authors(target_project_id)
$$;
revoke all on function public.project_operation_authors(uuid) from public, anon, authenticated, service_role;
grant execute on function public.project_operation_authors(uuid) to authenticated;

alter function private.write_project_operation(uuid, text, jsonb) rename to write_project_operation_before_scheduling;
revoke all on function private.write_project_operation_before_scheduling(uuid, text, jsonb) from public, anon, authenticated, service_role;

create function private.write_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_company_id uuid;
  writable_period_end timestamptz;
  allowed_roles public.siteflow_role[] := private.ops_write_roles(operation);
  new_id uuid;
  item public.op_order_items%rowtype;
  purchase_order public.op_orders%rowtype;
  supplier public.op_suppliers%rowtype;
  load public.op_loads%rowtype;
  committed numeric;
  submitted_quantity numeric;
  arrival_date date;
  order_activity public.order_activity_type;
  route_gate text;
  route_location text;
  route_instructions text;
  route_contact text;
  route_version integer;
  route_published_at timestamptz;
  audit_details jsonb := '{}'::jsonb;
begin
  if operation = 'record_receipt' then
    if not coalesce(private.has_site_management_permission(target_project_id, 'receipts.approve'), false) then
      raise exception 'Receipt approval is not available to the current project role.' using errcode = '42501';
    end if;
    new_id := private.write_project_operation_before_scheduling(target_project_id, operation, payload);
    if not coalesce(private.has_site_management_permission(target_project_id, 'receipts.approve'), false) then
      raise exception 'Receipt approval is not available to the current project role.' using errcode = '42501';
    end if;
    return new_id;
  end if;
  if operation not in ('create_order', 'schedule_load', 'approve_load', 'revise_load_routing') then
    return private.write_project_operation_before_scheduling(target_project_id, operation, payload);
  end if;

  if actor is null or allowed_roles is null or not coalesce(private.can_write_project(target_project_id, allowed_roles), false) then
    raise exception 'This operation is not available to the current project role.' using errcode = '42501';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'An operation payload is required.' using errcode = '22023';
  end if;
  select p.company_id, subscription.current_period_end into target_company_id, writable_period_end
    from public.projects p
    join public.subscriptions subscription on subscription.project_id = p.id and subscription.company_id = p.company_id
    where p.id = target_project_id and p.status = 'active'
      and subscription.status in ('active', 'trialing', 'cancelling')
      and subscription.current_period_start <= clock_timestamp() and subscription.current_period_end > clock_timestamp()
    for share of p, subscription;
  if not found or not private.has_project_role(target_project_id, allowed_roles) then
    raise exception 'This operation is not available to the current project role.' using errcode = '42501';
  end if;
  if operation in ('approve_load', 'revise_load_routing') and not coalesce(private.has_site_management_permission(target_project_id, 'routing.approve'), false) then
    raise exception 'Routing approval is not available to the current project role.' using errcode = '42501';
  end if;

  if operation = 'create_order' then
    order_activity := coalesce(nullif(payload->>'activity_type', ''), 'materials')::public.order_activity_type;
    new_id := private.write_project_operation_before_scheduling(target_project_id, operation, payload);
    update public.op_orders set activity_type = order_activity where project_id = target_project_id and id = new_id;
    return new_id;
  end if;

  if operation = 'schedule_load' then
    select * into item from public.op_order_items
      where project_id = target_project_id and id = (payload->>'item_id')::uuid;
    if not found then
      raise exception 'Select an order item from this project.' using errcode = '22023';
    end if;
    select * into strict purchase_order from public.op_orders
      where project_id = target_project_id and id = item.order_id for update;
    select * into strict supplier from public.op_suppliers
      where project_id = target_project_id and id = purchase_order.supplier_id;
    select coalesce(sum(coalesce(receipts.accepted_quantity, loads.quantity)), 0)
      into committed
      from public.op_loads as loads
      left join public.op_receipts as receipts on receipts.project_id = loads.project_id and receipts.load_id = loads.id
      where loads.project_id = target_project_id and loads.item_id = item.id;
    submitted_quantity := (payload->>'quantity')::numeric;
    if submitted_quantity is null or submitted_quantity <> trunc(submitted_quantity, 3)
       or not (submitted_quantity between 0.001 and item.quantity - committed) then
      raise exception 'The schedule quantity exceeds the outstanding order balance or uses invalid precision.' using errcode = '22023';
    end if;

    if nullif(payload->>'scheduled_for', '') is not null or nullif(payload->>'scheduled_time', '') is not null then
      raise exception 'Expected activities are scheduled by date only.' using errcode = '22023';
    end if;
    arrival_date := nullif(payload->>'scheduled_date', '')::date;
    if arrival_date is null then
      raise exception 'Expected arrival date is required.' using errcode = '22023';
    end if;

    insert into public.op_loads (project_id, order_id, item_id, reference, order_reference, supplier_name, material, unit,
      activity_type, quantity, scheduled_date, driver_name, vehicle_registration, created_by)
    values (target_project_id, purchase_order.id, item.id, upper(btrim(payload->>'reference')), purchase_order.reference,
      supplier.name, item.material, item.unit, purchase_order.activity_type, submitted_quantity, arrival_date,
      nullif(btrim(payload->>'driver_name'), ''), upper(nullif(btrim(payload->>'vehicle_registration'), '')), actor)
    returning id into new_id;
  else
    select * into load from public.op_loads
      where project_id = target_project_id and id = (payload->>'load_id')::uuid
      for update;
    if not found then
      raise exception 'Select a schedule from this project.' using errcode = '22023';
    end if;
    if private.has_active_bulk_routing(target_project_id, load.id) then
      raise exception 'This scheduled line is published through a bulk allocation.' using errcode = '22023';
    end if;

    if payload->>'confirmed' is distinct from 'true' then
      raise exception 'Confirm the routing instructions before publishing them.' using errcode = '22023';
    end if;
    if coalesce(payload->>'expected_routing_version', '') !~ '^[0-9]{1,10}$' then
      raise exception 'Review the current routing version before publishing.' using errcode = '22023';
    end if;
    select coalesce(max(version), 0) into route_version from public.op_routing_versions
      where project_id = target_project_id and load_id = load.id;
    if route_version <> (payload->>'expected_routing_version')::integer
       or (operation = 'approve_load' and load.approved_at is not null)
       or (operation = 'revise_load_routing' and load.approved_at is null) then
      raise exception 'Routing has changed. Review the latest published instructions.' using errcode = '40001';
    end if;
    route_gate := case when payload ? 'gate' then nullif(btrim(payload->>'gate'), '') else load.gate end;
    route_location := case when payload ? 'unloading_location' then nullif(btrim(payload->>'unloading_location'), '') else load.unloading_location end;
    route_instructions := case when payload ? 'marshal_instructions' then nullif(btrim(payload->>'marshal_instructions'), '') else load.marshal_instructions end;
    route_contact := case when payload ? 'site_contact' then coalesce(btrim(payload->>'site_contact'), '') else load.site_contact end;
    if route_gate is null or route_location is null or route_instructions is null then
      raise exception 'Entry gate, unloading location and marshal instructions are required.' using errcode = '22023';
    end if;
    if operation = 'revise_load_routing' and row(route_gate, route_location, route_instructions, route_contact)
      is not distinct from row(load.gate, load.unloading_location, load.marshal_instructions, load.site_contact) then
      raise exception 'Change a routing detail before publishing a revision.' using errcode = '22023';
    end if;
    if not coalesce(private.has_site_management_permission(target_project_id, 'routing.approve'), false) then
      raise exception 'Routing approval is not available to the current project role.' using errcode = '42501';
    end if;
    route_version := route_version + 1;
    audit_details := jsonb_build_object('routing_version', route_version, 'gate_changed', route_gate is distinct from load.gate,
      'location_changed', route_location is distinct from load.unloading_location,
      'instructions_changed', route_instructions is distinct from load.marshal_instructions,
      'site_contact_changed', route_contact is distinct from load.site_contact);
    route_published_at := clock_timestamp();
    insert into public.op_routing_versions (project_id, load_id, version, gate, unloading_location, marshal_instructions,
        site_contact, published_at, published_by)
      values (target_project_id, load.id, route_version, route_gate, route_location, route_instructions, route_contact, route_published_at, actor);
    update public.op_loads
      set gate = route_gate, unloading_location = route_location, marshal_instructions = route_instructions,
          site_contact = route_contact,
          approved_at = route_published_at, approved_by = actor
      where project_id = target_project_id and id = load.id
      returning id into new_id;
  end if;

  if clock_timestamp() >= writable_period_end then
    raise exception 'The project subscription period has ended.' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values (actor, target_company_id, target_project_id, operation, 'delivery_load', new_id, audit_details);
  return new_id;
end;
$$;
revoke all on function private.write_project_operation(uuid, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.write_project_operation(uuid, text, jsonb) to authenticated;

create or replace function public.record_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid
language sql security invoker
set search_path = ''
as $$
  select private.write_project_operation(target_project_id, operation, payload)
$$;
