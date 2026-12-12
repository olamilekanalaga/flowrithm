-- Stripe test-mode payment staging. Only a database operator can enable it.
alter table private.siteflow_settings add column stripe_test_billing_enabled boolean not null default false;

-- Test subscription transitions must not enter the real subscription email workflow.
drop trigger website_queue_subscription on public.subscriptions;
create trigger website_queue_subscription after insert or update of status, provider, cancel_at_period_end
on public.subscriptions for each row when (new.provider <> 'stripe_test')
execute function private.queue_subscription_website_event();

create table private.stripe_test_checkout_intents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete restrict,
  project_id uuid,
  actor_id uuid not null references auth.users (id) on delete restrict,
  request_id uuid not null,
  kind text not null check (kind in ('core', 'ai_package')),
  rate_id uuid references private.ai_wallet_rates (id) on delete restrict,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null default 'gbp' check (currency = 'gbp'),
  price_id text not null check (price_id ~ '^price_[A-Za-z0-9_]{2,210}$'),
  state text not null default 'pending' check (state in ('pending', 'complete', 'expired')),
  checkout_session_id text unique,
  provider_payment_id text unique,
  provider_subscription_id text unique,
  provider_customer_id text,
  last_subscription_event_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects (id, company_id) on delete restrict,
  unique (company_id, request_id),
  check ((kind = 'core' and project_id is not null and rate_id is null)
    or (kind = 'ai_package' and project_id is null and rate_id is not null))
);
create unique index stripe_test_pending_core_project on private.stripe_test_checkout_intents (project_id)
where kind = 'core' and state = 'pending';

create table private.stripe_test_billing_events (
  event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9_]{4,210}$'),
  intent_id uuid not null references private.stripe_test_checkout_intents (id) on delete restrict,
  kind text not null check (kind in ('checkout_expired', 'package_paid', 'core_paid', 'core_failed', 'core_cancelled')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);

alter table private.stripe_test_checkout_intents enable row level security;
alter table private.stripe_test_billing_events enable row level security;
revoke all on private.stripe_test_checkout_intents, private.stripe_test_billing_events
from public, anon, authenticated, service_role;

create function private.require_stripe_test_billing()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from private.siteflow_settings where id and stripe_test_billing_enabled) then
    raise exception 'Stripe test billing is disabled.' using errcode = '55000';
  end if;
end;
$$;

create function private.prepare_stripe_test_checkout(
  p_company_id uuid, p_project_id uuid, p_kind text, p_request_id uuid, p_price_id text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := private.workflow_actor();
  v_intent private.stripe_test_checkout_intents%rowtype;
  v_quote jsonb;
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode = '42501';
  end if;
  perform private.require_stripe_test_billing();
  if p_request_id is null or p_kind is null or p_kind not in ('core', 'ai_package') or p_price_id is null
    or p_price_id !~ '^price_[A-Za-z0-9_]{2,210}$'
    or (p_kind = 'core') is distinct from (p_project_id is not null) then
    raise exception 'The test checkout request is invalid.' using errcode = '22023';
  end if;

  if p_kind = 'core' then
    perform 1 from public.projects
    where id = p_project_id and company_id = p_company_id and status = 'active' for update;
    if not found then
      raise exception 'Select an active site in your company.' using errcode = '42501';
    end if;
    if exists (select 1 from public.subscriptions
      where project_id = p_project_id and status in ('active', 'trialing', 'past_due', 'cancelling')) then
      raise exception 'This site already has a Core subscription.' using errcode = '55000';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text, 43822));
  select checkout.* into v_intent
  from private.stripe_test_checkout_intents as checkout
  where checkout.company_id = p_company_id and checkout.request_id = p_request_id;
  if found and (v_intent.actor_id, v_intent.kind, v_intent.project_id, v_intent.price_id, v_intent.state)
    is distinct from (v_actor, p_kind, p_project_id, p_price_id, 'pending'::text) then
    raise exception 'This checkout request is no longer available.' using errcode = '55000';
  end if;

  if v_intent.id is null and p_kind = 'core' then
    select checkout.* into v_intent
    from private.stripe_test_checkout_intents as checkout
    where checkout.project_id = p_project_id and checkout.kind = 'core' and checkout.state = 'pending';
    if found and (v_intent.actor_id, v_intent.price_id) is distinct from (v_actor, p_price_id) then
      raise exception 'A test checkout is already awaiting payment for this site.' using errcode = '55000';
    end if;
  end if;

  if v_intent.id is null then
    if p_kind = 'ai_package' then
      v_quote := private.ai_wallet_package_quote(p_company_id);
    end if;
    insert into private.stripe_test_checkout_intents (
      company_id, project_id, actor_id, request_id, kind, rate_id, amount_minor, price_id
    ) values (
      p_company_id, p_project_id, v_actor, p_request_id, p_kind, (v_quote->>'rate_id')::uuid,
      case when p_kind = 'core' then 2500 else (v_quote->>'amount_minor')::integer end, p_price_id
    ) returning * into v_intent;
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_intent.id, 'company_id', v_intent.company_id, 'kind', v_intent.kind, 'amount_minor', v_intent.amount_minor,
    'currency', v_intent.currency, 'price_id', v_intent.price_id
  );
