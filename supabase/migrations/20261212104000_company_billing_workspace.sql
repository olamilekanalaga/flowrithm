alter table public.subscriptions
  add constraint subscriptions_scoped_identity_key unique (id, company_id, project_id);

create table public.billing_review_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  project_id uuid not null,
  subscription_id uuid not null,
  request_type text not null check (request_type in ('renewal', 'cancellation')),
  status text not null default 'pending' check (status in ('pending', 'reviewed')),
  requested_by uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  foreign key (subscription_id, company_id, project_id)
    references public.subscriptions (id, company_id, project_id) on delete restrict,
  check ((status = 'pending' and reviewed_at is null and reviewed_by is null)
    or (status = 'reviewed' and reviewed_at is not null and reviewed_at >= requested_at))
);
create unique index billing_review_requests_pending_project_idx
  on public.billing_review_requests (project_id) where status = 'pending';
create index billing_review_requests_company_idx
  on public.billing_review_requests (company_id, requested_at desc);
create index billing_review_requests_owner_queue_idx
  on public.billing_review_requests (status, requested_at desc);

-- Reserved for verified provider records. This migration grants no write access
-- to request handlers or API roles and creates no records.
create table public.subscription_billing_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  project_id uuid,
  record_type text not null check (record_type in ('payment', 'invoice')),
  provider text not null check (char_length(btrim(provider)) between 1 and 40),
  provider_record_id text not null check (char_length(btrim(provider_record_id)) between 1 and 255),
  reference text check (char_length(btrim(reference)) between 1 and 150),
  status text not null check (
    (record_type = 'payment' and status in ('pending', 'succeeded', 'failed', 'refunded')) or
    (record_type = 'invoice' and status in ('draft', 'open', 'paid', 'void', 'uncollectible'))
  ),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  occurred_at timestamptz not null,
  foreign key (project_id, company_id) references public.projects (id, company_id) on delete restrict,
  unique (provider, record_type, provider_record_id)
);
create index subscription_billing_records_company_type_idx
  on public.subscription_billing_records (company_id, record_type, occurred_at desc);

alter table public.billing_review_requests enable row level security;
alter table public.subscription_billing_records enable row level security;
revoke all on public.billing_review_requests, public.subscription_billing_records from public, anon, authenticated, service_role;
grant select on public.billing_review_requests to authenticated;
grant select (id, company_id, project_id, record_type, reference, status, amount_minor, currency, occurred_at)
  on public.subscription_billing_records to authenticated;

create policy billing_review_requests_read_scope on public.billing_review_requests
  for select to authenticated using (
    private.has_company_role(company_id, array['company_admin']::public.siteflow_role[])
    or (select private.is_platform_owner())
  );
create policy subscription_billing_records_read_scope on public.subscription_billing_records
  for select to authenticated using (
    private.has_company_role(company_id, array['company_admin']::public.siteflow_role[])
    or (select private.is_platform_owner())
  );

create function private.request_company_billing_review(p_company_id uuid, p_project_id uuid, p_request_type text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.workflow_actor();
  subscription public.subscriptions%rowtype;
  pending public.billing_review_requests%rowtype;
  request_id uuid;
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode = '42501';
  end if;
  if p_request_type is null or p_request_type not in ('renewal', 'cancellation') then
    raise exception 'Choose a renewal or cancellation review.' using errcode = '22023';
  end if;

  -- Serialise pending requests and the existing subscription lifecycle for this project.
  perform 1 from public.projects as p
    where p.id = p_project_id and p.company_id = p_company_id and p.status = 'active' for update;
  if not found then
    raise exception 'This project is unavailable for billing review.' using errcode = '42501';
  end if;

  select s.* into subscription from public.subscriptions as s
    where s.project_id = p_project_id and s.company_id = p_company_id for share;
  if not found or subscription.status = 'incomplete' then
    raise exception 'This project has no subscription available for review.' using errcode = '55000';
  end if;

  select r.* into pending from public.billing_review_requests as r
    where r.project_id = p_project_id and r.status = 'pending' for update;
  if found then
    if pending.request_type = p_request_type then
      return pending.id;
    end if;
    raise exception 'A different billing request is already pending for this project.' using errcode = '55000';
  end if;
  if p_request_type = 'cancellation' and (
    subscription.cancel_at_period_end or subscription.status in ('cancelling', 'cancelled', 'expired')
    or subscription.current_period_end <= now()
  ) then
    raise exception 'Cancellation is already scheduled or the subscription period has ended.' using errcode = '55000';
  end if;

  insert into public.billing_review_requests (company_id, project_id, subscription_id, request_type, requested_by)
    values (p_company_id, p_project_id, subscription.id, p_request_type, actor) returning id into request_id;
  insert into public.notifications (company_id, project_id, scope, type, title, body)
    values (p_company_id, p_project_id, 'platform', 'subscription_review_requested',
      case p_request_type when 'renewal' then 'Subscription renewal requested' else 'Subscription cancellation requested' end,
      'A company administrator submitted a billing review request.');
  perform private.workflow_audit(actor, p_company_id, p_project_id, 'billing_review_requested', 'billing_review_request', request_id,
    jsonb_build_object('request_type', p_request_type));
  return request_id;
end;
$$;

create function private.review_company_billing_request(p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.workflow_actor();
  request public.billing_review_requests%rowtype;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform review access is required.' using errcode = '42501';
  end if;
  select r.* into request from public.billing_review_requests as r where r.id = p_request_id for update;
  if not found then
    raise exception 'This billing request is unavailable.' using errcode = '42501';
  end if;
  if request.status = 'pending' then
    update public.billing_review_requests set status = 'reviewed', reviewed_by = actor, reviewed_at = now()
      where id = request.id;
    perform private.workflow_audit(actor, request.company_id, request.project_id,
      'billing_review_completed', 'billing_review_request', request.id, jsonb_build_object('request_type', request.request_type));
  end if;
  return request.id;
end;
$$;

create function public.request_company_billing_review(p_company_id uuid, p_project_id uuid, p_request_type text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.request_company_billing_review(p_company_id, p_project_id, p_request_type);
$$;

create function public.review_company_billing_request(p_request_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.review_company_billing_request(p_request_id);
$$;

create function public.company_monthly_bill(p_company_id uuid)
returns table (currency text, total_minor bigint, project_count bigint)
language sql stable security invoker set search_path = '' as $$
  select s.currency, sum(s.amount_minor), count(*)
  from public.subscriptions as s
  where s.company_id = p_company_id
    and (select private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]))
    and s.provider <> 'demo' and s.status in ('active', 'cancelling')
    and s.current_period_start <= now() and s.current_period_end > now()
  group by s.currency order by s.currency;
$$;

revoke all on function private.request_company_billing_review(uuid, uuid, text),
  public.request_company_billing_review(uuid, uuid, text), private.review_company_billing_request(uuid),
  public.review_company_billing_request(uuid), public.company_monthly_bill(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.request_company_billing_review(uuid, uuid, text),
  public.request_company_billing_review(uuid, uuid, text), private.review_company_billing_request(uuid),
  public.review_company_billing_request(uuid), public.company_monthly_bill(uuid) to authenticated;
