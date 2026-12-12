-- Public website settings, lead intake, and transactional email staging.
create table public.website_pricing (
  id boolean primary key default true check (id),
  amount_minor integer check (amount_minor >= 0),
  currency text not null default 'GBP' check (currency = 'GBP'),
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not published or amount_minor is not null)
);
insert into public.website_pricing default values;

create table public.website_leads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('demo', 'contact')),
  full_name text not null check (char_length(full_name) between 2 and 120),
  company_name text not null check (char_length(company_name) between 2 and 160),
  work_email text not null check (char_length(work_email) between 3 and 254),
  phone text check (char_length(phone) <= 40),
  job_title text check (char_length(job_title) <= 120),
  preferred_date date,
  message text check (char_length(message) <= 2000),
  stage text not null default 'new' check (stage in (
    'new', 'demo_completed', 'company_registered', 'company_approved',
    'subscription_activated', 'paying_customer', 'closed'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'contact' or nullif(btrim(message), '') is not null)
);
create index website_leads_email_created_idx on public.website_leads (work_email, created_at desc);
create index website_leads_created_idx on public.website_leads (created_at desc);

alter table public.website_pricing enable row level security;
alter table public.website_leads enable row level security;
revoke all on public.website_pricing, public.website_leads from public, anon, authenticated, service_role;
grant select on public.website_pricing, public.website_leads to authenticated;

create policy website_pricing_read_owner on public.website_pricing for select to authenticated
using ((select private.is_platform_owner()));
create policy website_leads_read_owner on public.website_leads for select to authenticated
using ((select private.is_platform_owner()));

create trigger website_pricing_touch_updated_at before update on public.website_pricing
for each row execute function private.set_updated_at();
create trigger website_leads_touch_updated_at before update on public.website_leads
for each row execute function private.set_updated_at();

create table private.website_email_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'website_demo_requested', 'website_contact_submitted', 'company_registration_submitted',
    'subscription_activated', 'subscription_cancellation_requested', 'subscription_cancelled'
  )),
  source_id uuid not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 8),
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_type, source_id),
  check ((status = 'processing') = (lease_token is not null and lease_expires_at is not null)),
  check ((lease_token is null) = (lease_expires_at is null)),
  check ((status = 'sent') = (sent_at is not null))
);
create index website_email_outbox_pending_idx on private.website_email_outbox (available_at, created_at)
where status = 'pending';
create index website_email_outbox_leases_idx on private.website_email_outbox (lease_expires_at)
where status = 'processing';

alter table private.website_email_outbox enable row level security;
revoke all on private.website_email_outbox from public, anon, authenticated, service_role;

create function private.queue_website_email(p_event_type text, p_source_id uuid, p_payload jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into private.website_email_outbox (event_type, source_id, payload)
    values (p_event_type, p_source_id, p_payload)
    on conflict (event_type, source_id) do nothing;
  return found;
end;
$$;

create function private.get_public_website_pricing()
returns table (amount_minor integer, currency text)
language sql
stable
security definer
set search_path = ''
as $$
  select pricing.amount_minor, pricing.currency
  from public.website_pricing as pricing
  where pricing.id and pricing.published;
$$;

create function private.save_website_pricing(p_amount_minor integer, p_published boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner access is required.' using errcode = '42501';
  end if;
  if p_published is null or p_amount_minor < 0 or (p_published and p_amount_minor is null) then
    raise exception 'Set a valid price before publishing.' using errcode = '22023';
  end if;

  update public.website_pricing
    set amount_minor = p_amount_minor, published = p_published
    where id and (amount_minor, published) is distinct from (p_amount_minor, p_published);
  if found then
    perform private.workflow_audit(
      auth.uid(), null, null, 'website_pricing_saved', 'website_pricing', null,
      pg_catalog.jsonb_build_object('amount_minor', p_amount_minor, 'published', p_published)
    );
  end if;
end;
$$;

create function private.submit_website_lead(
  p_kind text, p_full_name text, p_company_name text, p_work_email text,
  p_phone text, p_job_title text, p_preferred_date date, p_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(pg_catalog.btrim(p_full_name), '');
  v_company text := nullif(pg_catalog.btrim(p_company_name), '');
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(p_work_email)), '');
  v_phone text := nullif(pg_catalog.btrim(p_phone), '');
  v_title text := nullif(pg_catalog.btrim(p_job_title), '');
  v_message text := nullif(pg_catalog.btrim(p_message), '');
  v_hour_count bigint;
  v_day_count bigint;
  v_id uuid;
  v_event text;
begin
  if p_kind is null or p_kind not in ('demo', 'contact')
    or v_name is null or pg_catalog.length(v_name) not between 2 and 120
    or v_company is null or pg_catalog.length(v_company) not between 2 and 160
    or v_email is null or pg_catalog.length(v_email) > 254
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or pg_catalog.length(v_phone) > 40
    or pg_catalog.length(v_title) > 120
    or (p_preferred_date is not null and (not pg_catalog.isfinite(p_preferred_date) or p_preferred_date < current_date))
    or pg_catalog.length(v_message) > 2000
    or (p_kind = 'contact' and v_message is null) then
    raise exception 'Enter valid contact details for this request.' using errcode = '22023';
  end if;

  -- Serialize checks by normalized address so concurrent requests cannot outrun the limits.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_email, 7421));
  select count(*) filter (where lead.created_at >= pg_catalog.now() - interval '1 hour'), count(*)
    into v_hour_count, v_day_count
    from public.website_leads as lead
    where lead.work_email = v_email and lead.created_at >= pg_catalog.now() - interval '24 hours';
  if v_hour_count >= 3 or v_day_count >= 5 then
    raise exception 'Too many requests. Please try again later.' using errcode = 'PT429';
  end if;

  insert into public.website_leads (kind, full_name, company_name, work_email, phone, job_title, preferred_date, message)
    values (p_kind, v_name, v_company, v_email, v_phone, v_title, p_preferred_date, v_message)
    returning id into v_id;

  v_event := case when p_kind = 'demo' then 'website_demo_requested' else 'website_contact_submitted' end;
  insert into public.notifications (scope, type, title, body)
    values (
      'platform', v_event,
      case when p_kind = 'demo' then 'Demo requested' else 'Contact form submitted' end,
      'A new website enquiry is ready to review.'
    );
  perform private.queue_website_email(v_event, v_id, pg_catalog.jsonb_build_object('lead_id', v_id));
  return v_id;
