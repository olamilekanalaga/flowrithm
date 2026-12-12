-- Monetary billing and the legacy message allowance share usage identities, but never balances.
alter table private.ai_usage_pools
  add column billing_scheme text not null default 'allowance'
    check (billing_scheme in ('allowance','wallet')),
  add check (billing_scheme <> 'wallet' or project_id is null);
create unique index ai_company_wallet_pool on private.ai_usage_pools(company_id) where billing_scheme='wallet';

create table private.ai_wallet_rates (
  id uuid primary key default gen_random_uuid(),
  effective_at timestamptz not null unique check (isfinite(effective_at)),
  credits_per_gbp integer not null check (credits_per_gbp between 1 and 10000),
  package_minor integer not null check (package_minor between 1 and 1000000),
  markup_bps integer not null check (markup_bps between 0 and 100000),
  low_balance_bps integer not null check (low_balance_bps between 1 and 10000),
  critical_balance_bps integer not null check (critical_balance_bps > 0 and critical_balance_bps < low_balance_bps),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references auth.users(id) on delete set null
);
insert into private.ai_wallet_rates(effective_at,credits_per_gbp,package_minor,markup_bps,low_balance_bps,critical_balance_bps)
values ('2000-01-01T00:00:00Z',100,2500,10000,2000,500);

create table private.ai_wallet_controls (
  company_id uuid not null references public.companies(id),
  role public.siteflow_role,
  user_id uuid references auth.users(id) on delete cascade,
  enabled boolean not null,
  daily_limit_gbp_micros bigint check (daily_limit_gbp_micros between 1 and 1000000000000),
  monthly_limit_gbp_micros bigint check (monthly_limit_gbp_micros between 1 and 1000000000000),
  request_limit_gbp_micros bigint check (request_limit_gbp_micros between 1 and 1000000000000),
  allowed_models text[],
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references auth.users(id) on delete set null,
  check (role is null or user_id is null),
  unique nulls not distinct (company_id,role,user_id)
);

create table private.ai_wallet_payg_periods (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  verified_setup_reference text not null unique check (char_length(verified_setup_reference) between 1 and 255),
  approved_by uuid references auth.users(id) on delete set null,
  limit_gbp_micros bigint not null check (limit_gbp_micros between 1 and 1000000000000),
  starts_at timestamptz not null check (isfinite(starts_at)),
  ends_at timestamptz not null check (isfinite(ends_at) and ends_at > starts_at),
  closed_at timestamptz check (closed_at >= starts_at and closed_at <= ends_at),
  approved_at timestamptz not null default clock_timestamp(),
  unique(id,company_id)
);
create index ai_wallet_payg_company_idx on private.ai_wallet_payg_periods(company_id, starts_at, ends_at);

alter table private.ai_usage_messages
  alter column entitlement_id drop not null,
  alter column window_id drop not null,
  add column wallet_rate_id uuid references private.ai_wallet_rates(id),
  add column wallet_payg_period_id uuid,
  add column wallet_models text[],
  add column wallet_expires_at timestamptz,
  add column wallet_ending_available_credit_micros bigint check (wallet_ending_available_credit_micros >= 0),
  add column wallet_max_provider_gbp_micros bigint check (wallet_max_provider_gbp_micros between 0 and 1000000000000),
  add column wallet_reserved_gbp_micros bigint check (wallet_reserved_gbp_micros >= 0),
  add column wallet_reserved_credit_micros bigint check (wallet_reserved_credit_micros >= 0),
  add column wallet_provider_gbp_micros bigint check (wallet_provider_gbp_micros >= 0),
  add column wallet_charged_gbp_micros bigint check (wallet_charged_gbp_micros >= 0),
  add column wallet_charged_credit_micros bigint check (wallet_charged_credit_micros >= 0),
  add column wallet_reconciliation_gbp_micros bigint check (wallet_reconciliation_gbp_micros >= 0),
  add foreign key (wallet_payg_period_id,company_id) references private.ai_wallet_payg_periods(id,company_id),
  add unique (id,company_id),
  add check (
    (wallet_rate_id is null and entitlement_id is not null and window_id is not null
      and wallet_payg_period_id is null and wallet_models is null and wallet_reserved_gbp_micros is null)
    or (wallet_rate_id is not null and entitlement_id is null and window_id is null
      and wallet_models is not null and wallet_max_provider_gbp_micros is not null
      and wallet_reserved_gbp_micros is not null and wallet_reserved_credit_micros is not null)
  );
create index ai_wallet_message_company_time on private.ai_usage_messages(company_id,started_at,actor_id)
  where wallet_rate_id is not null;

alter table private.ai_provider_requests
  add column wallet_max_provider_gbp_micros bigint check (wallet_max_provider_gbp_micros between 0 and 1000000000000),
  add column wallet_provider_gbp_micros bigint check (wallet_provider_gbp_micros >= 0),
  add column wallet_provider_gbp_zeptos numeric(38,0) check (wallet_provider_gbp_zeptos >= 0);

create table private.ai_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  ledger_position bigint generated always as identity unique,
  pool_id uuid not null,
  company_id uuid not null,
  message_id uuid,
  payg_period_id uuid,
  rate_id uuid not null references private.ai_wallet_rates(id),
  actor_id uuid references auth.users(id) on delete set null,
  entry_type text not null check (entry_type in ('purchase','promotion','reservation','consumption','release','refund','adjustment')),
  balance_credit_micros bigint not null default 0,
  held_credit_micros bigint not null default 0,
  payg_held_gbp_micros bigint not null default 0,
  payg_charged_gbp_micros bigint not null default 0,
  amount_gbp_micros bigint not null check (amount_gbp_micros >= 0),
  source_reference text check (char_length(source_reference) between 1 and 255),
  reverses_entry_id uuid,
  operator_note text check (char_length(operator_note) between 1 and 500),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (pool_id,company_id) references private.ai_usage_pools(id,company_id),
  foreign key (message_id,company_id) references private.ai_usage_messages(id,company_id),
  foreign key (payg_period_id,company_id) references private.ai_wallet_payg_periods(id,company_id),
  unique(id,company_id),
  foreign key (reverses_entry_id,company_id) references private.ai_wallet_entries(id,company_id),
  check ((entry_type='refund')=(reverses_entry_id is not null)),
  check ((entry_type in ('reservation','consumption','release'))=(message_id is not null)),
  check (payg_period_id is not null or (payg_held_gbp_micros=0 and payg_charged_gbp_micros=0)),
  unique(message_id,entry_type)
);
create unique index ai_wallet_entry_source on private.ai_wallet_entries(entry_type,source_reference) where source_reference is not null;
create index ai_wallet_entry_company_time on private.ai_wallet_entries(company_id,created_at desc,id);
create index ai_wallet_entry_pool_position on private.ai_wallet_entries(pool_id,ledger_position);
create index ai_wallet_entry_period on private.ai_wallet_entries(payg_period_id) where payg_period_id is not null;

