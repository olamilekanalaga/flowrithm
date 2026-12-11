-- Operational identifiers are immutable and every relationship carries project scope.
create table public.op_suppliers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  name text not null check (char_length(btrim(name)) between 1 and 150),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, id)
);
create unique index op_suppliers_project_name on public.op_suppliers(project_id, lower(name));

create table public.op_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  supplier_id uuid not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 70),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, id),
  unique (project_id, reference),
  foreign key (project_id, supplier_id) references public.op_suppliers(project_id, id)
);

create table public.op_order_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  order_id uuid not null,
  material text not null check (char_length(btrim(material)) between 1 and 150),
  specification text not null default '' check (char_length(specification) <= 2000),
  quantity numeric(12,3) not null check (quantity between 0.001 and 9999999.999),
  unit text not null check (char_length(btrim(unit)) between 1 and 30),
  unit_rate_pence integer not null check (unit_rate_pence between 0 and 100000000),
  unique (project_id, id),
  unique (project_id, order_id, id),
  foreign key (project_id, order_id) references public.op_orders(project_id, id)
);

create table public.op_loads (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  order_id uuid not null,
  item_id uuid not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 70),
  order_reference text not null,
  supplier_name text not null,
  material text not null,
  unit text not null,
  quantity numeric(12,3) not null check (quantity between 0.001 and 9999999.999),
  scheduled_for timestamptz not null check (isfinite(scheduled_for)),
  gate text not null check (char_length(btrim(gate)) between 1 and 150),
  unloading_location text not null check (char_length(btrim(unloading_location)) between 1 and 250),
  marshal_instructions text not null check (char_length(btrim(marshal_instructions)) between 1 and 2000),
  site_contact text not null default '' check (char_length(site_contact) <= 150),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  unique (project_id, id),
  unique (project_id, reference),
  unique (project_id, order_id, item_id, id),
  foreign key (project_id, order_id, item_id) references public.op_order_items(project_id, order_id, id)
);
create index op_loads_project_schedule on public.op_loads(project_id, scheduled_for, id);

create table public.op_visits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  load_id uuid,
  vehicle_plate text not null check (vehicle_plate ~ '^[A-Z0-9][A-Z0-9 -]{0,14}[A-Z0-9]$'),
  purpose text not null check (purpose in (
    'material-delivery', 'material-collection', 'plant-delivery', 'plant-collection', 'service'
  )),
  gate text not null check (char_length(btrim(gate)) between 1 and 150),
  notes text not null default '' check (char_length(notes) <= 2000),
  arrived_at timestamptz not null default clock_timestamp(),
  departed_at timestamptz check (departed_at >= arrived_at),
  recorded_by uuid references auth.users(id) on delete set null,
  departure_recorded_by uuid references auth.users(id) on delete set null,
  unique (project_id, id),
  unique (project_id, load_id),
  unique (project_id, load_id, id),
  foreign key (project_id, load_id) references public.op_loads(project_id, id),
  check (load_id is null or purpose = 'material-delivery')
);
create unique index op_visits_open_plate on public.op_visits(project_id, (replace(replace(vehicle_plate, ' ', ''), '-', '')))
  where departed_at is null;
create index op_visits_project_arrival on public.op_visits(project_id, arrived_at, id);

create table public.op_receipts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  order_id uuid not null,
  item_id uuid not null,
  load_id uuid not null,
  visit_id uuid not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 70),
  scheduled_quantity numeric(12,3) not null check (scheduled_quantity between 0.001 and 9999999.999),
  delivered_quantity numeric(12,3) not null check (delivered_quantity between 0 and 9999999.999),
  accepted_quantity numeric(12,3) not null check (accepted_quantity between 0 and scheduled_quantity),
  rejected_quantity numeric(12,3) not null check (rejected_quantity between 0 and 9999999.999),
  shortage_quantity numeric(12,3) generated always as (greatest(scheduled_quantity - delivered_quantity, 0)) stored,
  damage text not null default '' check (char_length(damage) <= 2000),
  evidence_reference text not null default '' check (char_length(evidence_reference) <= 250),
  exception_note text not null default '' check (char_length(exception_note) <= 2000),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default clock_timestamp(),
  unique (project_id, id),
  unique (project_id, reference),
  unique (project_id, load_id),
  unique (project_id, visit_id),
  unique (project_id, order_id, item_id, id),
  foreign key (project_id, order_id, item_id, load_id) references public.op_loads(project_id, order_id, item_id, id),
  foreign key (project_id, load_id, visit_id) references public.op_visits(project_id, load_id, id),
  check (accepted_quantity + rejected_quantity = delivered_quantity),
  check ((delivered_quantity = scheduled_quantity and rejected_quantity = 0 and damage = '')
    or char_length(btrim(exception_note)) > 0)
);

