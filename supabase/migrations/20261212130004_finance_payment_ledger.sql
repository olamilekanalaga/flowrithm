create table public.op_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  invoice_id uuid not null,
  submission_key uuid not null,
  amount_pence bigint not null check (amount_pence between 1 and 999999999999999),
  paid_on date not null check (isfinite(paid_on)),
  payment_reference text not null check (char_length(btrim(payment_reference)) between 1 and 150),
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (project_id, submission_key),
  foreign key (project_id, invoice_id) references public.op_invoices(project_id, id)
);
create index op_invoice_payments_invoice on public.op_invoice_payments(project_id, invoice_id, recorded_at);

create function private.can_read_project_finance(p_project_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select private.has_project_role(p_project_id, array['company_admin', 'finance', 'commercial']::public.siteflow_role[]);
$$;
revoke all on function private.can_read_project_finance(uuid) from public, anon, authenticated, service_role;
grant execute on function private.can_read_project_finance(uuid) to authenticated;

alter table public.op_invoice_payments enable row level security;
revoke all on public.op_invoice_payments from public, anon, authenticated, service_role;
grant select on public.op_invoice_payments to authenticated;
create policy invoice_payment_finance_select on public.op_invoice_payments
  for select to authenticated using (private.can_read_project_finance(project_id));

create function public.finance_project_directory()
returns table(project_id uuid, name text, can_record_payment boolean)
language sql stable set search_path = ''
as $$
  select p.id, p.name, private.can_write_project(p.id, array['company_admin', 'finance']::public.siteflow_role[])
  from public.projects p
  where private.can_read_project_finance(p.id)
  order by p.name, p.id;
$$;

-- Keep values as exact minor units across the JSON boundary. Resolve each receipt
-- or invoice independently so multiple deliveries against one order never multiply its value.
create function public.finance_cost_breakdown(p_project_id uuid default null)
returns table (
  project_id uuid, supplier text, material text, activity_type public.order_activity_type,
  ordered_pence text, received_pence text, invoiced_pence text, paid_pence text,
  outstanding_pence text, discrepancy_pence text, open_discrepancies bigint
)
language sql stable set search_path = ''
as $$
  with scoped_items as materialized (
    select i.project_id, i.id, i.material, i.quantity, i.unit_rate_pence,
      s.name as supplier, o.activity_type
    from public.op_order_items i
    join public.op_orders o on (o.project_id, o.id) = (i.project_id, i.order_id)
    join public.op_suppliers s on (s.project_id, s.id) = (o.project_id, o.supplier_id)
    where (p_project_id is null or i.project_id = p_project_id)
      and private.can_read_project_finance(i.project_id)
  ), receipts as (
    select r.project_id, r.item_id, sum(round(r.accepted_quantity * i.unit_rate_pence)) as received
    from public.op_receipts r
    join scoped_items i on (i.project_id, i.id) = (r.project_id, r.item_id)
    where r.approved_at is not null
    group by r.project_id, r.item_id
  ), invoices as (
    select v.project_id, v.item_id,
      sum(v.subtotal_pence) as invoiced,
      sum(coalesce(p.paid, 0)) as paid,
      sum(v.subtotal_pence - coalesce(x.credit_pence, 0) - coalesce(p.paid, 0)) as outstanding,
      sum(case when not v.matched and x.id is null then abs(v.variance_pence) else 0 end) as discrepancy,
      count(*) filter (where not v.matched and x.id is null) as open_discrepancies
    from public.op_invoices v
    join scoped_items i on (i.project_id, i.id) = (v.project_id, v.item_id)
    left join public.op_invoice_resolutions x on (x.project_id, x.invoice_id) = (v.project_id, v.id)
    left join lateral (
      select sum(t.amount_pence) as paid
      from public.op_invoice_payments t
      where (t.project_id, t.invoice_id) = (v.project_id, v.id)
    ) p on true
    group by v.project_id, v.item_id
  )
  select i.project_id, i.supplier, i.material, i.activity_type,
    sum(round(i.quantity * i.unit_rate_pence))::text,
    coalesce(sum(r.received), 0)::text,
    coalesce(sum(v.invoiced), 0)::text,
    coalesce(sum(v.paid), 0)::text,
    coalesce(sum(v.outstanding), 0)::text,
    coalesce(sum(v.discrepancy), 0)::text,
    coalesce(sum(v.open_discrepancies), 0)::bigint
  from scoped_items i
  left join receipts r on (r.project_id, r.item_id) = (i.project_id, i.id)
  left join invoices v on (v.project_id, v.item_id) = (i.project_id, i.id)
  group by i.project_id, i.supplier, i.material, i.activity_type
  order by i.project_id, i.supplier, i.material, i.activity_type;
$$;

create function public.finance_invoice_balances(p_project_id uuid, p_invoice_id uuid default null)
returns table (
  id uuid, reference text, invoice_date date, order_reference text, supplier text, matched boolean,
  subtotal_pence text, credit_pence text, paid_pence text, outstanding_pence text, has_discrepancy boolean
)
language sql stable set search_path = ''
as $$
  select v.id, v.reference, v.invoice_date, o.reference, s.name, v.matched,
    v.subtotal_pence::text, coalesce(x.credit_pence, 0)::text, coalesce(t.paid, 0)::text,
    (v.subtotal_pence - coalesce(x.credit_pence, 0) - coalesce(t.paid, 0))::text,
    (not v.matched and x.id is null)
  from public.op_invoices v
  join public.op_orders o on (o.project_id, o.id) = (v.project_id, v.order_id)
  join public.op_suppliers s on (s.project_id, s.id) = (o.project_id, o.supplier_id)
  left join public.op_invoice_resolutions x on (x.project_id, x.invoice_id) = (v.project_id, v.id)
  left join lateral (
    select sum(p.amount_pence) as paid
    from public.op_invoice_payments p
    where (p.project_id, p.invoice_id) = (v.project_id, v.id)
  ) t on true
  where private.can_read_project_finance(p_project_id) and v.project_id = p_project_id
    and (p_invoice_id is null or v.id = p_invoice_id)
  order by v.invoice_date desc, v.id desc;
$$;

create function private.record_invoice_payment(
  p_project_id uuid, p_invoice_id uuid, p_submission_key uuid,
  p_amount_pence bigint, p_paid_on date, p_payment_reference text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := private.workflow_actor();
  allowed_roles public.siteflow_role[] := array['company_admin', 'finance']::public.siteflow_role[];
  company uuid;
  entitlement public.subscriptions%rowtype;
  invoice public.op_invoices%rowtype;
  existing public.op_invoice_payments%rowtype;
  credit bigint;
  total_paid bigint;
  new_id uuid;
  reference text := btrim(p_payment_reference);
begin
  if not private.can_write_project(p_project_id, allowed_roles) then
    raise exception 'An assigned finance role and an active project subscription are required.' using errcode = '42501';
  end if;

  select p.company_id into company from public.projects p
  where p.id = p_project_id and p.status = 'active' for share;
  select * into entitlement from public.subscriptions s
  where s.project_id = p_project_id and s.company_id = company for share;
  if not found or entitlement.status not in ('active', 'trialing', 'cancelling')
    or entitlement.current_period_start is null or entitlement.current_period_end is null
    or entitlement.current_period_start > clock_timestamp()
    or entitlement.current_period_end <= clock_timestamp()
    or not private.has_project_role(p_project_id, allowed_roles) then
    raise exception 'An assigned finance role and an active project subscription are required.' using errcode = '42501';
  end if;

  if p_submission_key is null or p_amount_pence is null or p_amount_pence not between 1 and 999999999999999
    or p_paid_on is null or not isfinite(p_paid_on)
    or p_paid_on > (clock_timestamp() at time zone 'Europe/London')::date
    or reference is null or char_length(reference) not between 1 and 150 then
    raise exception 'Enter a positive payment amount, a valid date and a payment reference.' using errcode = '22023';
  end if;

  -- Serialise payment records with matching and variance resolution for this invoice.
  select * into invoice from public.op_invoices i
  where i.project_id = p_project_id and i.id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice is unavailable in this project.' using errcode = '42501';
  end if;
  select * into existing from public.op_invoice_payments t
  where t.project_id = p_project_id and t.submission_key = p_submission_key;
  if found then
    if existing.invoice_id = p_invoice_id and existing.amount_pence = p_amount_pence
      and existing.paid_on = p_paid_on and existing.payment_reference = reference
      and existing.recorded_by = actor then
      return existing.id;
    end if;
    raise exception 'This payment submission already exists.' using errcode = '23505';
  end if;

  select r.credit_pence into credit from public.op_invoice_resolutions r
  where r.project_id = p_project_id and r.invoice_id = p_invoice_id;
  if not invoice.matched and not found then
    raise exception 'Resolve the discrepancy before recording payment.' using errcode = '22023';
  end if;

  select coalesce(sum(t.amount_pence), 0) into total_paid from public.op_invoice_payments t
  where t.project_id = p_project_id and t.invoice_id = p_invoice_id;
  if p_amount_pence > invoice.subtotal_pence - coalesce(credit, 0) - total_paid then
    raise exception 'The payment exceeds the outstanding invoice balance.' using errcode = '22023';
  end if;

  if clock_timestamp() >= entitlement.current_period_end
    or not private.has_project_role(p_project_id, allowed_roles) then
    raise exception 'An assigned finance role and an active project subscription are required.' using errcode = '42501';
  end if;
  insert into public.op_invoice_payments (
    project_id, invoice_id, submission_key, amount_pence, paid_on, payment_reference, recorded_by
  ) values (
    p_project_id, p_invoice_id, p_submission_key, p_amount_pence, p_paid_on, reference, actor
  ) returning id into new_id;

  perform private.workflow_audit(actor, company, p_project_id, 'invoice_payment_recorded', 'invoice_payment',
    new_id, jsonb_build_object('invoice_id', p_invoice_id));
  return new_id;
end;
$$;

create function public.record_invoice_payment(
  p_project_id uuid, p_invoice_id uuid, p_submission_key uuid,
  p_amount_pence bigint, p_paid_on date, p_payment_reference text
)
returns uuid
language sql set search_path = ''
as $$
  select private.record_invoice_payment(
    p_project_id, p_invoice_id, p_submission_key, p_amount_pence, p_paid_on, p_payment_reference
  );
$$;

revoke all on function public.finance_project_directory(), public.finance_cost_breakdown(uuid),
  public.finance_invoice_balances(uuid, uuid),
  public.record_invoice_payment(uuid, uuid, uuid, bigint, date, text),
  private.record_invoice_payment(uuid, uuid, uuid, bigint, date, text)
from public, anon, authenticated, service_role;
grant execute on function public.finance_project_directory(), public.finance_cost_breakdown(uuid),
  public.finance_invoice_balances(uuid, uuid),
  public.record_invoice_payment(uuid, uuid, uuid, bigint, date, text),
  private.record_invoice_payment(uuid, uuid, uuid, bigint, date, text)
to authenticated;