end;
$$;

create function private.bind_stripe_test_checkout(p_intent_id uuid, p_session_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_stripe_test_billing();
  if p_session_id is null or p_session_id !~ '^cs_test_[A-Za-z0-9_]{2,210}$' then
    raise exception 'A Stripe test session is required.' using errcode = '22023';
  end if;
  update private.stripe_test_checkout_intents
  set checkout_session_id = p_session_id
  where id = p_intent_id and state = 'pending' and (checkout_session_id is null or checkout_session_id = p_session_id);
  return found;
end;
$$;

create function private.apply_stripe_test_billing_event(p_event jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_intent private.stripe_test_checkout_intents%rowtype;
  v_subscription public.subscriptions%rowtype;
  v_kind text := p_event->>'kind';
  v_event_id text := p_event->>'event_id';
  v_when timestamptz := (p_event->>'occurred_at')::timestamptz;
  v_session text := p_event->>'session_id';
  v_payment text := p_event->>'payment_id';
  v_provider_sub text := p_event->>'subscription_id';
  v_customer text := p_event->>'customer_id';
  v_invoice text := p_event->>'invoice_id';
  v_amount bigint := (p_event->>'amount_minor')::bigint;
  v_start timestamptz := (p_event->>'period_start')::timestamptz;
  v_end timestamptz := (p_event->>'period_end')::timestamptz;
  v_is_current boolean;
  v_invoice_was_paid boolean;
  v_status public.subscription_status;
begin
  perform private.require_stripe_test_billing();
  if v_kind is null or v_kind not in ('checkout_expired', 'package_paid', 'core_paid', 'core_failed', 'core_cancelled')
    or v_when is null or not pg_catalog.isfinite(v_when) or v_event_id is null
    or v_event_id !~ '^evt_[A-Za-z0-9_]{4,210}$' then
    raise exception 'The verified test event is invalid.' using errcode = '22023';
  end if;
  if exists (select 1 from private.stripe_test_billing_events where event_id = v_event_id) then
    return false;
  end if;

  select checkout.* into v_intent
  from private.stripe_test_checkout_intents as checkout
  where checkout.id = (p_event->>'intent_id')::uuid for update;
  if not found or v_intent.checkout_session_id is null then
    raise exception 'No checkout session was issued for this event.' using errcode = '22023';
  end if;
  if exists (select 1 from private.stripe_test_billing_events where event_id = v_event_id) then
    return false;
  end if;

  if v_kind in ('checkout_expired', 'package_paid') and v_session is distinct from v_intent.checkout_session_id then
    raise exception 'The event does not match the issued checkout session.' using errcode = '22023';
  end if;
  if v_kind = 'package_paid' and (v_intent.kind <> 'ai_package' or v_intent.state = 'expired'
    or v_payment is null or v_payment !~ '^pi_[A-Za-z0-9_]{4,210}$'
    or (v_intent.provider_payment_id is not null and v_intent.provider_payment_id <> v_payment)
    or v_amount is distinct from v_intent.amount_minor or (p_event->>'currency') is distinct from v_intent.currency) then
    raise exception 'The payment does not match the issued package quote.' using errcode = '22023';
  end if;
  if v_kind in ('core_paid', 'core_failed', 'core_cancelled') and (
    v_intent.kind <> 'core' or v_intent.state = 'expired'
    or v_provider_sub is null or v_provider_sub !~ '^sub_[A-Za-z0-9_]{4,210}$'
    or v_customer is null or v_customer !~ '^cus_[A-Za-z0-9_]{4,210}$'
    or (v_intent.provider_subscription_id is not null and v_intent.provider_subscription_id <> v_provider_sub)
    or (v_intent.provider_customer_id is not null and v_intent.provider_customer_id <> v_customer)
  ) then
    raise exception 'The subscription does not match the issued Core quote.' using errcode = '22023';
  end if;
  if v_kind in ('core_paid', 'core_failed') and (
    (p_event->>'price_id') is distinct from v_intent.price_id or v_amount is distinct from v_intent.amount_minor
    or (p_event->>'currency') is distinct from v_intent.currency
    or v_invoice is null or v_invoice !~ '^in_[A-Za-z0-9_]{4,210}$'
    or v_start is null or v_end is null or not pg_catalog.isfinite(v_start) or not pg_catalog.isfinite(v_end)
    or v_end <= v_start
  ) then
    raise exception 'The invoice does not match the issued Core quote.' using errcode = '22023';
  end if;

  insert into private.stripe_test_billing_events (event_id, intent_id, kind, occurred_at)
  values (v_event_id, v_intent.id, v_kind, v_when) on conflict (event_id) do nothing;
  if not found then return false; end if;

  if v_kind = 'checkout_expired' then
    update private.stripe_test_checkout_intents set state = 'expired'
    where id = v_intent.id and state = 'pending' and provider_subscription_id is null and provider_payment_id is null;
    return found;
  end if;

  if v_kind = 'package_paid' then
    if v_intent.state = 'complete' then return false; end if;
    perform private.credit_ai_wallet_purchase(
      v_intent.company_id, v_intent.actor_id, v_intent.rate_id, v_amount, 'stripe_test:' || v_payment
    );
    insert into public.subscription_billing_records (
      company_id, record_type, provider, provider_record_id, reference, status, amount_minor, currency, occurred_at
    ) values (
      v_intent.company_id, 'payment', 'stripe_test', v_payment, v_payment, 'succeeded', v_amount, v_intent.currency, v_when
    );
    update private.stripe_test_checkout_intents
    set state = 'complete', provider_payment_id = v_payment where id = v_intent.id;
    return true;
  end if;

  -- A site may only have one current Core subscription. Keep older provider
  -- events attached to their original intent without replacing a newer subscription.
  perform 1 from public.projects where id = v_intent.project_id and company_id = v_intent.company_id for update;
  select s.* into v_subscription from public.subscriptions as s
    where s.project_id = v_intent.project_id and s.company_id = v_intent.company_id for update;
  v_is_current := v_subscription.id is null or (
    v_subscription.provider = 'stripe_test' and v_subscription.provider_subscription_id is not distinct from v_provider_sub
  ) or (v_intent.provider_subscription_id is null and v_subscription.status in ('incomplete', 'cancelled', 'expired'));
  if not v_is_current and v_intent.provider_subscription_id is null then
    raise exception 'This site has another Core subscription.' using errcode = '22023';
  end if;

  if v_kind in ('core_paid', 'core_failed') then
    if exists (select 1 from public.subscription_billing_records
      where provider = 'stripe_test' and record_type = 'invoice' and provider_record_id = v_invoice
      and (company_id, project_id) is distinct from (v_intent.company_id, v_intent.project_id)) then
      raise exception 'This invoice belongs to another site.' using errcode = '22023';
    end if;
    select exists (select 1 from public.subscription_billing_records
      where provider = 'stripe_test' and record_type = 'invoice' and provider_record_id = v_invoice and status = 'paid')
    into v_invoice_was_paid;
    insert into public.subscription_billing_records (
      company_id, project_id, record_type, provider, provider_record_id, reference, status, amount_minor, currency, occurred_at
    ) values (
      v_intent.company_id, v_intent.project_id, 'invoice', 'stripe_test', v_invoice, v_invoice,
      case when v_kind = 'core_paid' then 'paid' else 'open' end, v_amount, v_intent.currency, v_when
    ) on conflict (provider, record_type, provider_record_id) do update
    set status = 'paid', occurred_at = excluded.occurred_at
    where public.subscription_billing_records.status <> 'paid' and excluded.status = 'paid';

    insert into public.subscription_billing_records (
      company_id, project_id, record_type, provider, provider_record_id, reference, status, amount_minor, currency, occurred_at
    ) values (
      v_intent.company_id, v_intent.project_id, 'payment', 'stripe_test',
      case when v_kind = 'core_paid' then v_invoice else v_event_id end, v_invoice,
      case when v_kind = 'core_paid' then 'succeeded' else 'failed' end, v_amount, v_intent.currency, v_when
    ) on conflict (provider, record_type, provider_record_id) do nothing;
  end if;

  update private.stripe_test_checkout_intents
  set state = 'complete', provider_subscription_id = v_provider_sub, provider_customer_id = v_customer
  where id = v_intent.id;

  if v_is_current and (
    v_kind = 'core_cancelled'
    or (
      (v_subscription.status is distinct from 'cancelled' or v_subscription.provider_subscription_id is distinct from v_provider_sub)
      and (v_subscription.provider_subscription_id is distinct from v_provider_sub
        or v_subscription.current_period_end is null or v_end >= v_subscription.current_period_end)
      and (v_kind <> 'core_failed' or (
        not v_invoice_was_paid and (v_intent.last_subscription_event_at is null or v_when >= v_intent.last_subscription_event_at)
      ))
    )
  ) then
    v_status := case v_kind
      when 'core_paid' then 'active'::public.subscription_status
      when 'core_failed' then 'past_due'::public.subscription_status
      else 'cancelled'::public.subscription_status
    end;
    if v_subscription.id is null then
      insert into public.subscriptions (
        company_id, project_id, status, provider, provider_customer_id, provider_subscription_id,
        amount_minor, currency, current_period_start, current_period_end
      ) values (
        v_intent.company_id, v_intent.project_id, v_status, 'stripe_test', v_customer, v_provider_sub,
        v_intent.amount_minor, v_intent.currency, v_start, v_end
      );
    else
      update public.subscriptions
      set status = v_status, provider = 'stripe_test', provider_customer_id = v_customer,
        provider_subscription_id = v_provider_sub, amount_minor = v_intent.amount_minor, currency = v_intent.currency,
        current_period_start = coalesce(v_start, current_period_start), current_period_end = coalesce(v_end, current_period_end),
        cancel_at_period_end = false
      where id = v_subscription.id;
    end if;

    update private.stripe_test_checkout_intents
    set last_subscription_event_at = greatest(last_subscription_event_at, v_when)
    where id = v_intent.id;
    if v_kind = 'core_failed' then
      perform private.workflow_billing_notice(
        v_intent.company_id, v_intent.project_id, 'stripe_test_payment_failed',
        'Core test payment failed', 'Stripe reported an unsuccessful test payment for this site.'
      );
    end if;
  end if;
  return true;
end;
$$;

create function public.prepare_stripe_test_checkout(
  p_company_id uuid, p_project_id uuid, p_kind text, p_request_id uuid, p_price_id text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.prepare_stripe_test_checkout(p_company_id, p_project_id, p_kind, p_request_id, p_price_id);
$$;

create function public.bind_stripe_test_checkout(p_intent_id uuid, p_session_id text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.bind_stripe_test_checkout(p_intent_id, p_session_id);
$$;

create function public.apply_stripe_test_billing_event(p_event jsonb)
returns boolean language sql security invoker set search_path = '' as $$
  select private.apply_stripe_test_billing_event(p_event);
$$;

revoke all on function private.require_stripe_test_billing(),
  private.prepare_stripe_test_checkout(uuid, uuid, text, uuid, text),
  private.bind_stripe_test_checkout(uuid, text), private.apply_stripe_test_billing_event(jsonb),
  public.prepare_stripe_test_checkout(uuid, uuid, text, uuid, text),
  public.bind_stripe_test_checkout(uuid, text), public.apply_stripe_test_billing_event(jsonb)
from public, anon, authenticated, service_role;

grant execute on function public.prepare_stripe_test_checkout(uuid, uuid, text, uuid, text),
  private.prepare_stripe_test_checkout(uuid, uuid, text, uuid, text) to authenticated;
grant execute on function public.bind_stripe_test_checkout(uuid, text), private.bind_stripe_test_checkout(uuid, text),
  public.apply_stripe_test_billing_event(jsonb), private.apply_stripe_test_billing_event(jsonb) to service_role;
