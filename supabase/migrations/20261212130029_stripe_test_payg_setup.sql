-- PAYG test setup records consent and a verified test payment method. It does not issue invoices.
create table private.stripe_test_payg_customers (
  company_id uuid primary key references public.companies (id) on delete restrict,
  customer_id text not null unique check (customer_id ~ '^cus_[A-Za-z0-9_]{4,210}$'),
  created_at timestamptz not null default now()
);

create table private.stripe_test_payg_setups (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  actor_id uuid not null references auth.users (id) on delete restrict,
  request_id uuid not null,
  limit_minor integer not null check (limit_minor between 100 and 100000),
  period_days integer not null check (period_days = 30),
  consent_version text not null default 'stripe-test-payg-30d-v1' check (consent_version = 'stripe-test-payg-30d-v1'),
  consented_at timestamptz not null default now(),
  state text not null default 'pending' check (state in ('pending', 'active', 'expired')),
  checkout_session_id text unique check (checkout_session_id ~ '^cs_test_[A-Za-z0-9_]{2,210}$'),
  verified_event_id text unique check (verified_event_id ~ '^evt_[A-Za-z0-9_]{4,210}$'),
  setup_intent_id text unique check (setup_intent_id ~ '^seti_[A-Za-z0-9_]{4,210}$'),
  payment_method_id text check (payment_method_id ~ '^pm_[A-Za-z0-9_]{4,210}$'),
  billing_period_id uuid unique references private.ai_wallet_payg_periods (id) on delete restrict,
  unique (company_id, request_id),
  check ((state = 'active') = (
    checkout_session_id is not null and verified_event_id is not null and setup_intent_id is not null
    and payment_method_id is not null and billing_period_id is not null
  ))
);
create unique index stripe_test_one_pending_payg_setup on private.stripe_test_payg_setups (company_id) where state = 'pending';

alter table private.stripe_test_payg_customers enable row level security;
alter table private.stripe_test_payg_setups enable row level security;
revoke all on private.stripe_test_payg_customers, private.stripe_test_payg_setups from public, anon, authenticated, service_role;

