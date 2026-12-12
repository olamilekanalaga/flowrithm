-- One physical visit can fulfil several scheduled PO lines. Each receipt stays with one line.
alter table public.op_receipts
  drop constraint op_receipts_project_id_visit_id_key,
  drop constraint op_receipts_project_id_load_id_visit_id_fkey,
  add constraint op_receipts_visit_load_fkey
    foreign key (project_id, visit_id, load_id) references public.op_visit_loads(project_id, visit_id, load_id);
create index op_receipts_visit_lines on public.op_receipts(project_id, visit_id, load_id);

alter function private.write_project_operation(uuid, text, jsonb) rename to write_project_operation_before_line_receipts;
revoke all on function private.write_project_operation_before_line_receipts(uuid, text, jsonb) from public, anon, authenticated, service_role;

create function private.write_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_company_id uuid;
  writable_period_end timestamptz;
  allowed_roles public.siteflow_role[] := private.ops_write_roles('record_receipt');
  selected_visit_id uuid;
  selected_load_id uuid;
  assigned_loads uuid[];
  load public.op_loads%rowtype;
  receipt_id uuid;
begin
  if operation is distinct from 'record_receipt' then
    return private.write_project_operation_before_line_receipts(target_project_id, operation, payload);
  end if;

  if actor is null or not coalesce(private.can_write_project(target_project_id, allowed_roles), false)
     or not coalesce(private.has_site_management_permission(target_project_id, 'receipts.approve'), false) then
    raise exception 'Receipt approval is not available to the current project role.' using errcode = '42501';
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
    raise exception 'Receipt approval is not available to the current project role.' using errcode = '42501';
  end if;

  select v.id into selected_visit_id from public.op_visits v
    where v.project_id = target_project_id and v.id = (payload->>'visit_id')::uuid for share;
  if not found then
    raise exception 'Select an arrived visit from this project.' using errcode = '22023';
  end if;

  selected_load_id := nullif(payload->>'load_id', '')::uuid;
  if selected_load_id is null then
    select array_agg(assignment.load_id) into assigned_loads from public.op_visit_loads assignment
      where assignment.project_id = target_project_id and assignment.visit_id = selected_visit_id;
    if cardinality(assigned_loads) is distinct from 1 then
      raise exception 'Choose an individual scheduled order line linked to this visit.' using errcode = '22023';
    end if;
    selected_load_id := assigned_loads[1];
  end if;

  -- The visit assignment was authorized at the gate. Later routing revisions do not revoke that source record.
  select l.* into load from public.op_loads l
    join public.op_visit_loads assignment on assignment.project_id = l.project_id and assignment.load_id = l.id
    where l.project_id = target_project_id and l.id = selected_load_id
      and assignment.visit_id = selected_visit_id
    for share of l, assignment;
  if not found then
    raise exception 'Choose an approved order line linked to this visit.' using errcode = '22023';
  end if;

  if exists (
    select 1 from unnest(array['delivered_quantity','accepted_quantity','rejected_quantity']) q(field)
    where (payload->>q.field)::numeric is null or (payload->>q.field)::numeric <> trunc((payload->>q.field)::numeric, 3)
  ) then
    raise exception 'All three quantities are required with at most three decimal places.' using errcode = '22023';
  end if;
  if clock_timestamp() >= writable_period_end or not coalesce(private.has_site_management_permission(target_project_id, 'receipts.approve'), false) then
    raise exception 'Receipt approval is not available to the current project role.' using errcode = '42501';
  end if;

  insert into public.op_receipts (project_id, order_id, item_id, load_id, visit_id, reference, scheduled_quantity,
    delivered_quantity, accepted_quantity, rejected_quantity, damage, evidence_reference, exception_note, approved_by)
  values (target_project_id, load.order_id, load.item_id, load.id, selected_visit_id, upper(btrim(payload->>'reference')), load.quantity,
    (payload->>'delivered_quantity')::numeric, (payload->>'accepted_quantity')::numeric, (payload->>'rejected_quantity')::numeric,
    btrim(coalesce(payload->>'damage', '')), btrim(coalesce(payload->>'evidence_reference', '')),
    btrim(coalesce(payload->>'exception_note', '')), actor)
  returning id into receipt_id;
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values (actor, target_company_id, target_project_id, operation, 'goods_receipt', receipt_id,
    jsonb_build_object('visit_id', selected_visit_id, 'load_id', load.id));
  return receipt_id;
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