create table public.op_invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  order_id uuid not null,
  item_id uuid not null,
  receipt_id uuid not null,
  reference text not null check (char_length(btrim(reference)) between 1 and 70),
  invoice_date date not null check (isfinite(invoice_date)),
  quantity numeric(12,3) not null check (quantity between 0.001 and 9999999.999),
  unit_rate_pence integer not null check (unit_rate_pence between 0 and 100000000),
  accepted_quantity numeric(12,3) not null check (accepted_quantity between 0 and 9999999.999),
  ordered_unit_rate_pence integer not null check (ordered_unit_rate_pence between 0 and 100000000),
  subtotal_pence bigint generated always as (round(quantity * unit_rate_pence)::bigint) stored,
  accepted_value_pence bigint generated always as (round(accepted_quantity * ordered_unit_rate_pence)::bigint) stored,
  variance_pence bigint generated always as
    (round(quantity * unit_rate_pence)::bigint - round(accepted_quantity * ordered_unit_rate_pence)::bigint) stored,
  matched boolean generated always as
    (quantity = accepted_quantity and unit_rate_pence = ordered_unit_rate_pence) stored,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (project_id, id),
  unique (project_id, reference),
  unique (project_id, receipt_id),
  foreign key (project_id, order_id, item_id, receipt_id) references public.op_receipts(project_id, order_id, item_id, id)
);

create table public.op_invoice_resolutions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  invoice_id uuid not null,
  decision text not null check (decision in ('supplier_credit', 'accepted_variance')),
  credit_pence bigint not null check (credit_pence between 0 and 999999999999999),
  details text not null check (char_length(btrim(details)) between 1 and 2000),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz not null default clock_timestamp(),
  unique (project_id, id),
  unique (project_id, invoice_id),
  foreign key (project_id, invoice_id) references public.op_invoices(project_id, id),
  check ((decision = 'supplier_credit' and credit_pence > 0) or (decision = 'accepted_variance' and credit_pence = 0))
);

create function private.ops_read_allowed(target_project_id uuid, resource text)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.can_read_project(target_project_id) and coalesce(
    private.has_project_role(target_project_id, case resource
      when 'orders' then array['company_admin','site_manager','procurement','finance','commercial']::public.siteflow_role[]
      when 'gate' then array['company_admin','site_manager','procurement','traffic_marshal','supervisor','finance','commercial']::public.siteflow_role[]
      when 'receipts' then array['company_admin','site_manager','procurement','supervisor','finance','commercial']::public.siteflow_role[]
      when 'invoices' then array['company_admin','site_manager','finance','commercial']::public.siteflow_role[]
    end), false
  ) and resource in ('orders', 'gate', 'receipts', 'invoices')
$$;
revoke all on function private.ops_read_allowed(uuid, text) from public, anon, authenticated;
grant execute on function private.ops_read_allowed(uuid, text) to authenticated;

alter table public.op_suppliers enable row level security;
alter table public.op_orders enable row level security;
alter table public.op_order_items enable row level security;
alter table public.op_loads enable row level security;
alter table public.op_visits enable row level security;
alter table public.op_receipts enable row level security;
alter table public.op_invoices enable row level security;
alter table public.op_invoice_resolutions enable row level security;

revoke all on public.op_suppliers, public.op_orders, public.op_order_items, public.op_loads, public.op_visits,
  public.op_receipts, public.op_invoices, public.op_invoice_resolutions from public, anon, authenticated;