alter table private.ai_wallet_rates enable row level security;
alter table private.ai_wallet_payg_periods enable row level security;
alter table private.ai_wallet_controls enable row level security;
alter table private.ai_wallet_entries enable row level security;
revoke all on private.ai_wallet_rates,private.ai_wallet_payg_periods,private.ai_wallet_controls,private.ai_wallet_entries
  from public,anon,authenticated,service_role;

create function private.ai_wallet_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Wallet financial history is append only.' using errcode='55000';
end
$$;
create trigger ai_wallet_entries_append_only before update or delete on private.ai_wallet_entries
for each row execute function private.ai_wallet_append_only();
create trigger ai_wallet_rates_append_only before update or delete on private.ai_wallet_rates
for each row execute function private.ai_wallet_append_only();
-- Historical actor IDs remain only through the company-bound usage record. Remove
-- delete actions that would rewrite the immutable accounting events themselves.
alter table private.ai_wallet_entries drop constraint ai_wallet_entries_actor_id_fkey;
alter table private.ai_wallet_rates drop constraint ai_wallet_rates_created_by_fkey;

create function private.ai_wallet_rate(p_at timestamptz)
returns private.ai_wallet_rates language sql stable set search_path = '' as $$
  select r from private.ai_wallet_rates r where effective_at<=p_at order by effective_at desc limit 1;
$$;

create function private.ai_wallet_quote(p_maximum_provider_gbp_micros bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r private.ai_wallet_rates := private.ai_wallet_rate(statement_timestamp());
declare charge bigint;
begin
  if p_maximum_provider_gbp_micros is null or p_maximum_provider_gbp_micros not between 0 and 1000000000000 then
    raise exception 'Enter a valid provider cost ceiling.' using errcode='22023';
  end if;
  charge := ceil(p_maximum_provider_gbp_micros::numeric * (10000+r.markup_bps) / 10000)::bigint;
  return jsonb_build_object('rate_id',r.id,'charge_gbp_micros',charge::text,
    'customer_gbp_micros',charge::text,'credit_micros',(charge*r.credits_per_gbp)::text);
end
$$;

create function private.ai_wallet_lock(p_company_id uuid,p_create boolean default false)
returns private.ai_usage_pools language plpgsql set search_path = '' as $$
declare pool private.ai_usage_pools%rowtype;
begin
  if p_create then
    insert into private.ai_usage_pools(company_id,label,billing_scheme)
    values (p_company_id,'Company AI wallet (' || p_company_id || ')','wallet')
    on conflict (company_id) where billing_scheme='wallet' do nothing;
  end if;
  select * into pool from private.ai_usage_pools where company_id=p_company_id and billing_scheme='wallet' for update;
  return pool;
end
$$;

create function private.ai_wallet_actor_role(p_company_id uuid,p_project_id uuid,p_actor_id uuid,p_at timestamptz)
returns public.siteflow_role language plpgsql stable set search_path = '' as $$
declare actor_role public.siteflow_role := private.ai_actor_scope_role(p_company_id,p_project_id,p_actor_id);
begin
  if actor_role is null or not exists (
    select 1 from public.projects p join public.subscriptions s on (s.company_id,s.project_id)=(p.company_id,p.id)
    where p.company_id=p_company_id and (p_project_id is null or p.id=p_project_id) and p.status='active'
      and s.status in ('active','trialing','cancelling') and s.current_period_start<=p_at and s.current_period_end>p_at
  ) then return null; end if;

  if exists (
    select 1 from private.ai_wallet_controls c where c.company_id=p_company_id
      and ((c.role is null and c.user_id is null) or c.role=actor_role or c.user_id=p_actor_id) and not c.enabled
  ) or exists (
    select 1 from private.ai_employee_access e where e.company_id=p_company_id and e.user_id=p_actor_id
      and (e.project_id is null or e.project_id=p_project_id) and not e.enabled
  ) or exists (
    select 1 from private.ai_entitlements e where e.company_id=p_company_id and e.project_id is not distinct from p_project_id
      and not e.enabled
  ) then return null; end if;

  if actor_role='traffic_marshal' and not exists (
    select 1 from private.ai_wallet_controls c where c.company_id=p_company_id and c.enabled
      and (c.role=actor_role or c.user_id=p_actor_id)
  ) and not exists (
    select 1 from private.ai_employee_access e where e.company_id=p_company_id and e.user_id=p_actor_id and e.enabled
      and (e.project_id is null or e.project_id=p_project_id)
  ) then return null; end if;
  return actor_role;
end
$$;

create function private.ai_wallet_balance(p_pool_id uuid)
returns table(balance bigint,held bigint,purchased bigint,consumed bigint,last_top_up timestamptz)
language sql stable set search_path = '' as $$
  select coalesce(sum(balance_credit_micros),0)::bigint,coalesce(sum(held_credit_micros),0)::bigint,
    coalesce(sum(balance_credit_micros) filter(where entry_type='purchase'),0)::bigint,
    coalesce(-sum(balance_credit_micros) filter(where entry_type='consumption'),0)::bigint,
    max(created_at) filter(where entry_type='purchase')
  from private.ai_wallet_entries where pool_id=p_pool_id;
$$;

-- Balance immediately after the latest positive funding event. Historic credits
-- purchased are reported separately and never used as the new funding baseline.
create function private.ai_wallet_funding_baseline(p_pool_id uuid)
returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(e.balance_credit_micros),0)::bigint
  from private.ai_wallet_entries e where e.pool_id=p_pool_id and e.ledger_position<=(
    select max(f.ledger_position) from private.ai_wallet_entries f
    where f.pool_id=p_pool_id and f.balance_credit_micros>0 and f.entry_type in ('purchase','promotion','adjustment')
  );
$$;

