create function public.finance_order_balances(p_project_id uuid default null)
returns table (
  project_id uuid, unit text, ordered_quantity text, accepted_quantity text,
  outstanding_quantity text, outstanding_pence text
)
language sql stable set search_path = ''
as $$
  with balances as (
    select i.project_id, i.unit, i.quantity,
      coalesce(r.accepted, 0) as accepted,
      greatest(i.quantity - coalesce(r.accepted, 0), 0) as outstanding,
      greatest(round(i.quantity * i.unit_rate_pence) - coalesce(r.accepted_value, 0), 0) as value
    from public.op_order_items i
    left join lateral (
      select sum(r.accepted_quantity) as accepted,
        sum(round(r.accepted_quantity * i.unit_rate_pence)) as accepted_value
      from public.op_receipts r
      where (r.project_id, r.item_id) = (i.project_id, i.id) and r.approved_at is not null
    ) r on true
    where private.can_read_project_finance(i.project_id) and (p_project_id is null or i.project_id = p_project_id)
  )
  select b.project_id, b.unit, trunc(sum(b.quantity) * 1000)::text, trunc(sum(b.accepted) * 1000)::text,
    trunc(sum(b.outstanding) * 1000)::text, sum(b.value)::text
  from balances b group by b.project_id, b.unit order by b.project_id, b.unit;
$$;
revoke all on function public.finance_order_balances(uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_order_balances(uuid) to authenticated;

-- A supplier document groups the existing receipt-by-receipt matching records.
-- Older standalone invoice records remain accessible and payable through the existing workflow.
create table public.op_invoice_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  supplier_id uuid not null,
  reference text not null check (char_length(reference) between 1 and 70),
  invoice_date date not null check (isfinite(invoice_date)),
  submission_key uuid not null,
  payload_fingerprint text not null,
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (project_id, id),
  unique (project_id, supplier_id, reference),
  unique (project_id, submission_key),
  foreign key (project_id, supplier_id) references public.op_suppliers(project_id, id)
);

create table public.op_invoice_document_lines (
  project_id uuid not null,
  document_id uuid not null,
  invoice_id uuid not null,
  line_number integer not null check (line_number between 1 and 50),
  asset_id uuid,
  repair_event_id uuid references public.op_equipment_events(id),
  primary key (project_id, document_id, line_number),
  unique (project_id, invoice_id),
  foreign key (project_id, document_id) references public.op_invoice_documents(project_id, id),
  foreign key (project_id, invoice_id) references public.op_invoices(project_id, id),
  foreign key (project_id, asset_id) references public.op_equipment_assets(project_id, id),
  check (repair_event_id is null or asset_id is not null)
);

alter table public.op_invoice_documents enable row level security;
alter table public.op_invoice_document_lines enable row level security;
revoke all on public.op_invoice_documents, public.op_invoice_document_lines from public, anon, authenticated, service_role;
grant select on public.op_invoice_documents, public.op_invoice_document_lines to authenticated;
create policy invoice_document_finance_select on public.op_invoice_documents
  for select to authenticated using (private.can_read_project_finance(project_id));
create policy invoice_document_line_finance_select on public.op_invoice_document_lines
  for select to authenticated using (private.can_read_project_finance(project_id));