grant select on public.op_suppliers, public.op_orders, public.op_order_items, public.op_loads, public.op_visits,
  public.op_receipts, public.op_invoices, public.op_invoice_resolutions to authenticated;

create policy suppliers_project_read on public.op_suppliers for select to authenticated using (private.ops_read_allowed(project_id, 'orders'));
create policy orders_project_read on public.op_orders for select to authenticated using (private.ops_read_allowed(project_id, 'orders'));
create policy order_items_project_read on public.op_order_items for select to authenticated using (private.ops_read_allowed(project_id, 'orders'));
create policy loads_project_read on public.op_loads for select to authenticated using (
  private.ops_read_allowed(project_id, 'gate') and (
    approved_at is not null or private.ops_read_allowed(project_id, 'orders')
  )
);
create policy visits_project_read on public.op_visits for select to authenticated using (private.ops_read_allowed(project_id, 'gate'));
create policy receipts_project_read on public.op_receipts for select to authenticated using (private.ops_read_allowed(project_id, 'receipts'));
create policy invoices_project_read on public.op_invoices for select to authenticated using (private.ops_read_allowed(project_id, 'invoices'));
create policy resolutions_project_read on public.op_invoice_resolutions for select to authenticated using (private.ops_read_allowed(project_id, 'invoices'));

create function private.ops_write_roles(operation text)
returns public.siteflow_role[]
language sql immutable
set search_path = ''
as $$
  select case
    when operation in ('create_supplier', 'create_order', 'add_order_item', 'schedule_load')
      then array['procurement']::public.siteflow_role[]
    when operation = 'approve_load'
      then array['company_admin', 'site_manager']::public.siteflow_role[]
    when operation in ('record_arrival','record_departure')
      then array['traffic_marshal']::public.siteflow_role[]
    when operation = 'record_receipt'
      then array['supervisor']::public.siteflow_role[]
    when operation in ('record_invoice','resolve_invoice')
      then array['finance']::public.siteflow_role[]
  end
$$;
revoke all on function private.ops_write_roles(text) from public, anon, authenticated;
grant execute on function private.ops_write_roles(text) to authenticated;

create function public.project_operations_permissions(target_project_id uuid)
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
    'actions', coalesce((
      select jsonb_agg(operation) from unnest(array[
        'create_supplier','create_order','add_order_item','schedule_load','approve_load','record_arrival',
        'record_departure','record_receipt','record_invoice','resolve_invoice'
      ]) as allowed(operation)
      where private.can_write_project(target_project_id, private.ops_write_roles(operation))
    ), '[]'::jsonb)
  )
$$;
revoke all on function public.project_operations_permissions(uuid) from public, anon, authenticated;
grant execute on function public.project_operations_permissions(uuid) to authenticated;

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
  audit_entity text;
  supplier public.op_suppliers%rowtype;
  purchase_order public.op_orders%rowtype;
  item public.op_order_items%rowtype;
  load public.op_loads%rowtype;
  visit public.op_visits%rowtype;
  receipt public.op_receipts%rowtype;
  invoice public.op_invoices%rowtype;
  committed numeric;
  submitted_quantity numeric;
  selected_id uuid;
  decision text;
  submitted_credit bigint;