end;
$$;

create function private.update_website_lead_stage(p_lead_id uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner access is required.' using errcode = '42501';
  end if;
  if p_stage is null or p_stage not in (
    'new', 'demo_completed', 'company_registered', 'company_approved',
    'subscription_activated', 'paying_customer', 'closed'
  ) then
    raise exception 'Select a valid lead stage.' using errcode = '22023';
  end if;

  update public.website_leads
    set stage = p_stage
    where id = p_lead_id;
  if not found then
    raise exception 'Lead not found.' using errcode = '22023';
  end if;
  perform private.workflow_audit(
    auth.uid(), null, null, 'website_lead_stage_updated', 'website_lead', p_lead_id,
    pg_catalog.jsonb_build_object('stage', p_stage)
  );
end;
$$;

-- The company registration workflow already creates a platform notification.
create function private.queue_company_registration_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.queue_website_email('company_registration_submitted', new.id,
    pg_catalog.jsonb_build_object('application_id', new.id, 'company_id', new.company_id));
  return new;
end;
$$;

create trigger website_queue_registration after insert on public.company_applications
for each row when (new.status = 'pending')
execute function private.queue_company_registration_email();

create function private.queue_subscription_website_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event text;
  v_title text;
begin
  if new.provider = 'demo' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'active' then
      v_event := 'subscription_activated';
      v_title := 'Subscription activated';
    end if;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_event := 'subscription_cancelled';
    v_title := 'Subscription cancelled';
  elsif (new.cancel_at_period_end and not old.cancel_at_period_end)
    or (new.status = 'cancelling' and old.status <> 'cancelling') then
    v_event := 'subscription_cancellation_requested';
    v_title := 'Subscription cancellation scheduled';
  elsif new.status = 'active' and (old.status <> 'active' or old.provider = 'demo') then
    v_event := 'subscription_activated';
    v_title := 'Subscription activated';
  end if;

  if v_event is null then
    return new;
  end if;
  if private.queue_website_email(v_event, new.id,
    pg_catalog.jsonb_build_object('subscription_id', new.id, 'company_id', new.company_id, 'project_id', new.project_id)
  ) then
    insert into public.notifications (company_id, project_id, scope, type, title, body)
      values (new.company_id, new.project_id, 'platform', v_event, v_title,
        'Review the subscription in the platform workspace.');
  end if;
  return new;
end;
$$;

create trigger website_queue_subscription after insert or update of status, provider, cancel_at_period_end
on public.subscriptions for each row execute function private.queue_subscription_website_event();

create function private.claim_website_email_outbox(p_limit integer)
returns table (
  id uuid, event_type text, source_id uuid, payload jsonb, lease_token uuid, attempt_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'Claim between 1 and 50 messages.' using errcode = '22023';
  end if;

  with exhausted as (
    select queue.id
      from private.website_email_outbox as queue
      where queue.status = 'processing' and queue.lease_expires_at <= v_now and queue.attempt_count = 8
      order by queue.lease_expires_at
      limit p_limit
      for update skip locked
  )
  update private.website_email_outbox as queue
    set status = 'failed', lease_token = null, lease_expires_at = null, last_error = 'Final delivery lease expired.'
    from exhausted
    where queue.id = exhausted.id;

  return query
  with due as (
    select queue.id
      from private.website_email_outbox as queue
      where queue.attempt_count < 8 and (
        (queue.status = 'pending' and queue.available_at <= v_now)
        or (queue.status = 'processing' and queue.lease_expires_at <= v_now)
      )
      order by queue.available_at, queue.created_at, queue.id
      limit p_limit
      for update skip locked
  )
  update private.website_email_outbox as queue
    set status = 'processing',
      attempt_count = queue.attempt_count + 1,
      lease_token = pg_catalog.gen_random_uuid(),
      lease_expires_at = v_now + interval '5 minutes'
    from due
    where queue.id = due.id
    returning queue.id, queue.event_type, queue.source_id, queue.payload, queue.lease_token, queue.attempt_count;
end;
$$;

create function private.finish_website_email_outbox(p_id uuid, p_lease_token uuid, p_sent boolean, p_error text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if p_id is null or p_lease_token is null or p_sent is null then
    raise exception 'A message, lease and delivery outcome are required.' using errcode = '22023';
  end if;

  update private.website_email_outbox as queue
    set status = case when p_sent then 'sent' when queue.attempt_count = 8 then 'failed' else 'pending' end,
      sent_at = case when p_sent then v_now end,
      last_error = case when not p_sent then
        coalesce(pg_catalog.left(nullif(pg_catalog.btrim(p_error), ''), 500), 'Delivery failed.')
      end,
      available_at = case when not p_sent then
        v_now + interval '1 second' * least(3600, 30 * (1 << greatest(0, queue.attempt_count - 1)))
        else queue.available_at
      end,
      lease_token = null,
      lease_expires_at = null
    where queue.id = p_id and queue.status = 'processing'
      and queue.lease_token = p_lease_token and queue.lease_expires_at > v_now;
  return found;
end;
$$;

-- Invoker wrappers expose narrowly scoped operations to the appropriate API roles.
create function public.get_public_website_pricing()
returns table (amount_minor integer, currency text)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_public_website_pricing(); $$;

create function public.save_website_pricing(p_amount_minor integer, p_published boolean)
returns void
language sql security invoker set search_path = ''
as $$ select private.save_website_pricing(p_amount_minor, p_published); $$;

create function public.submit_website_lead(
  p_kind text, p_full_name text, p_company_name text, p_work_email text,
  p_phone text, p_job_title text, p_preferred_date date, p_message text
)
returns uuid
language sql security invoker set search_path = ''
as $$
  select private.submit_website_lead(
    p_kind, p_full_name, p_company_name, p_work_email, p_phone, p_job_title, p_preferred_date, p_message
  );
$$;

create function public.update_website_lead_stage(p_lead_id uuid, p_stage text)
returns void
language sql security invoker set search_path = ''
as $$ select private.update_website_lead_stage(p_lead_id, p_stage); $$;

create function public.claim_website_email_outbox(p_limit integer default 10)
returns table (id uuid, event_type text, source_id uuid, payload jsonb, lease_token uuid, attempt_count integer)
language sql security invoker set search_path = ''
as $$ select * from private.claim_website_email_outbox(p_limit); $$;

create function public.finish_website_email_outbox(
  p_id uuid, p_lease_token uuid, p_sent boolean, p_error text default null
)
returns boolean
language sql security invoker set search_path = ''
as $$ select private.finish_website_email_outbox(p_id, p_lease_token, p_sent, p_error); $$;

revoke all on function
  private.queue_website_email(text, uuid, jsonb),
  private.queue_company_registration_email(),
  private.queue_subscription_website_event(),
  private.get_public_website_pricing(),
  private.save_website_pricing(integer, boolean),
  private.submit_website_lead(text, text, text, text, text, text, date, text),
  private.update_website_lead_stage(uuid, text),
  private.claim_website_email_outbox(integer),
  private.finish_website_email_outbox(uuid, uuid, boolean, text),
  public.get_public_website_pricing(),
  public.save_website_pricing(integer, boolean),
  public.submit_website_lead(text, text, text, text, text, text, date, text),
  public.update_website_lead_stage(uuid, text),
  public.claim_website_email_outbox(integer),
  public.finish_website_email_outbox(uuid, uuid, boolean, text)
from public, anon, authenticated, service_role;

grant execute on function
  private.get_public_website_pricing(),
  private.submit_website_lead(text, text, text, text, text, text, date, text),
  public.get_public_website_pricing(),
  public.submit_website_lead(text, text, text, text, text, text, date, text)
to anon, authenticated;

grant execute on function
  private.save_website_pricing(integer, boolean),
  private.update_website_lead_stage(uuid, text),
  public.save_website_pricing(integer, boolean),
  public.update_website_lead_stage(uuid, text)
to authenticated;

grant usage on schema private to service_role;
grant execute on function
  private.claim_website_email_outbox(integer),
  private.finish_website_email_outbox(uuid, uuid, boolean, text),
  public.claim_website_email_outbox(integer),
  public.finish_website_email_outbox(uuid, uuid, boolean, text)
to service_role;