create function private.record_invoice_document(
  p_project_id uuid, p_submission_key uuid, p_reference text, p_invoice_date date, p_lines jsonb
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.workflow_actor();
  supplier uuid;
  company uuid;
  doc_id uuid;
  line_id uuid;
  first_receipt uuid;
  entry jsonb;
  receipt public.op_receipts%rowtype;
  purchase_order public.op_orders%rowtype;
  linked_asset uuid;
  repair_event uuid;
  ordinal integer := 0;
  ref text := upper(btrim(p_reference));
  fingerprint text;
begin
  if not private.can_write_project(p_project_id, array['finance']::public.siteflow_role[]) then
    raise exception 'Supplier invoice registration requires active Finance access.' using errcode = '42501';
  end if;
  if p_submission_key is null or coalesce(char_length(ref),0) not between 1 and 70
    or p_invoice_date is null or not isfinite(p_invoice_date)
    or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Enter a supplier invoice reference, date and receipt lines.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception 'Enter between 1 and 50 receipt lines.' using errcode = '22023';
  end if;

  first_receipt := (p_lines->0->>'receipt_id')::uuid;
  select o.supplier_id, project.company_id into supplier, company
  from public.op_receipts r
  join public.op_orders o on (o.project_id,o.id) = (r.project_id,r.order_id)
  join public.projects project on project.id = r.project_id
  where r.project_id = p_project_id and r.id = first_receipt and r.approved_at is not null;
  if not found then
    raise exception 'Select approved receipts from this project.' using errcode = '22023';
  end if;

  fingerprint := md5(jsonb_build_array(ref, p_invoice_date, p_lines)::text);
  insert into public.op_invoice_documents (
    project_id, supplier_id, reference, invoice_date, submission_key, payload_fingerprint, recorded_by
  ) values (p_project_id, supplier, ref, p_invoice_date, p_submission_key, fingerprint, actor)
  on conflict (project_id, submission_key) do nothing
  returning id into doc_id;
  if doc_id is null then
    select d.id into doc_id from public.op_invoice_documents d
    where d.project_id = p_project_id and d.submission_key = p_submission_key
      and d.recorded_by = actor and d.payload_fingerprint = fingerprint;
    if found then
      return doc_id;
    end if;
    raise exception 'This invoice submission already exists.' using errcode = '23505';
  end if;

  for entry in select value from jsonb_array_elements(p_lines) loop
    ordinal := ordinal + 1;
    linked_asset := nullif(entry->>'asset_id','')::uuid;
    repair_event := nullif(entry->>'repair_event_id','')::uuid;
    select * into receipt from public.op_receipts r
    where r.project_id = p_project_id and r.id = (entry->>'receipt_id')::uuid and r.approved_at is not null;
    if not found then
      raise exception 'Select approved receipts from this project.' using errcode = '22023';
    end if;
    select * into strict purchase_order from public.op_orders o
      where o.project_id = p_project_id and o.id = receipt.order_id;
    if purchase_order.supplier_id <> supplier then
      raise exception 'Each invoice document must cover a single supplier.' using errcode = '22023';
    end if;
    if repair_event is not null and (
      purchase_order.activity_type <> 'repair' or not exists (
        select 1 from public.op_equipment_events e
        where e.project_id = p_project_id and e.id = repair_event and e.asset_id = linked_asset
          and e.event_type = 'repair' and (e.visit_id is null or e.visit_id = receipt.visit_id)
      )
    ) then
      raise exception 'Select a repair event for this asset and repair receipt.' using errcode = '22023';
    end if;
    if linked_asset is not null and repair_event is null and not exists (
      select 1 from public.op_equipment_assets a
      where a.project_id = p_project_id and a.id = linked_asset and (a.order_id = receipt.order_id or exists (
        select 1 from public.op_equipment_movements m
        where m.project_id = a.project_id and m.asset_id = a.id and m.visit_id = receipt.visit_id
      ))
    ) then
      raise exception 'Select an asset linked to this receipt or order.' using errcode = '22023';
    end if;

    line_id := private.write_project_operation(p_project_id, 'record_invoice', jsonb_build_object(
      'receipt_id', receipt.id, 'reference', left(ref, 27) || '/' || ordinal || '/' || doc_id,
      'invoice_date', p_invoice_date, 'quantity', entry->>'quantity', 'unit_rate_pence', entry->>'unit_rate_pence'
    ));
    insert into public.op_invoice_document_lines (project_id, document_id, invoice_id, line_number, asset_id, repair_event_id)
    values (p_project_id, doc_id, line_id, ordinal, linked_asset, repair_event);
  end loop;
  perform private.workflow_audit(actor, company, p_project_id, 'invoice_document_recorded', 'invoice_document', doc_id);
  return doc_id;
end;
$$;

create function public.record_invoice_document(
  p_project_id uuid, p_submission_key uuid, p_reference text, p_invoice_date date, p_lines jsonb
)
returns uuid
language sql set search_path = ''
as $$ select private.record_invoice_document(p_project_id, p_submission_key, p_reference, p_invoice_date, p_lines); $$;

revoke all on function public.record_invoice_document(uuid,uuid,text,date,jsonb),
  private.record_invoice_document(uuid,uuid,text,date,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_invoice_document(uuid,uuid,text,date,jsonb),
  private.record_invoice_document(uuid,uuid,text,date,jsonb) to authenticated;

create function public.finance_document_lines(p_project_id uuid, p_document_id uuid)
returns table(
  invoice_id uuid, line_number integer, order_reference text, receipt_reference text, asset_reference text,
  repair_event_id uuid, repair_description text, unit text, quantity text, unit_rate_pence text,
  subtotal_pence text, paid_pence text, outstanding_pence text, has_discrepancy boolean
)
language sql stable set search_path = ''
as $$
  select i.id, line.line_number, purchase_order.reference, receipt.reference, asset.reference,
    event.id, event.description, item.unit, i.quantity::text, i.unit_rate_pence::text,
    i.subtotal_pence::text, coalesce(payments.paid, 0)::text,
    (i.subtotal_pence - coalesce(resolution.credit_pence, 0) - coalesce(payments.paid, 0))::text,
    not i.matched and resolution.id is null
  from public.op_invoice_document_lines line
  join public.op_invoices i on (i.project_id,i.id) = (line.project_id,line.invoice_id)
  join public.op_orders purchase_order on (purchase_order.project_id,purchase_order.id) = (i.project_id,i.order_id)
  join public.op_order_items item on (item.project_id,item.id) = (i.project_id,i.item_id)
  join public.op_receipts receipt on (receipt.project_id,receipt.id) = (i.project_id,i.receipt_id)
  left join public.op_equipment_assets asset on (asset.project_id,asset.id) = (line.project_id,line.asset_id)
  left join public.op_equipment_events event on (event.project_id,event.id) = (line.project_id,line.repair_event_id)
  left join public.op_invoice_resolutions resolution on (resolution.project_id,resolution.invoice_id) = (i.project_id,i.id)
  left join lateral (
    select sum(t.amount_pence) as paid from public.op_invoice_payments t
    where (t.project_id,t.invoice_id) = (i.project_id,i.id)
  ) payments on true
  where line.project_id = p_project_id and line.document_id = p_document_id
    and private.can_read_project_finance(p_project_id)
  order by line.line_number;
$$;
revoke all on function public.finance_document_lines(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_document_lines(uuid,uuid) to authenticated;

-- Apply an external payment to this document's reconciled lines in document order.
-- Generated line keys reuse the same ledger and make a retry safe after a lost response.
create function private.record_invoice_document_payment(
  p_project_id uuid, p_document_id uuid, p_submission_key uuid,
  p_amount_pence bigint, p_paid_on date, p_reference text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.workflow_actor();
  roles public.siteflow_role[] := array['company_admin','finance']::public.siteflow_role[];
  line record;
  remaining bigint := p_amount_pence;
  allocated bigint;
  prior bigint;
  prior_matches boolean;
  ref text := btrim(p_reference);
begin
  if not private.can_write_project(p_project_id, roles) then
    raise exception 'An assigned finance role and an active project subscription are required.' using errcode = '42501';
  end if;
  if p_submission_key is null or p_amount_pence is null or p_amount_pence not between 1 and 999999999999999
    or p_paid_on is null or not isfinite(p_paid_on) or ref is null or char_length(ref) not between 1 and 150 then
    raise exception 'Enter a positive payment amount, a valid date and a payment reference.' using errcode = '22023';
  end if;

  perform 1 from public.projects p
  join public.subscriptions s on (s.project_id,s.company_id) = (p.id,p.company_id)
  where p.id = p_project_id and p.status = 'active' and s.status in ('active','trialing','cancelling')
    and s.current_period_start <= clock_timestamp() and s.current_period_end > clock_timestamp()
  for share of p, s;
  if not found then
    raise exception 'An active project subscription is required.' using errcode = '42501';
  end if;
  perform i.id from public.op_invoices i
  join public.op_invoice_document_lines l on (l.project_id,l.invoice_id) = (i.project_id,i.id)
  where l.project_id = p_project_id and l.document_id = p_document_id order by i.id for update of i;
  if not found then
    raise exception 'The supplier invoice is unavailable in this project.' using errcode = '42501';
  end if;

  select sum(t.amount_pence), bool_and(t.recorded_by = actor and t.paid_on = p_paid_on and t.payment_reference = ref)
    into prior, prior_matches
  from public.op_invoice_document_lines l
  join public.op_invoice_payments t on (t.project_id,t.invoice_id) = (l.project_id,l.invoice_id)
    and t.submission_key = md5('invoice-document/' || p_submission_key || '/' || l.invoice_id)::uuid
  where l.project_id = p_project_id and l.document_id = p_document_id;
  if prior is not null then
    if prior = p_amount_pence and prior_matches then
      return p_document_id;
    end if;
    raise exception 'This payment submission already exists.' using errcode = '23505';
  end if;

  if exists (
    select 1 from public.finance_document_lines(p_project_id,p_document_id) l where l.has_discrepancy
  ) then
    raise exception 'Resolve each discrepancy before recording payment.' using errcode = '22023';
  end if;
  for line in select * from public.finance_document_lines(p_project_id,p_document_id) order by line_number loop
    allocated := least(remaining, line.outstanding_pence::bigint);
    if allocated > 0 then
      perform private.record_invoice_payment(p_project_id, line.invoice_id,
        md5('invoice-document/' || p_submission_key || '/' || line.invoice_id)::uuid, allocated, p_paid_on, ref);
      remaining := remaining - allocated;
    end if;
    exit when remaining = 0;
  end loop;
  if remaining > 0 then
    raise exception 'The payment exceeds the outstanding invoice balance.' using errcode = '22023';
  end if;
  return p_document_id;
end;
$$;

create function public.record_invoice_document_payment(
  p_project_id uuid, p_document_id uuid, p_submission_key uuid,
  p_amount_pence bigint, p_paid_on date, p_reference text
)
returns uuid
language sql set search_path = ''
as $$ select private.record_invoice_document_payment(
  p_project_id, p_document_id, p_submission_key, p_amount_pence, p_paid_on, p_reference
); $$;
revoke all on function public.record_invoice_document_payment(uuid,uuid,uuid,bigint,date,text),
  private.record_invoice_document_payment(uuid,uuid,uuid,bigint,date,text) from public, anon, authenticated, service_role;
grant execute on function public.record_invoice_document_payment(uuid,uuid,uuid,bigint,date,text),
  private.record_invoice_document_payment(uuid,uuid,uuid,bigint,date,text) to authenticated;

create function public.finance_invoice_source_receipts(p_project_id uuid)
returns table(
  id uuid, receipt_reference text, order_reference text, supplier_id uuid, supplier text,
  quantity text, unit text, unit_rate_pence text, activity_type public.order_activity_type
)
language sql stable set search_path = ''
as $$
  select r.id, r.reference, o.reference, s.id, s.name, r.accepted_quantity::text, i.unit, i.unit_rate_pence::text, o.activity_type
  from public.op_receipts r
  join public.op_orders o on (o.project_id,o.id) = (r.project_id,r.order_id)
  join public.op_suppliers s on (s.project_id,s.id) = (o.project_id,o.supplier_id)
  join public.op_order_items i on (i.project_id,i.id) = (r.project_id,r.item_id)
  where r.project_id = p_project_id and r.approved_at is not null
    and private.can_read_project_finance(p_project_id)
    and not exists (
      select 1 from public.op_invoices v where (v.project_id,v.receipt_id) = (r.project_id,r.id)
    )
  order by r.approved_at desc, r.id;
$$;
revoke all on function public.finance_invoice_source_receipts(uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_invoice_source_receipts(uuid) to authenticated;

create function public.finance_legacy_invoice_balances(p_project_id uuid)
returns table(
  id uuid, reference text, invoice_date date, order_reference text, supplier text, matched boolean,
  subtotal_pence text, credit_pence text, paid_pence text, outstanding_pence text, has_discrepancy boolean
)
language sql stable set search_path = ''
as $$
  select v.* from public.finance_invoice_balances(p_project_id) v
  where not exists (
    select 1 from public.op_invoice_document_lines l where l.project_id = p_project_id and l.invoice_id = v.id
  )
  order by v.invoice_date desc, v.id desc;
$$;
revoke all on function public.finance_legacy_invoice_balances(uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_legacy_invoice_balances(uuid) to authenticated;

create function public.finance_active_hire_balances(p_project_id uuid default null)
returns table (
  project_id uuid, asset_id uuid, reference text, equipment_name text,
  started_at timestamptz, rate_period text, estimated_pence text, allocated_pence text, unbilled_estimate_pence text
)
language sql stable set search_path = ''
as $$
  with allocations as (
    select line.project_id, line.asset_id, line.invoice_id
    from public.op_invoice_document_lines line
    where line.asset_id is not null and (p_project_id is null or line.project_id = p_project_id)
    union all
    select link.project_id, link.asset_id, link.invoice_id
    from public.op_equipment_invoice_links link
    where (p_project_id is null or link.project_id = p_project_id)
      and not exists (
        select 1 from public.op_invoice_document_lines line
        where (line.project_id,line.invoice_id) = (link.project_id,link.invoice_id) and line.asset_id is not null
      )
      and not exists (
        select 1 from public.op_equipment_invoice_links other
        where (other.project_id,other.invoice_id) = (link.project_id,link.invoice_id) and other.asset_id <> link.asset_id
      )
  ), billed as (
    select allocation.project_id, allocation.asset_id, sum(i.subtotal_pence - coalesce(r.credit_pence, 0)) as amount
    from allocations allocation
    join public.op_invoices i on (i.project_id,i.id) = (allocation.project_id,allocation.invoice_id)
    join public.op_orders o on (o.project_id,o.id) = (i.project_id,i.order_id) and o.activity_type = 'equipment_hire'
    left join public.op_invoice_resolutions r on (r.project_id,r.invoice_id) = (i.project_id,i.id)
    group by allocation.project_id, allocation.asset_id
  )
  select h.project_id, h.asset_id, h.reference, h.equipment_name, h.started_at, h.rate_period, h.estimated_pence::text,
    coalesce(b.amount,0)::text,
    case when h.estimated_pence is not null then greatest(h.estimated_pence - coalesce(b.amount,0),0)::text end
  from public.op_equipment_hire_estimates h
  left join billed b on (b.project_id,b.asset_id) = (h.project_id,h.asset_id)
  where h.estimate_open and private.can_read_project_finance(h.project_id)
    and (p_project_id is null or h.project_id = p_project_id)
  order by h.project_id, h.asset_id;
$$;
revoke all on function public.finance_active_hire_balances(uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_active_hire_balances(uuid) to authenticated;