create function private.prepare_stripe_test_payg(
  p_company_id uuid, p_request_id uuid, p_limit_minor integer, p_period_days integer, p_consent boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.workflow_actor();
  v_setup private.stripe_test_payg_setups%rowtype;
  v_now timestamptz := statement_timestamp();
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode = '42501';
  end if;
  perform private.require_stripe_test_billing();
  if p_request_id is null or p_consent is distinct from true or p_period_days is distinct from 30
    or p_limit_minor is null or p_limit_minor not between 100 and 100000 then
    raise exception 'Consent, a GBP spending limit and a 30-day test period are required.' using errcode = '22023';
  end if;

  perform 1 from public.companies where id = p_company_id for update;
  if exists (select 1 from private.ai_wallet_payg_periods where company_id = p_company_id
    and starts_at < v_now + interval '720 hours' and ends_at > v_now) then
    raise exception 'A pay-as-you-go period already overlaps these dates.' using errcode = '55000';
  end if;

  select setup.* into v_setup from private.stripe_test_payg_setups as setup
  where setup.company_id = p_company_id and setup.request_id = p_request_id;
  if found and v_setup.state <> 'pending' then
    raise exception 'This setup is no longer available.' using errcode = '55000';
  end if;
  if v_setup.id is null then
    select setup.* into v_setup from private.stripe_test_payg_setups as setup
    where setup.company_id = p_company_id and setup.state = 'pending';
  end if;
  if v_setup.id is not null and (v_setup.actor_id, v_setup.limit_minor, v_setup.period_days)
    is distinct from (v_actor, p_limit_minor, p_period_days) then
    raise exception 'This company has a different test setup awaiting completion.' using errcode = '55000';
  end if;

  if v_setup.id is null then
    insert into private.stripe_test_payg_setups (company_id, actor_id, request_id, limit_minor, period_days)
    values (p_company_id, v_actor, p_request_id, p_limit_minor, p_period_days) returning * into v_setup;
    perform private.workflow_audit(v_actor, p_company_id, null, 'stripe_test_payg_consent_recorded', 'ai_wallet', v_setup.id,
      pg_catalog.jsonb_build_object('limit_minor', p_limit_minor, 'period_days', p_period_days, 'consent_version', v_setup.consent_version));
  end if;

  return pg_catalog.jsonb_build_object('id', v_setup.id, 'company_id', v_setup.company_id,
    'limit_minor', v_setup.limit_minor, 'period_days', v_setup.period_days);
end;
$$;

create function private.stripe_test_payg_customer(p_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_stripe_test_billing();
  return (select customer.customer_id from private.stripe_test_payg_setups as setup
    join private.stripe_test_payg_customers as customer using (company_id)
    where setup.id = p_id and setup.state = 'pending');
end;
$$;

create function private.bind_stripe_test_payg_setup(p_id uuid, p_customer_id text, p_session_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_setup private.stripe_test_payg_setups%rowtype;
begin
  perform private.require_stripe_test_billing();
  if p_customer_id is null or p_customer_id !~ '^cus_[A-Za-z0-9_]{4,210}$'
    or p_session_id is null or p_session_id !~ '^cs_test_[A-Za-z0-9_]{2,210}$' then
    raise exception 'A Stripe test customer and session are required.' using errcode = '22023';
  end if;

  select setup.* into v_setup from private.stripe_test_payg_setups as setup where setup.id = p_id for update;
  if not found or v_setup.state <> 'pending'
    or (v_setup.checkout_session_id is not null and v_setup.checkout_session_id <> p_session_id) then
    return false;
  end if;
  insert into private.stripe_test_payg_customers (company_id, customer_id)
  values (v_setup.company_id, p_customer_id) on conflict (company_id) do nothing;
  if not exists (select 1 from private.stripe_test_payg_customers
    where company_id = v_setup.company_id and customer_id = p_customer_id) then
    raise exception 'The customer does not match the company billing account.' using errcode = '22023';
  end if;
  update private.stripe_test_payg_setups set checkout_session_id = p_session_id where id = p_id;
  return true;
end;
$$;

create function private.stripe_test_payg_setup_status(p_id uuid, p_session_id text, p_customer_id text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_stripe_test_billing();
  return (select setup.state from private.stripe_test_payg_setups as setup
    join private.stripe_test_payg_customers as customer using (company_id)
    where setup.id = p_id and setup.checkout_session_id = p_session_id and customer.customer_id = p_customer_id);
end;
$$;

create function private.apply_stripe_test_payg_setup(p_event jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_setup private.stripe_test_payg_setups%rowtype;
  v_id uuid := (p_event->>'id')::uuid;
  v_session text := p_event->>'session_id';
  v_customer text := p_event->>'customer_id';
  v_kind text := p_event->>'kind';
  v_event text := p_event->>'event_id';
  v_occurred_at timestamptz := (p_event->>'occurred_at')::timestamptz;
  v_setup_intent text := p_event->>'setup_intent_id';
  v_method text := p_event->>'payment_method_id';
  v_period uuid;
  v_start timestamptz := statement_timestamp();
begin
  perform private.require_stripe_test_billing();
  select setup.* into v_setup from private.stripe_test_payg_setups as setup where setup.id = v_id for update;
  if not found or private.stripe_test_payg_setup_status(v_id, v_session, v_customer) is null
    or v_kind is null or v_kind not in ('completed', 'expired') or v_event is null or v_event !~ '^evt_[A-Za-z0-9_]{4,210}$'
    or v_occurred_at is null or not pg_catalog.isfinite(v_occurred_at) or v_occurred_at < date_trunc('second', v_setup.consented_at) then
    raise exception 'The verified setup event does not match the recorded consent.' using errcode = '22023';
  end if;
  if v_setup.state <> 'pending' then return false; end if;

  if v_kind = 'expired' then
    update private.stripe_test_payg_setups set state = 'expired', verified_event_id = v_event where id = v_setup.id;
    return true;
  end if;
  if v_setup_intent is null or v_setup_intent !~ '^seti_[A-Za-z0-9_]{4,210}$'
    or v_method is null or v_method !~ '^pm_[A-Za-z0-9_]{4,210}$' then
    raise exception 'A verified reusable Stripe test payment method is required.' using errcode = '22023';
  end if;

  v_period := private.activate_ai_wallet_payg(
    v_setup.company_id, v_setup.actor_id, 'stripe_test:' || v_setup_intent,
    v_setup.limit_minor::bigint * 10000, v_start, v_start + pg_catalog.make_interval(hours => v_setup.period_days * 24)
  );
  update private.stripe_test_payg_setups set state = 'active', verified_event_id = v_event,
    setup_intent_id = v_setup_intent, payment_method_id = v_method, billing_period_id = v_period
  where id = v_setup.id;

  perform private.workflow_audit(v_setup.actor_id, v_setup.company_id, null,
    'stripe_test_payg_period_activated', 'ai_wallet', v_period,
    pg_catalog.jsonb_build_object('limit_minor', v_setup.limit_minor, 'period_days', v_setup.period_days));
  return true;
end;
$$;

create function public.prepare_stripe_test_payg(
  p_company_id uuid, p_request_id uuid, p_limit_minor integer, p_period_days integer, p_consent boolean
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.prepare_stripe_test_payg(p_company_id, p_request_id, p_limit_minor, p_period_days, p_consent);
$$;
create function public.stripe_test_payg_customer(p_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select private.stripe_test_payg_customer(p_id);
$$;
create function public.bind_stripe_test_payg_setup(p_id uuid, p_customer_id text, p_session_id text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.bind_stripe_test_payg_setup(p_id, p_customer_id, p_session_id);
$$;
create function public.stripe_test_payg_setup_status(p_id uuid, p_session_id text, p_customer_id text)
returns text language sql stable security invoker set search_path = '' as $$
  select private.stripe_test_payg_setup_status(p_id, p_session_id, p_customer_id);
$$;
create function public.apply_stripe_test_payg_setup(p_event jsonb)
returns boolean language sql security invoker set search_path = '' as $$
  select private.apply_stripe_test_payg_setup(p_event);
$$;

revoke all on function
  private.prepare_stripe_test_payg(uuid, uuid, integer, integer, boolean), private.stripe_test_payg_customer(uuid),
  private.bind_stripe_test_payg_setup(uuid, text, text), private.stripe_test_payg_setup_status(uuid, text, text),
  private.apply_stripe_test_payg_setup(jsonb),
  public.prepare_stripe_test_payg(uuid, uuid, integer, integer, boolean), public.stripe_test_payg_customer(uuid),
  public.bind_stripe_test_payg_setup(uuid, text, text), public.stripe_test_payg_setup_status(uuid, text, text),
  public.apply_stripe_test_payg_setup(jsonb)
from public, anon, authenticated, service_role;

grant execute on function
  private.prepare_stripe_test_payg(uuid, uuid, integer, integer, boolean),
  public.prepare_stripe_test_payg(uuid, uuid, integer, integer, boolean)
to authenticated;
grant execute on function
  private.stripe_test_payg_customer(uuid), private.bind_stripe_test_payg_setup(uuid, text, text),
  private.stripe_test_payg_setup_status(uuid, text, text), private.apply_stripe_test_payg_setup(jsonb),
  public.stripe_test_payg_customer(uuid), public.bind_stripe_test_payg_setup(uuid, text, text),
  public.stripe_test_payg_setup_status(uuid, text, text), public.apply_stripe_test_payg_setup(jsonb)
to service_role;