begin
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

  if operation = 'create_supplier' then
    insert into public.op_suppliers (project_id, name, created_by)
    values (target_project_id, btrim(payload->>'name'), actor) returning id into new_id;
    audit_entity := 'supplier';

  elsif operation in ('create_order', 'add_order_item') then
    if operation = 'create_order' then
      select * into supplier from public.op_suppliers
        where project_id = target_project_id and id = (payload->>'supplier_id')::uuid;
      if not found then
        raise exception 'Select a supplier from this project.' using errcode = '22023';
      end if;
      insert into public.op_orders (project_id, supplier_id, reference, created_by)
      values (target_project_id, supplier.id, upper(btrim(payload->>'reference')), actor)
      returning * into purchase_order;
    else
      select * into purchase_order from public.op_orders
        where project_id = target_project_id and id = (payload->>'order_id')::uuid
        for update;
      if not found then
        raise exception 'Select an order from this project.' using errcode = '22023';
      end if;
      if exists (select 1 from public.op_loads where project_id = target_project_id and order_id = purchase_order.id) then
        raise exception 'Order items cannot be added after loads are scheduled.' using errcode = '22023';
      end if;
    end if;
    submitted_quantity := (payload->>'quantity')::numeric;
    if submitted_quantity is null or submitted_quantity <> trunc(submitted_quantity, 3) then
      raise exception 'Quantity must have at most three decimal places.' using errcode = '22023';
    end if;
    insert into public.op_order_items (project_id, order_id, material, specification, quantity, unit, unit_rate_pence)
    values (target_project_id, purchase_order.id, btrim(payload->>'material'), btrim(coalesce(payload->>'specification', '')),
      submitted_quantity, btrim(payload->>'unit'), (payload->>'unit_rate_pence')::integer)
    returning id into new_id;
    if operation = 'create_order' then new_id := purchase_order.id; end if;
    if operation = 'create_order' then audit_entity := 'purchase_order'; else audit_entity := 'purchase_order_item'; end if;

  elsif operation = 'schedule_load' then
    select * into item from public.op_order_items
      where project_id = target_project_id and id = (payload->>'item_id')::uuid;
    if not found then
      raise exception 'Select an order item from this project.' using errcode = '22023';
    end if;
    -- The order lock also serialises adding items and scheduling the first load.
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
      raise exception 'The load quantity exceeds the outstanding order balance or uses invalid precision.' using errcode = '22023';
    end if;
    insert into public.op_loads (project_id, order_id, item_id, reference, order_reference, supplier_name, material, unit,
      quantity, scheduled_for, gate, unloading_location, marshal_instructions, site_contact, created_by)
    values (target_project_id, purchase_order.id, item.id, upper(btrim(payload->>'reference')), purchase_order.reference,
      supplier.name, item.material, item.unit, submitted_quantity, (payload->>'scheduled_for')::timestamptz,
      btrim(payload->>'gate'), btrim(payload->>'unloading_location'), btrim(payload->>'marshal_instructions'),
      btrim(coalesce(payload->>'site_contact', '')), actor)
    returning id into new_id;
    audit_entity := 'delivery_load';

  elsif operation = 'approve_load' then
    update public.op_loads set approved_at = clock_timestamp(), approved_by = actor
      where project_id = target_project_id and id = (payload->>'load_id')::uuid and approved_at is null returning id into new_id;
    if not found then
      raise exception 'Select an unapproved load from this project.' using errcode = '22023';
    end if;
    audit_entity := 'delivery_load';

  elsif operation = 'record_arrival' then
    selected_id := nullif(payload->>'load_id', '')::uuid;
    if selected_id is not null then
      select * into load from public.op_loads where project_id = target_project_id and id = selected_id and approved_at is not null for share;
      if not found then
        raise exception 'Select an approved load from this project.' using errcode = '22023';
      end if;
    end if;
    insert into public.op_visits (project_id, load_id, vehicle_plate, purpose, gate, notes, recorded_by)
    values (target_project_id, selected_id, upper(btrim(payload->>'vehicle_plate')),
      case when selected_id is null then payload->>'purpose' else 'material-delivery' end,
      case when selected_id is null then btrim(payload->>'gate') else load.gate end,
      btrim(coalesce(payload->>'notes', '')), actor)
    returning id into new_id;
    audit_entity := 'vehicle_visit';

  elsif operation = 'record_departure' then
    update public.op_visits set departed_at = clock_timestamp(), departure_recorded_by = actor
      where project_id = target_project_id and id = (payload->>'visit_id')::uuid and departed_at is null returning id into new_id;
    if not found then
      raise exception 'Select a vehicle currently on this project.' using errcode = '22023';
    end if;
    audit_entity := 'vehicle_visit';

  elsif operation = 'record_receipt' then
    select * into visit from public.op_visits
      where project_id = target_project_id and id = (payload->>'visit_id')::uuid and load_id is not null;
    if not found then
      raise exception 'Select an arrived scheduled load from this project.' using errcode = '22023';
    end if;
    select * into strict load from public.op_loads where project_id = target_project_id and id = visit.load_id;
    if exists (
      select 1 from unnest(array['delivered_quantity','accepted_quantity','rejected_quantity']) q(field)
      where (payload->>q.field)::numeric is null or (payload->>q.field)::numeric <> trunc((payload->>q.field)::numeric, 3)
    ) then
      raise exception 'All three quantities are required with at most three decimal places.' using errcode = '22023';
    end if;
    insert into public.op_receipts (project_id, order_id, item_id, load_id, visit_id, reference, scheduled_quantity,
      delivered_quantity, accepted_quantity, rejected_quantity, damage, evidence_reference, exception_note, approved_by)
    values (target_project_id, load.order_id, load.item_id, load.id, visit.id, upper(btrim(payload->>'reference')), load.quantity,
      (payload->>'delivered_quantity')::numeric, (payload->>'accepted_quantity')::numeric, (payload->>'rejected_quantity')::numeric,
      btrim(coalesce(payload->>'damage', '')), btrim(coalesce(payload->>'evidence_reference', '')),
      btrim(coalesce(payload->>'exception_note', '')), actor)
    returning id into new_id;
    audit_entity := 'goods_receipt';

  elsif operation = 'record_invoice' then
    select * into receipt from public.op_receipts
      where project_id = target_project_id and id = (payload->>'receipt_id')::uuid;
    if not found then
      raise exception 'Select an approved receipt from this project.' using errcode = '22023';
    end if;
    select * into strict item from public.op_order_items where project_id = target_project_id and id = receipt.item_id;
    submitted_quantity := (payload->>'quantity')::numeric;
    if submitted_quantity is null or submitted_quantity <> trunc(submitted_quantity, 3) then
      raise exception 'Invoice quantity must have at most three decimal places.' using errcode = '22023';
    end if;
    insert into public.op_invoices (project_id, order_id, item_id, receipt_id, reference, invoice_date, quantity, unit_rate_pence,
      accepted_quantity, ordered_unit_rate_pence, recorded_by)
    values (target_project_id, receipt.order_id, receipt.item_id, receipt.id, upper(btrim(payload->>'reference')),
      (payload->>'invoice_date')::date, submitted_quantity, (payload->>'unit_rate_pence')::integer,
      receipt.accepted_quantity, item.unit_rate_pence, actor)
    returning id into new_id;
    audit_entity := 'invoice';

  elsif operation = 'resolve_invoice' then
    select * into invoice from public.op_invoices
      where project_id = target_project_id and id = (payload->>'invoice_id')::uuid and not matched for update;
    if not found then
      raise exception 'Select an unmatched invoice from this project.' using errcode = '22023';
    end if;
    decision := payload->>'decision';
    submitted_credit := coalesce((payload->>'credit_pence')::bigint, 0);
    if decision = 'supplier_credit' and (invoice.variance_pence <= 0 or submitted_credit <> invoice.variance_pence) then
      raise exception 'The supplier credit must equal the positive discrepancy.' using errcode = '22023';
    end if;
    insert into public.op_invoice_resolutions (project_id, invoice_id, decision, credit_pence, details, resolved_by)
    values (target_project_id, invoice.id, decision, submitted_credit, btrim(payload->>'details'), actor)
    returning id into new_id;
    audit_entity := 'invoice_resolution';
  else
    raise exception 'Unknown operation.' using errcode = '22023';
  end if;

  if clock_timestamp() >= writable_period_end then
    raise exception 'The project subscription period has ended.' using errcode = '42501';
  end if;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values (actor, target_company_id, target_project_id, operation, audit_entity, new_id, '{}'::jsonb);
  return new_id;
end;
$$;
revoke all on function private.write_project_operation(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function private.write_project_operation(uuid, text, jsonb) to authenticated;

create function public.record_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid
language sql security invoker
set search_path = ''
as $$
  select private.write_project_operation(target_project_id, operation, payload)
$$;
revoke all on function public.record_project_operation(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_project_operation(uuid, text, jsonb) to authenticated;