create function private.credit_ai_wallet_purchase(
  p_company_id uuid,p_actor_id uuid,p_rate_id uuid,p_amount_minor bigint,p_provider_reference text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pool private.ai_usage_pools%rowtype;
declare rates private.ai_wallet_rates%rowtype;
declare entry private.ai_wallet_entries%rowtype;
begin
  if p_company_id is null or p_provider_reference is null or btrim(p_provider_reference)='' then
    raise exception 'A verified payment reference and company are required.' using errcode='22023';
  end if;
  select * into rates from private.ai_wallet_rates where id=p_rate_id;
  if rates.id is null or p_amount_minor is distinct from rates.package_minor::bigint then
    raise exception 'The verified payment must match its package quote.' using errcode='22023';
  end if;
  pool := private.ai_wallet_lock(p_company_id,true);
  select * into entry from private.ai_wallet_entries where entry_type='purchase' and source_reference=p_provider_reference;
  if found then
    if (entry.company_id,entry.rate_id,entry.amount_gbp_micros) is distinct from
       (p_company_id,p_rate_id,p_amount_minor*10000) then
      raise exception 'This payment reference already belongs to another purchase.' using errcode='23505';
    end if;
    return entry.id;
  end if;
  -- Purchasing verified prepaid credit explicitly switches subsequent spend
  -- from an active metered period. Earlier holds remain tied to that period.
  update private.ai_wallet_payg_periods set closed_at=statement_timestamp()
    where company_id=p_company_id and closed_at is null and starts_at<=statement_timestamp() and ends_at>statement_timestamp();
  insert into private.ai_wallet_entries(pool_id,company_id,rate_id,actor_id,entry_type,balance_credit_micros,amount_gbp_micros,source_reference)
  values(pool.id,p_company_id,p_rate_id,p_actor_id,'purchase',p_amount_minor*10000*rates.credits_per_gbp,p_amount_minor*10000,p_provider_reference)
  returning id into entry.id;
  return entry.id;
end
$$;

create function private.activate_ai_wallet_payg(
  p_company_id uuid,p_actor_id uuid,p_verified_setup_reference text,p_limit_gbp_micros bigint,
  p_starts_at timestamptz,p_ends_at timestamptz
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare entry private.ai_wallet_payg_periods%rowtype;
begin
  if private.ai_actor_scope_role(p_company_id,null,p_actor_id) is distinct from 'company_admin'::public.siteflow_role then
    raise exception 'Company billing access is required.' using errcode='42501';
  end if;
  if p_verified_setup_reference is null or btrim(p_verified_setup_reference)=''
    or p_limit_gbp_micros is null or p_limit_gbp_micros not between 1 and 1000000000000
    or p_starts_at is null or p_ends_at is null or not isfinite(p_starts_at) or not isfinite(p_ends_at)
    or p_ends_at<=p_starts_at or p_ends_at-p_starts_at>interval '32 days'
    or p_ends_at<=statement_timestamp() then
    raise exception 'Verified consent, a valid payment method, a limit and an explicit period are required.' using errcode='22023';
  end if;
  perform private.ai_wallet_lock(p_company_id,true);
  select * into entry from private.ai_wallet_payg_periods where verified_setup_reference=p_verified_setup_reference;
  if found then
    if (entry.company_id,entry.approved_by,entry.limit_gbp_micros,entry.starts_at,entry.ends_at)
      is distinct from (p_company_id,p_actor_id,p_limit_gbp_micros,p_starts_at,p_ends_at) then
      raise exception 'This billing confirmation already belongs to a different consent.' using errcode='23505';
    end if;
    return entry.id;
  end if;
  if exists(select 1 from private.ai_wallet_payg_periods where company_id=p_company_id
    and starts_at<p_ends_at and coalesce(closed_at,ends_at)>p_starts_at) then
    raise exception 'A pay-as-you-go billing period already overlaps those dates.' using errcode='23505';
  end if;
  insert into private.ai_wallet_payg_periods(company_id,approved_by,verified_setup_reference,limit_gbp_micros,starts_at,ends_at)
  values (p_company_id,p_actor_id,p_verified_setup_reference,p_limit_gbp_micros,p_starts_at,p_ends_at) returning id into entry.id;
  return entry.id;
end
$$;

create function private.ai_wallet_package_quote(p_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r private.ai_wallet_rates := private.ai_wallet_rate(statement_timestamp());
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode='42501';
  end if;
  return jsonb_build_object('rate_id',r.id,'amount_minor',r.package_minor,'currency','gbp',
    'credit_micros',(r.package_minor::bigint*10000*r.credits_per_gbp)::text);
end
$$;

create function private.set_ai_wallet_controls(
  p_company_id uuid,p_role public.siteflow_role,p_user_id uuid,p_enabled boolean,
  p_daily_limit_gbp_micros bigint,p_monthly_limit_gbp_micros bigint,p_request_limit_gbp_micros bigint,
  p_allowed_models text[]
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode='42501';
  end if;
  if (p_role is not null and p_user_id is not null) or p_enabled is null
    or cardinality(p_allowed_models)>20
    or exists(select 1 from unnest(p_allowed_models) as x(model) where model is null or model !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$')
  then raise exception 'Enter a valid scope and allowed models.' using errcode='22023'; end if;
  if p_user_id is not null and not exists(
    select 1 from public.company_memberships m where m.company_id=p_company_id and m.user_id=p_user_id and m.status='approved'
    union all
    select 1 from public.project_memberships m join public.projects p on p.id=m.project_id
      where p.company_id=p_company_id and m.user_id=p_user_id and m.status='approved'
  ) then raise exception 'This worker does not belong to the company.' using errcode='42501'; end if;

  perform private.ai_wallet_lock(p_company_id,true);
  insert into private.ai_wallet_controls(company_id,role,user_id,enabled,daily_limit_gbp_micros,monthly_limit_gbp_micros,
    request_limit_gbp_micros,allowed_models,updated_by)
  values(p_company_id,p_role,p_user_id,p_enabled,p_daily_limit_gbp_micros,p_monthly_limit_gbp_micros,p_request_limit_gbp_micros,p_allowed_models,actor)
  on conflict(company_id,role,user_id) do update set enabled=excluded.enabled,
    daily_limit_gbp_micros=excluded.daily_limit_gbp_micros,monthly_limit_gbp_micros=excluded.monthly_limit_gbp_micros,
    request_limit_gbp_micros=excluded.request_limit_gbp_micros,allowed_models=excluded.allowed_models,
    updated_by=actor,updated_at=clock_timestamp();
  perform private.workflow_audit(actor,p_company_id,null,'ai_wallet_controls_updated','ai_wallet',p_company_id,jsonb_build_object(
    'role',p_role,'user_id',p_user_id,'enabled',p_enabled,'daily_limit_gbp_micros',p_daily_limit_gbp_micros,
    'monthly_limit_gbp_micros',p_monthly_limit_gbp_micros,'request_limit_gbp_micros',p_request_limit_gbp_micros,
    'allowed_models',p_allowed_models));
  return true;
end
$$;

create function private.save_ai_wallet_rate(
  p_effective_at timestamptz,p_credits_per_gbp integer,p_package_minor integer,
  p_markup_bps integer,p_low_balance_bps integer,p_critical_balance_bps integer
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rate_id uuid;
begin
  if not private.is_platform_owner() then raise exception 'Platform owner access is required.' using errcode='42501'; end if;
  if p_effective_at is null or p_effective_at<statement_timestamp()-interval '1 minute' then
    raise exception 'Schedule the new rate without rewriting past pricing.' using errcode='22023';
  end if;
  insert into private.ai_wallet_rates(effective_at,credits_per_gbp,package_minor,markup_bps,low_balance_bps,critical_balance_bps,created_by)
  values(greatest(p_effective_at,statement_timestamp()),p_credits_per_gbp,p_package_minor,p_markup_bps,p_low_balance_bps,p_critical_balance_bps,(select auth.uid()))
  returning id into rate_id;
  return rate_id;
end
$$;

create function private.grant_ai_wallet_promotion(p_company_id uuid,p_credit_micros bigint,p_idempotency_key uuid,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r private.ai_wallet_rates := private.ai_wallet_rate(statement_timestamp());
declare pool private.ai_usage_pools%rowtype;
declare entry private.ai_wallet_entries%rowtype;
begin
  if not private.is_platform_owner() then raise exception 'Platform owner access is required.' using errcode='42501'; end if;
  if p_company_id is null or p_credit_micros is null or p_credit_micros not between 1 and 10000000000000
    or p_idempotency_key is null or p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'Enter a reason and a valid promotional credit amount.' using errcode='22023';
  end if;
  pool := private.ai_wallet_lock(p_company_id,true);
  select * into entry from private.ai_wallet_entries where entry_type='promotion' and source_reference=p_idempotency_key::text;
  if found then
    if (entry.company_id,entry.balance_credit_micros,entry.operator_note) is distinct from (p_company_id,p_credit_micros,btrim(p_reason)) then
      raise exception 'This key already belongs to a different credit grant.' using errcode='23505';
    end if;
    return entry.id;
  end if;
  insert into private.ai_wallet_entries(pool_id,company_id,rate_id,actor_id,entry_type,balance_credit_micros,
    amount_gbp_micros,source_reference,operator_note)
  values(pool.id,p_company_id,r.id,(select auth.uid()),'promotion',p_credit_micros,p_credit_micros/r.credits_per_gbp,p_idempotency_key::text,btrim(p_reason))
  returning id into entry.id;
  return entry.id;
end
$$;

create function private.ai_wallet_budget_status(
  p_company_id uuid,p_actor_id uuid,p_role public.siteflow_role,p_models text[],
  p_amount bigint,p_now timestamptz
)
returns text language sql stable set search_path = '' as $$
  select case when exists (
    select 1 from private.ai_wallet_controls c where c.company_id=p_company_id
    and ((c.role is null and c.user_id is null) or c.role=p_role or c.user_id=p_actor_id)
    and c.allowed_models is not null and not p_models <@ c.allowed_models
  ) then 'model_restricted' when exists(
    select 1 from private.ai_wallet_controls c
    cross join lateral (
      select coalesce(sum(coalesce(m.wallet_charged_gbp_micros,m.wallet_reserved_gbp_micros))
        filter (where m.started_at >= date_trunc('day',p_now at time zone 'Europe/London') at time zone 'Europe/London'),0) day_spend,
        coalesce(sum(coalesce(m.wallet_charged_gbp_micros,m.wallet_reserved_gbp_micros)),0) month_spend
      from private.ai_usage_messages m where m.company_id=p_company_id and m.wallet_rate_id is not null
        and m.started_at >= date_trunc('month',p_now at time zone 'Europe/London') at time zone 'Europe/London'
        and (c.user_id is null or m.actor_id=c.user_id) and (c.role is null or m.actor_role=c.role)
    ) spends
    where c.company_id=p_company_id and ((c.role is null and c.user_id is null) or c.role=p_role or c.user_id=p_actor_id)
      and (p_amount>c.request_limit_gbp_micros
        or spends.day_spend+p_amount>c.daily_limit_gbp_micros
        or spends.month_spend+p_amount>c.monthly_limit_gbp_micros)
  ) then 'spending_limit_reached' end;
$$;

create function private.reserve_ai_wallet_request(
  p_company_id uuid,p_project_id uuid,p_actor_id uuid,p_idempotency_key uuid,p_intent_category text,
  p_models text[],p_maximum_provider_gbp_micros bigint,p_expected_rate_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare at_time timestamptz;
declare pool private.ai_usage_pools%rowtype;
declare rate private.ai_wallet_rates%rowtype;
declare period private.ai_wallet_payg_periods%rowtype;
declare msg private.ai_usage_messages%rowtype;
declare actor_role public.siteflow_role;
declare available bigint;
declare gbp_micros bigint;
declare credit_micros bigint;
declare budget_status text;
begin
  if p_company_id is null or p_actor_id is null or p_idempotency_key is null
    or p_models is null or cardinality(p_models) not between 1 and 20
    or exists(select 1 from unnest(p_models) as x(model) where model is null or model !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$')
    or p_maximum_provider_gbp_micros is null or p_maximum_provider_gbp_micros not between 0 and 1000000000000
    or (p_intent_category is not null and p_intent_category !~ '^[a-z][a-z0-9_]{0,63}$')
  then raise exception 'Enter a valid AI request scope, model and provider budget.' using errcode='22023'; end if;

  actor_role := private.ai_wallet_actor_role(p_company_id,p_project_id,p_actor_id,clock_timestamp());
  if actor_role is null then return jsonb_build_object('allowed',false,'reason','access_disabled'); end if;
  pool := private.ai_wallet_lock(p_company_id);
  if pool.id is null then return jsonb_build_object('allowed',false,'reason','exhausted'); end if;
  at_time := clock_timestamp();
  actor_role := private.ai_wallet_actor_role(p_company_id,p_project_id,p_actor_id,at_time);
  if actor_role is null then return jsonb_build_object('allowed',false,'reason','access_disabled'); end if;

  select * into msg from private.ai_usage_messages m where m.company_id=p_company_id
    and m.actor_id=p_actor_id and m.idempotency_key=p_idempotency_key;
  if found then
    if msg.wallet_rate_id is null or (msg.project_id,msg.intent_category,msg.wallet_models,msg.wallet_max_provider_gbp_micros)
      is distinct from (p_project_id,p_intent_category,p_models,p_maximum_provider_gbp_micros) then
      raise exception 'The submission key belongs to a different AI request.' using errcode='23505';
    end if;
    return jsonb_build_object('allowed',true,'created',false,'message_id',msg.id,'outcome',msg.outcome,
      'rate_id',msg.wallet_rate_id,'reserved_gbp_micros',msg.wallet_reserved_gbp_micros::text,
      'reserved_credit_micros',msg.wallet_reserved_credit_micros::text);
  end if;

  rate := private.ai_wallet_rate(at_time);
  if p_expected_rate_id is not null and rate.id<>p_expected_rate_id then
    return jsonb_build_object('allowed',false,'reason','quote_expired');
  end if;
  gbp_micros := ceil(p_maximum_provider_gbp_micros::numeric*(10000+rate.markup_bps)/10000)::bigint;
  credit_micros := gbp_micros*rate.credits_per_gbp;
  budget_status := private.ai_wallet_budget_status(p_company_id,p_actor_id,actor_role,p_models,gbp_micros,at_time);
  if budget_status is not null then return jsonb_build_object('allowed',false,'reason',budget_status); end if;

  select * into period from private.ai_wallet_payg_periods e where e.company_id=p_company_id
    and e.starts_at<=at_time and at_time<coalesce(e.closed_at,e.ends_at);
  if period.id is not null then
    if (select coalesce(sum(payg_held_gbp_micros+payg_charged_gbp_micros),0)+gbp_micros
          from private.ai_wallet_entries where payg_period_id=period.id)>period.limit_gbp_micros
      or (select coalesce(sum(payg_held_gbp_micros+payg_charged_gbp_micros),0)
          from private.ai_wallet_entries where payg_period_id=period.id)>=period.limit_gbp_micros then
      return jsonb_build_object('allowed',false,'reason','spending_limit_reached');
    end if;
  else
    select balance-held into available from private.ai_wallet_balance(pool.id);
    if available=0 or available<credit_micros then return jsonb_build_object('allowed',false,'reason','exhausted'); end if;
  end if;

  insert into private.ai_usage_messages(company_id,project_id,actor_id,actor_role,pool_id,idempotency_key,started_at,intent_category,
    wallet_rate_id,wallet_payg_period_id,wallet_models,wallet_max_provider_gbp_micros,wallet_reserved_gbp_micros,
    wallet_reserved_credit_micros,wallet_expires_at)
  values(p_company_id,p_project_id,p_actor_id,actor_role,pool.id,p_idempotency_key,at_time,p_intent_category,
    rate.id,period.id,p_models,p_maximum_provider_gbp_micros,gbp_micros,credit_micros,at_time+interval '10 minutes')
  returning * into msg;

  insert into private.ai_wallet_entries(pool_id,company_id,message_id,payg_period_id,rate_id,actor_id,entry_type,
    held_credit_micros,payg_held_gbp_micros,amount_gbp_micros)
  values(pool.id,p_company_id,msg.id,period.id,rate.id,p_actor_id,'reservation',
    case when period.id is null then credit_micros else 0 end,
    case when period.id is not null then gbp_micros else 0 end,gbp_micros);
  return jsonb_build_object('allowed',true,'created',true,'message_id',msg.id,'rate_id',rate.id,
    'reserved_gbp_micros',gbp_micros::text,'reserved_credit_micros',credit_micros::text);
end
$$;

create function private.claim_ai_wallet_provider_call(
  p_message_id uuid,p_idempotency_key uuid,p_provider text,p_model text,p_purpose text,p_maximum_provider_gbp_micros bigint
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare msg private.ai_usage_messages%rowtype;
declare req private.ai_provider_requests%rowtype;
declare at_time timestamptz;
begin
  if p_idempotency_key is null or p_maximum_provider_gbp_micros is null or p_maximum_provider_gbp_micros not between 0 and 1000000000000 then
    raise exception 'Enter a valid provider call key and budget.' using errcode='22023';
  end if;
  select * into msg from private.ai_usage_messages where id=p_message_id and wallet_rate_id is not null;
  if not found then return jsonb_build_object('claimed',false,'reason','request_unavailable'); end if;
  perform private.ai_wallet_lock(msg.company_id);
  select * into msg from private.ai_usage_messages where id=p_message_id for update;
  select * into req from private.ai_provider_requests where message_id=msg.id and idempotency_key=p_idempotency_key;
  if found then
    if (req.provider,req.model,req.purpose,req.wallet_max_provider_gbp_micros) is distinct from
      (p_provider,p_model,p_purpose,p_maximum_provider_gbp_micros) then
      raise exception 'This provider call key already belongs to a different call.' using errcode='23505';
    end if;
    return jsonb_build_object('claimed',false,'call_id',req.id,'outcome',req.outcome);
  end if;
  at_time := clock_timestamp();
  if msg.completed_at is not null or at_time>=msg.wallet_expires_at
    or private.ai_wallet_actor_role(msg.company_id,msg.project_id,msg.actor_id,at_time) is distinct from msg.actor_role
    or (msg.wallet_payg_period_id is not null and not exists(
      select 1 from private.ai_wallet_payg_periods where id=msg.wallet_payg_period_id and coalesce(closed_at,ends_at)>at_time))
    then return jsonb_build_object('claimed',false,'reason','request_unavailable'); end if;
  if p_model is null or not (p_model=any(msg.wallet_models)) or
    private.ai_wallet_budget_status(msg.company_id,msg.actor_id,msg.actor_role,array[p_model],0,at_time)='model_restricted'
    then return jsonb_build_object('claimed',false,'reason','model_restricted'); end if;
  if (select count(*)>=20 or coalesce(sum(wallet_max_provider_gbp_micros),0)+p_maximum_provider_gbp_micros>msg.wallet_max_provider_gbp_micros
      from private.ai_provider_requests where message_id=msg.id) then
    return jsonb_build_object('claimed',false,'reason','request_budget_reached');
  end if;
  insert into private.ai_provider_requests(message_id,idempotency_key,provider,model,purpose,wallet_max_provider_gbp_micros)
  values(msg.id,p_idempotency_key,p_provider,p_model,p_purpose,p_maximum_provider_gbp_micros)
  returning * into req;
  return jsonb_build_object('claimed',true,'call_id',req.id);
end
$$;

create function private.ai_wallet_settled_result(msg private.ai_usage_messages)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('settled',true,'message_id',msg.id,'outcome',msg.outcome,
    'charged_gbp_micros',msg.wallet_charged_gbp_micros::text,'charged_credit_micros',msg.wallet_charged_credit_micros::text,
    'remaining_credit_micros',msg.wallet_ending_available_credit_micros::text,
    'reconciliation_required',msg.wallet_reconciliation_gbp_micros>0);
$$;

create function private.settle_ai_wallet_request(
  p_message_id uuid,p_outcome text,p_completed_actions integer,p_clarification_count integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare msg private.ai_usage_messages%rowtype;
declare rate private.ai_wallet_rates%rowtype;
declare provider_cost_zeptos numeric;
declare provider_gbp_micros bigint;
declare marked_up_gbp_micros bigint;
declare charged_gbp_micros bigint;
declare charged_credit_micros bigint;
declare ending_available bigint;
begin
  if p_outcome is null or p_outcome not in ('answered','action_completed','clarification','denied','out_of_domain','unavailable','failed','abandoned')
    or p_completed_actions is null or p_completed_actions not between 0 and 1000
    or p_clarification_count is null or p_clarification_count not between 0 and 1000
    or (p_outcome='action_completed')<>(p_completed_actions>0) then
    raise exception 'Enter a valid AI request outcome.' using errcode='22023';
  end if;
  select * into msg from private.ai_usage_messages where id=p_message_id and wallet_rate_id is not null;
  if not found then return jsonb_build_object('settled',false,'reason','request_unavailable'); end if;
  perform private.ai_wallet_lock(msg.company_id);
  select * into msg from private.ai_usage_messages where id=p_message_id for update;
  if msg.completed_at is not null then
    if (msg.outcome,msg.completed_actions,msg.clarification_count) is distinct from
      (p_outcome,p_completed_actions,p_clarification_count) then
      raise exception 'This request already has a different billing outcome.' using errcode='23505';
    end if;
    return private.ai_wallet_settled_result(msg);
  end if;

  if exists(select 1 from private.ai_provider_requests r where r.message_id=msg.id
    and (r.completed_at is null or (r.wallet_provider_gbp_zeptos is null and r.wallet_provider_gbp_micros is null))) then
    return jsonb_build_object('settled',false,'reason','awaiting_provider_usage','message_id',msg.id);
  end if;

  select * into rate from private.ai_wallet_rates where id=msg.wallet_rate_id;
  select coalesce(sum(coalesce(r.wallet_provider_gbp_zeptos,r.wallet_provider_gbp_micros::numeric*1000000000000000)),0)
    into provider_cost_zeptos from private.ai_provider_requests r where r.message_id=msg.id;
  provider_gbp_micros := ceil(provider_cost_zeptos / 1000000000000000)::bigint;
  marked_up_gbp_micros := ceil(provider_cost_zeptos * (10000+rate.markup_bps) / 10000000000000000000)::bigint;

  -- A request never charges above the customer's reserved ceiling. Failed work
  -- remains auditable at provider cost and releases the customer hold.
  charged_gbp_micros := case when p_outcome in ('answered','action_completed','clarification')
    then least(marked_up_gbp_micros,msg.wallet_reserved_gbp_micros) else 0 end;
  charged_credit_micros := charged_gbp_micros * rate.credits_per_gbp;

  insert into private.ai_wallet_entries(pool_id,company_id,message_id,payg_period_id,rate_id,actor_id,entry_type,
    held_credit_micros,payg_held_gbp_micros,amount_gbp_micros)
  values(msg.pool_id,msg.company_id,msg.id,msg.wallet_payg_period_id,msg.wallet_rate_id,msg.actor_id,'release',
    case when msg.wallet_payg_period_id is null then -msg.wallet_reserved_credit_micros else 0 end,
    case when msg.wallet_payg_period_id is not null then -msg.wallet_reserved_gbp_micros else 0 end,
    msg.wallet_reserved_gbp_micros);
  if charged_gbp_micros>0 then
    insert into private.ai_wallet_entries(pool_id,company_id,message_id,payg_period_id,rate_id,actor_id,entry_type,
      balance_credit_micros,payg_charged_gbp_micros,amount_gbp_micros)
    values(msg.pool_id,msg.company_id,msg.id,msg.wallet_payg_period_id,msg.wallet_rate_id,msg.actor_id,'consumption',
      case when msg.wallet_payg_period_id is null then -charged_credit_micros else 0 end,
      case when msg.wallet_payg_period_id is not null then charged_gbp_micros else 0 end,charged_gbp_micros);
  end if;
  select balance-held into ending_available from private.ai_wallet_balance(msg.pool_id);
  update private.ai_usage_messages set completed_at=clock_timestamp(),outcome=p_outcome,
    completed_actions=p_completed_actions,clarification_count=p_clarification_count,
    wallet_provider_gbp_micros=provider_gbp_micros,wallet_charged_gbp_micros=charged_gbp_micros,
    wallet_charged_credit_micros=charged_credit_micros,wallet_ending_available_credit_micros=ending_available,
    wallet_reconciliation_gbp_micros=greatest(0,marked_up_gbp_micros-msg.wallet_reserved_gbp_micros)
  where id=msg.id returning * into msg;
  return private.ai_wallet_settled_result(msg);
end
$$;

create function private.release_expired_ai_wallet_requests(p_limit integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare item record;
declare released integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'Enter a cleanup limit between 1 and 500.' using errcode='22023';
  end if;
  for item in select m.id,m.company_id from private.ai_usage_messages m where m.wallet_rate_id is not null
    and m.wallet_expires_at<=clock_timestamp() and m.completed_at is null
    and not exists(select 1 from private.ai_provider_requests r where r.message_id=m.id and
      (r.completed_at is null or (r.wallet_provider_gbp_micros is null and r.wallet_provider_gbp_zeptos is null)))
    order by m.company_id,m.wallet_expires_at limit p_limit
  loop
    perform private.ai_wallet_lock(item.company_id);
    if exists(select 1 from private.ai_usage_messages m where m.id=item.id and m.completed_at is null) then
      if (private.settle_ai_wallet_request(item.id,'abandoned',0,0)->>'settled')::boolean then
        released := released+1;
      end if;
    end if;
  end loop;
  return released;
end
$$;

create function private.ai_wallet_state(p_company_id uuid,p_project_id uuid,p_actor_id uuid,p_admin boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t timestamptz := statement_timestamp();
declare r private.ai_wallet_rates := private.ai_wallet_rate(t);
declare pool_id uuid;
declare period private.ai_wallet_payg_periods%rowtype;
declare sums record;
declare profile jsonb;
declare available bigint;
declare consumed bigint;
declare funded bigint;
declare payg_held bigint;
declare payg_spent bigint;
declare percent numeric;
declare status text;
begin
  if p_actor_id is null or p_actor_id is distinct from (select auth.uid()) or p_admin is null
    or (p_admin and not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]))
    or (not p_admin and private.ai_actor_scope_role(p_company_id,p_project_id,p_actor_id) is null) then
    raise exception 'This AI wallet is unavailable.' using errcode='42501';
  end if;
  select id into pool_id from private.ai_usage_pools where company_id=p_company_id and billing_scheme='wallet';
  select * into sums from private.ai_wallet_balance(pool_id);
  funded := private.ai_wallet_funding_baseline(pool_id);
  select coalesce(sum(wallet_charged_credit_micros),0) into consumed from private.ai_usage_messages
    where company_id=p_company_id and wallet_rate_id is not null;
  select * into period from private.ai_wallet_payg_periods p where p.company_id=p_company_id
    and p.starts_at<=t and t<coalesce(p.closed_at,p.ends_at);
  select coalesce(sum(payg_held_gbp_micros),0),coalesce(sum(payg_charged_gbp_micros),0)
    into payg_held,payg_spent from private.ai_wallet_entries e where e.payg_period_id=period.id;
  available := sums.balance-sums.held;
  percent := case when funded>0 then round(100*available::numeric/funded,2) end;
  status := case
    when private.ai_wallet_actor_role(p_company_id,p_project_id,p_actor_id,t) is null then 'access_disabled'
    when private.ai_wallet_budget_status(p_company_id,p_actor_id,
      private.ai_actor_scope_role(p_company_id,p_project_id,p_actor_id),array[]::text[],1,t)='spending_limit_reached'
      then 'spending_limit_reached'
    when period.id is not null then case when payg_held+payg_spent>=period.limit_gbp_micros then 'spending_limit_reached' else 'active' end
    when available<=0 then 'exhausted'
    when funded>0 and available::numeric*10000<=funded::numeric*r.critical_balance_bps then 'critical_balance'
    when funded>0 and available::numeric*10000<=funded::numeric*r.low_balance_bps then 'low_balance'
    else 'active' end;
  select jsonb_build_object('personal_consumed_credit_micros',coalesce(sum(wallet_charged_credit_micros),0)::text,
    'personal_charge_gbp_micros',coalesce(sum(wallet_charged_gbp_micros),0)::text)
    into profile from private.ai_usage_messages
    where company_id=p_company_id and actor_id=p_actor_id and wallet_rate_id is not null;
  if status='access_disabled' and not p_admin then
    return profile || jsonb_build_object('company_id',p_company_id,'access_status',status);
  end if;
  return profile || jsonb_build_object('company_id',p_company_id,'billing_mode',case when period.id is null then 'prepaid' else 'payg' end,
    'available_credit_micros',available::text,'available_gbp_micros',(available/r.credits_per_gbp)::text,
    'purchased_credit_micros',sums.purchased::text,'consumed_credit_micros',consumed::text,
    'remaining_percent',percent,'access_status',status,'last_top_up_at',sums.last_top_up,
    'payg_limit_gbp_micros',period.limit_gbp_micros::text,
    'payg_spent_gbp_micros',case when period.id is not null then payg_spent::text end,
    'payg_available_gbp_micros',case when period.id is not null then (period.limit_gbp_micros-payg_spent-payg_held)::text end,
    'payg_period_ends_at',period.ends_at);
end
$$;

create function private.ai_wallet_rate_history()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_owner() then raise exception 'Platform owner access is required.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)-'created_by' order by r.effective_at desc) from private.ai_wallet_rates r),'[]');
end
$$;

alter table private.ai_usage_messages add check (
  wallet_rate_id is null or
  (completed_at is null and wallet_charged_gbp_micros is null and wallet_charged_credit_micros is null)
  or (completed_at is not null and wallet_charged_gbp_micros is not null and wallet_charged_credit_micros is not null
    and wallet_provider_gbp_micros is not null and wallet_ending_available_credit_micros is not null)
);
alter table private.ai_provider_requests add check (wallet_provider_gbp_zeptos<=1000000000000000000000000000);

create function public.my_ai_wallet(p_company_id uuid,p_project_id uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.ai_wallet_state(p_company_id,p_project_id,(select auth.uid()),false);
$$;

create function public.company_ai_wallet(p_company_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.ai_wallet_state(p_company_id,null,(select auth.uid()),true);
$$;

create function public.ai_wallet_package_quote(p_company_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.ai_wallet_package_quote(p_company_id);
$$;

create function public.ai_wallet_rate_history()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.ai_wallet_rate_history();
$$;

create function public.save_ai_wallet_rate(
  p_effective_at timestamptz,p_credits_per_gbp integer,p_package_minor integer,p_markup_bps integer,
  p_low_balance_bps integer,p_critical_balance_bps integer
)
returns uuid language sql security invoker set search_path = '' as $$
  select private.save_ai_wallet_rate(p_effective_at,p_credits_per_gbp,p_package_minor,p_markup_bps,p_low_balance_bps,p_critical_balance_bps);
$$;

create function public.grant_ai_wallet_promotion(p_company_id uuid,p_credit_micros bigint,p_idempotency_key uuid,p_reason text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.grant_ai_wallet_promotion(p_company_id,p_credit_micros,p_idempotency_key,p_reason);
$$;

create function public.set_ai_wallet_controls(
  p_company_id uuid,p_role public.siteflow_role default null,p_user_id uuid default null,p_enabled boolean default true,
  p_daily_limit_gbp_micros bigint default null,p_monthly_limit_gbp_micros bigint default null,
  p_request_limit_gbp_micros bigint default null,p_allowed_models text[] default null
)
returns boolean language sql security invoker set search_path = '' as $$
  select private.set_ai_wallet_controls(p_company_id,p_role,p_user_id,p_enabled,
    p_daily_limit_gbp_micros,p_monthly_limit_gbp_micros,p_request_limit_gbp_micros,p_allowed_models);
$$;

create function public.quote_ai_wallet_request(p_maximum_provider_gbp_micros bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.ai_wallet_quote(p_maximum_provider_gbp_micros);
$$;

create function public.reserve_ai_wallet_request(
  p_company_id uuid,p_project_id uuid,p_actor_id uuid,p_idempotency_key uuid,p_intent_category text,
  p_models text[],p_maximum_provider_gbp_micros bigint,p_expected_rate_id uuid default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.reserve_ai_wallet_request(p_company_id,p_project_id,p_actor_id,p_idempotency_key,p_intent_category,
    p_models,p_maximum_provider_gbp_micros,p_expected_rate_id);
$$;

create function public.claim_ai_wallet_provider_call(
  p_message_id uuid,p_idempotency_key uuid,p_provider text,p_model text,p_purpose text,p_maximum_provider_gbp_micros bigint
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.claim_ai_wallet_provider_call(p_message_id,p_idempotency_key,p_provider,p_model,p_purpose,p_maximum_provider_gbp_micros);
$$;

create function public.settle_ai_wallet_request(
  p_message_id uuid,p_outcome text,p_completed_actions integer default 0,p_clarification_count integer default 0
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.settle_ai_wallet_request(p_message_id,p_outcome,p_completed_actions,p_clarification_count);
$$;

create function public.release_expired_ai_wallet_requests(p_limit integer default 100)
returns integer language sql security invoker set search_path = '' as $$
  select private.release_expired_ai_wallet_requests(p_limit);
$$;

revoke all on function
  private.ai_wallet_append_only(),private.ai_wallet_rate(timestamptz),private.ai_wallet_lock(uuid,boolean),
  private.ai_wallet_actor_role(uuid,uuid,uuid,timestamptz),private.ai_wallet_balance(uuid),private.ai_wallet_funding_baseline(uuid),
  private.credit_ai_wallet_purchase(uuid,uuid,uuid,bigint,text),private.activate_ai_wallet_payg(uuid,uuid,text,bigint,timestamptz,timestamptz),
  private.ai_wallet_budget_status(uuid,uuid,public.siteflow_role,text[],bigint,timestamptz),
  private.ai_wallet_settled_result(private.ai_usage_messages)
from public,anon,authenticated,service_role;

revoke all on function
  private.ai_wallet_state(uuid,uuid,uuid,boolean),public.my_ai_wallet(uuid,uuid),public.company_ai_wallet(uuid),
  private.ai_wallet_package_quote(uuid),public.ai_wallet_package_quote(uuid),
  private.ai_wallet_rate_history(),public.ai_wallet_rate_history(),
  private.save_ai_wallet_rate(timestamptz,integer,integer,integer,integer,integer),
  public.save_ai_wallet_rate(timestamptz,integer,integer,integer,integer,integer),
  private.grant_ai_wallet_promotion(uuid,bigint,uuid,text),public.grant_ai_wallet_promotion(uuid,bigint,uuid,text),
  private.set_ai_wallet_controls(uuid,public.siteflow_role,uuid,boolean,bigint,bigint,bigint,text[]),
  public.set_ai_wallet_controls(uuid,public.siteflow_role,uuid,boolean,bigint,bigint,bigint,text[])
from public,anon,authenticated,service_role;
grant execute on function
  private.ai_wallet_state(uuid,uuid,uuid,boolean),public.my_ai_wallet(uuid,uuid),public.company_ai_wallet(uuid),
  private.ai_wallet_package_quote(uuid),public.ai_wallet_package_quote(uuid),
  private.ai_wallet_rate_history(),public.ai_wallet_rate_history(),
  private.save_ai_wallet_rate(timestamptz,integer,integer,integer,integer,integer),
  public.save_ai_wallet_rate(timestamptz,integer,integer,integer,integer,integer),
  private.grant_ai_wallet_promotion(uuid,bigint,uuid,text),public.grant_ai_wallet_promotion(uuid,bigint,uuid,text),
  private.set_ai_wallet_controls(uuid,public.siteflow_role,uuid,boolean,bigint,bigint,bigint,text[]),
  public.set_ai_wallet_controls(uuid,public.siteflow_role,uuid,boolean,bigint,bigint,bigint,text[])
to authenticated;

revoke all on function
  private.ai_wallet_quote(bigint),public.quote_ai_wallet_request(bigint),
  private.reserve_ai_wallet_request(uuid,uuid,uuid,uuid,text,text[],bigint,uuid),
  public.reserve_ai_wallet_request(uuid,uuid,uuid,uuid,text,text[],bigint,uuid),
  private.claim_ai_wallet_provider_call(uuid,uuid,text,text,text,bigint),
  public.claim_ai_wallet_provider_call(uuid,uuid,text,text,text,bigint),
  private.settle_ai_wallet_request(uuid,text,integer,integer),public.settle_ai_wallet_request(uuid,text,integer,integer),
  private.release_expired_ai_wallet_requests(integer),public.release_expired_ai_wallet_requests(integer)
from public,anon,authenticated,service_role;
grant execute on function
  private.ai_wallet_quote(bigint),public.quote_ai_wallet_request(bigint),
  private.reserve_ai_wallet_request(uuid,uuid,uuid,uuid,text,text[],bigint,uuid),
  public.reserve_ai_wallet_request(uuid,uuid,uuid,uuid,text,text[],bigint,uuid),
  private.claim_ai_wallet_provider_call(uuid,uuid,text,text,text,bigint),
  public.claim_ai_wallet_provider_call(uuid,uuid,text,text,text,bigint),
  private.settle_ai_wallet_request(uuid,text,integer,integer),public.settle_ai_wallet_request(uuid,text,integer,integer),
  private.release_expired_ai_wallet_requests(integer),public.release_expired_ai_wallet_requests(integer)
to service_role;

-- Called only by a trusted verified payment event transaction. A refund that
-- exceeds unspent credit is a reconciliation case instead of a negative wallet.
create function private.refund_ai_wallet_purchase(
  p_company_id uuid,p_original_payment_reference text,p_verified_refund_reference text,p_amount_minor bigint
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pool private.ai_usage_pools%rowtype;
declare purchase private.ai_wallet_entries%rowtype;
declare existing private.ai_wallet_entries%rowtype;
declare original_rate integer;
declare refunded bigint;
declare available bigint;
declare refund_credits bigint;
begin
  if p_original_payment_reference is null or btrim(p_original_payment_reference)=''
    or p_verified_refund_reference is null or btrim(p_verified_refund_reference)=''
    or p_amount_minor is null or p_amount_minor not between 1 and 1000000 then
    raise exception 'A verified refund and original purchase are required.' using errcode='22023';
  end if;
  pool := private.ai_wallet_lock(p_company_id);
  select * into purchase from private.ai_wallet_entries where company_id=p_company_id and entry_type='purchase'
    and source_reference=p_original_payment_reference;
  if purchase.id is null then raise exception 'Original purchase unavailable.' using errcode='22023'; end if;

  select * into existing from private.ai_wallet_entries where entry_type='refund' and source_reference=p_verified_refund_reference;
  if found then
    if (existing.company_id,existing.reverses_entry_id,existing.amount_gbp_micros) is distinct from
       (p_company_id,purchase.id,p_amount_minor*10000) then
      raise exception 'Refund reference already belongs to a different purchase.' using errcode='23505';
    end if;
    return existing.id;
  end if;
  select credits_per_gbp into original_rate from private.ai_wallet_rates where id=purchase.rate_id;
  select coalesce(sum(amount_gbp_micros),0) into refunded from private.ai_wallet_entries where reverses_entry_id=purchase.id;
  select balance-held into available from private.ai_wallet_balance(pool.id);
  refund_credits := p_amount_minor*10000*original_rate;
  if refunded+p_amount_minor*10000>purchase.amount_gbp_micros or refund_credits>available then
    raise exception 'Refund needs reconciliation against the original purchase and unspent balance.' using errcode='55000';
  end if;
  insert into private.ai_wallet_entries(pool_id,company_id,rate_id,entry_type,balance_credit_micros,
    amount_gbp_micros,source_reference,reverses_entry_id)
  values(pool.id,p_company_id,purchase.rate_id,'refund',-refund_credits,p_amount_minor*10000,
    p_verified_refund_reference,purchase.id) returning * into existing;
  return existing.id;
end
$$;

create function private.adjust_ai_wallet_credit(p_company_id uuid,p_credit_delta_micros bigint,p_idempotency_key uuid,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r private.ai_wallet_rates := private.ai_wallet_rate(statement_timestamp());
declare pool private.ai_usage_pools%rowtype;
declare entry private.ai_wallet_entries%rowtype;
declare available bigint;
begin
  if not private.is_platform_owner() then raise exception 'Platform owner access is required.' using errcode='42501'; end if;
  if p_company_id is null or p_credit_delta_micros is null or p_credit_delta_micros=0
    or p_credit_delta_micros not between -10000000000000 and 10000000000000
    or p_idempotency_key is null or p_reason is null or char_length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'Enter a reason and a valid signed credit adjustment.' using errcode='22023';
  end if;
  pool := private.ai_wallet_lock(p_company_id,true);
  select * into entry from private.ai_wallet_entries where entry_type='adjustment' and source_reference=p_idempotency_key::text;
  if found then
    if (entry.company_id,entry.balance_credit_micros,entry.operator_note) is distinct from (p_company_id,p_credit_delta_micros,btrim(p_reason)) then
      raise exception 'Adjustment key already belongs to a different entry.' using errcode='23505';
    end if;
    return entry.id;
  end if;
  select balance-held into available from private.ai_wallet_balance(pool.id);
  if available+p_credit_delta_micros<0 then
    raise exception 'An adjustment cannot exceed the available balance.' using errcode='55000';
  end if;
  insert into private.ai_wallet_entries(pool_id,company_id,rate_id,actor_id,entry_type,balance_credit_micros,
    amount_gbp_micros,source_reference,operator_note)
  values(pool.id,p_company_id,r.id,(select auth.uid()),'adjustment',p_credit_delta_micros,
    abs(p_credit_delta_micros)/r.credits_per_gbp,p_idempotency_key::text,btrim(p_reason))
  returning * into entry;
  return entry.id;
end
$$;

create function public.adjust_ai_wallet_credit(p_company_id uuid,p_credit_delta_micros bigint,p_idempotency_key uuid,p_reason text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.adjust_ai_wallet_credit(p_company_id,p_credit_delta_micros,p_idempotency_key,p_reason);
$$;
revoke all on function private.refund_ai_wallet_purchase(uuid,text,text,bigint),
  private.adjust_ai_wallet_credit(uuid,bigint,uuid,text),public.adjust_ai_wallet_credit(uuid,bigint,uuid,text)
from public,anon,authenticated,service_role;
grant execute on function private.adjust_ai_wallet_credit(uuid,bigint,uuid,text),public.adjust_ai_wallet_credit(uuid,bigint,uuid,text)
to authenticated;
