-- Ask funding and usage are independent of Core. Internal rows contain structured
-- usage metadata only. The public API projects scope-appropriate aggregates.
create table private.ai_usage_pools (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  project_id uuid,
  label text not null check (char_length(btrim(label)) between 1 and 120),
  created_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects(id, company_id),
  unique (id, company_id),
  unique nulls not distinct (company_id, project_id, label)
);

create table private.ai_allowance_windows (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references private.ai_usage_pools(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  included_messages bigint not null check (included_messages between 0 and 1000000000),
  additional_messages bigint not null default 0 check (additional_messages between 0 and 1000000000),
  used_messages bigint not null default 0 check (used_messages >= 0),
  warning_thresholds integer[] not null default array[50, 75, 90, 95],
  created_at timestamptz not null default now(),
  check (isfinite(starts_at) and isfinite(ends_at) and ends_at > starts_at),
  check (used_messages <= included_messages + additional_messages),
  unique (pool_id, starts_at),
  unique (id, pool_id)
);

create table private.ai_entitlements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  project_id uuid,
  pool_id uuid not null,
  funded_from timestamptz not null,
  funded_until timestamptz not null,
  enabled boolean not null default false,
  pool_window_message_limit bigint check (pool_window_message_limit between 0 and 1000000000),
  changed_at timestamptz not null default now(),
  check (isfinite(funded_from) and isfinite(funded_until) and funded_until > funded_from),
  foreign key (project_id, company_id) references public.projects(id, company_id),
  foreign key (pool_id, company_id) references private.ai_usage_pools(id, company_id),
  unique nulls not distinct (company_id, project_id)
);

create table private.ai_employee_access (
  company_id uuid not null references public.companies(id),
  project_id uuid,
  user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null,
  calendar_month_message_limit bigint check (calendar_month_message_limit between 0 and 1000000000),
  changed_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects(id, company_id),
  unique nulls not distinct (company_id, project_id, user_id)
);

create table private.ai_usage_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  project_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role public.siteflow_role not null,
  entitlement_id uuid not null references private.ai_entitlements(id),
  pool_id uuid not null references private.ai_usage_pools(id),
  window_id uuid not null,
  idempotency_key uuid not null,
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  intent_category text check (intent_category ~ '^[a-z][a-z0-9_]{0,63}$'),
  outcome text check (outcome in ('answered', 'action_completed', 'clarification', 'denied', 'out_of_domain', 'unavailable', 'failed', 'abandoned')),
  completed_actions integer not null default 0 check (completed_actions between 0 and 1000),
  clarification_count integer not null default 0 check (clarification_count between 0 and 1000),
  foreign key (project_id, company_id) references public.projects(id, company_id),
  foreign key (window_id, pool_id) references private.ai_allowance_windows(id, pool_id),
  unique (company_id, actor_id, idempotency_key)
);
create index ai_usage_company_time on private.ai_usage_messages(company_id, started_at, project_id);
create index ai_usage_actor_time on private.ai_usage_messages(company_id, actor_id, started_at, project_id);
create index ai_usage_entitlement_window on private.ai_usage_messages(entitlement_id, window_id);

create table private.ai_provider_requests (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references private.ai_usage_messages(id),
  idempotency_key uuid not null,
  provider text not null check (provider ~ '^[a-z][a-z0-9_-]{0,47}$'),
  model text not null check (model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$'),
  purpose text not null check (purpose in ('intent', 'extraction', 'response', 'image', 'fallback')),
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  outcome text check (outcome in ('success', 'timeout', 'rate_limited', 'provider_error', 'invalid_response', 'abandoned')),
  provider_request_id text check (provider_request_id ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$'),
  input_tokens bigint check (input_tokens between 0 and 1000000000),
  output_tokens bigint check (output_tokens between 0 and 1000000000),
  reasoning_tokens bigint check (reasoning_tokens between 0 and 1000000000),
  image_units bigint check (image_units between 0 and 1000000000),
  latency_ms bigint check (latency_ms between 0 and 86400000),
  estimated_cost_micros bigint check (estimated_cost_micros between 0 and 1000000000000),
  estimated_currency text check (estimated_currency ~ '^[a-z]{3}$'),
  actual_cost_micros bigint check (actual_cost_micros between 0 and 1000000000000),
  actual_currency text check (actual_currency ~ '^[a-z]{3}$'),
  reconciled_at timestamptz,
  check ((estimated_cost_micros is null) = (estimated_currency is null)),
  check ((actual_cost_micros is null) = (actual_currency is null)),
  unique (message_id, idempotency_key)
);
create unique index ai_provider_request_reference on private.ai_provider_requests(provider, provider_request_id)
  where provider_request_id is not null;
create index ai_provider_requests_time on private.ai_provider_requests(started_at, message_id);

create table private.ai_commercial_entries (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  company_id uuid not null references public.companies(id),
  project_id uuid,
  entry_type text not null check (entry_type in ('subscription', 'allowance', 'infrastructure', 'support')),
  amount_minor bigint not null check (amount_minor between 0 and 1000000000000),
  currency text not null check (currency ~ '^[a-z]{3}$'),
  occurred_at timestamptz not null check (isfinite(occurred_at)),
  window_id uuid references private.ai_allowance_windows(id),
  added_messages bigint check (added_messages between 1 and 1000000000),
  check ((entry_type = 'allowance') = (window_id is not null and added_messages is not null)),
  check ((window_id is null) = (added_messages is null)),
  foreign key (project_id, company_id) references public.projects(id, company_id)
);
create index ai_commercial_company_time on private.ai_commercial_entries(company_id, occurred_at, project_id);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'ai_usage_pools', 'ai_allowance_windows', 'ai_entitlements', 'ai_employee_access',
    'ai_usage_messages', 'ai_provider_requests', 'ai_commercial_entries'
  ] loop
    execute format('alter table private.%I enable row level security', table_name);
    execute format('revoke all on private.%I from public, anon, authenticated, service_role', table_name);
  end loop;
end
$$;

-- Actor IDs for metering come from the authenticated server request. This check
-- also works from a server-only RPC whose own JWT is a service credential.
create function private.ai_actor_scope_role(p_company_id uuid, p_project_id uuid, p_actor_id uuid)
returns public.siteflow_role language sql stable set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.company_memberships as cm
      where cm.company_id = p_company_id and cm.user_id = p_actor_id
        and cm.role = 'company_admin' and cm.status = 'approved'
    ) then 'company_admin'::public.siteflow_role
    when p_project_id is not null then (
      select pm.role from public.project_memberships as pm
      where pm.project_id = p_project_id and pm.user_id = p_actor_id and pm.status = 'approved'
    )
  end
  where exists (
    select 1 from auth.users as u
    where u.id = p_actor_id and u.email is not null and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous, false)
      and (u.banned_until is null or u.banned_until <= now())
  )
  and not exists (select 1 from private.platform_role_assignments as owner where owner.user_id = p_actor_id)
  and exists (select 1 from public.companies as c where c.id = p_company_id and c.status = 'approved')
  and (p_project_id is null or exists (
    select 1 from public.projects as p where p.id = p_project_id and p.company_id = p_company_id
  ));
$$;

create function private.ai_current_entitlement(p_company_id uuid, p_project_id uuid, p_actor_id uuid, p_at timestamptz)
returns uuid language sql stable set search_path = ''
as $$
  select e.id
  from private.ai_entitlements as e
  where e.company_id = p_company_id and e.project_id is not distinct from p_project_id
    and e.enabled and e.funded_from <= p_at and p_at < e.funded_until
    and private.ai_actor_scope_role(p_company_id, p_project_id, p_actor_id) is not null
    and not exists (
      select 1 from private.ai_employee_access as a
      where a.company_id = p_company_id and a.user_id = p_actor_id
        and (a.project_id is null or a.project_id = p_project_id) and not a.enabled
    )
    and (p_project_id is null or exists (
      select 1 from public.projects as p
      join public.subscriptions as s on s.project_id = p.id and s.company_id = p.company_id
      where p.id = p_project_id and p.company_id = p_company_id and p.status = 'active'
        and s.status in ('active', 'trialing', 'cancelling')
        and s.current_period_start <= p_at and s.current_period_end > p_at
    ));
$$;

create function private.ai_has_scope_access(p_company_id uuid, p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.ai_current_entitlement(p_company_id, p_project_id, (select auth.uid()), now()) is not null;
$$;

-- Shared company context alone does not authorise project retrieval. Call this
-- alongside the domain-specific record permissions for each target project.
create function private.ai_can_include_project(p_company_id uuid, p_project_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_project_id is not null and private.ai_has_scope_access(p_company_id, null)
    and private.ai_has_scope_access(p_company_id, p_project_id);
$$;

create function private.ai_actor_lock(p_company_id uuid, p_actor_id uuid)
returns void language sql set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'flowgrithm-ai:' || p_company_id::text || ':' || p_actor_id::text, 0
  ));
$$;

create function private.create_ai_usage_pool(p_company_id uuid, p_project_id uuid, p_label text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into private.ai_usage_pools(company_id, project_id, label)
  values (p_company_id, p_project_id, btrim(p_label))
  on conflict (company_id, project_id, label) do update set label = excluded.label
  returning id into v_id;
  return v_id;
end
$$;

create function private.open_ai_allowance_window(
  p_pool_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_included_messages bigint, p_warning_thresholds integer[]
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_thresholds integer[];
  v_existing private.ai_allowance_windows%rowtype;
  v_id uuid;
begin
  perform 1 from private.ai_usage_pools where id = p_pool_id for update;
  if not found then raise exception 'AI usage pool unavailable.' using errcode = '22023'; end if;
  if p_starts_at is null or p_ends_at is null or not isfinite(p_starts_at) or not isfinite(p_ends_at)
    or p_starts_at >= p_ends_at or p_included_messages is null or p_included_messages < 0 then
    raise exception 'Enter a valid allowance window and message count.' using errcode = '22023';
  end if;
  if p_warning_thresholds is null or cardinality(p_warning_thresholds) > 12 or exists (
    select 1 from unnest(p_warning_thresholds) as threshold where threshold is null or threshold not between 1 and 100
  ) then raise exception 'Enter valid allowance warning thresholds.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct threshold order by threshold), array[]::integer[]) into v_thresholds
    from unnest(p_warning_thresholds) as threshold;

  select * into v_existing from private.ai_allowance_windows where pool_id = p_pool_id and starts_at = p_starts_at;
  if found and v_existing.ends_at = p_ends_at and v_existing.included_messages = p_included_messages
    and v_existing.warning_thresholds = v_thresholds then return v_existing.id; end if;
  if exists (
    select 1 from private.ai_allowance_windows
    where pool_id = p_pool_id and starts_at < p_ends_at and ends_at > p_starts_at
  ) then raise exception 'Allowance windows must not overlap.' using errcode = '22023'; end if;

  insert into private.ai_allowance_windows(pool_id, starts_at, ends_at, included_messages, warning_thresholds)
  values (p_pool_id, p_starts_at, p_ends_at, p_included_messages, v_thresholds)
  returning id into v_id;
  return v_id;
end
$$;

create function private.provision_ai_entitlement(
  p_company_id uuid, p_project_id uuid, p_pool_id uuid, p_funded_from timestamptz,
  p_funded_until timestamptz, p_pool_window_message_limit bigint
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  perform 1 from private.ai_usage_pools as pool
    where pool.id = p_pool_id and pool.company_id = p_company_id
      and (pool.project_id is null or pool.project_id = p_project_id) for update;
  if not found then raise exception 'The allowance pool is outside the entitlement scope.' using errcode = '22023'; end if;

  insert into private.ai_entitlements(company_id, project_id, pool_id, funded_from, funded_until, pool_window_message_limit)
  values (p_company_id, p_project_id, p_pool_id, p_funded_from, p_funded_until, p_pool_window_message_limit)
  on conflict (company_id, project_id) do update
    set pool_id = excluded.pool_id, funded_from = excluded.funded_from, funded_until = excluded.funded_until,
      pool_window_message_limit = excluded.pool_window_message_limit, changed_at = clock_timestamp()
  returning id into v_id;
  return v_id;
end
$$;

create function private.update_ai_scope_access(p_company_id uuid, p_project_id uuid, p_enabled boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_id uuid;
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company AI administration is unavailable.' using errcode = '42501';
  end if;
  if p_enabled is null then raise exception 'Choose an AI access state.' using errcode = '22023'; end if;

  update private.ai_entitlements set enabled = p_enabled, changed_at = clock_timestamp()
    where company_id = p_company_id and project_id is not distinct from p_project_id
    returning id into v_id;
  if not found then raise exception 'Funded AI access is unavailable for this scope.' using errcode = '55000'; end if;

  perform private.workflow_audit(v_actor, p_company_id, p_project_id, 'ai_scope_access_updated',
    'ai_entitlement', v_id, jsonb_build_object('enabled', p_enabled));
  return v_id;
end
$$;

create function private.update_ai_employee_access(
  p_company_id uuid, p_project_id uuid, p_user_id uuid, p_enabled boolean, p_calendar_month_message_limit bigint
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := private.workflow_actor();
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company AI administration is unavailable.' using errcode = '42501';
  end if;
  if p_user_id is null or p_enabled is null then
    raise exception 'Choose an employee and AI access state.' using errcode = '22023';
  end if;
  perform private.ai_actor_lock(p_company_id, p_user_id);

  if p_project_id is not null then
    if private.ai_actor_scope_role(p_company_id, p_project_id, p_user_id) is null then
      raise exception 'This employee is unavailable for the project.' using errcode = '42501';
    end if;
  elsif private.ai_actor_scope_role(p_company_id, null, p_user_id) is null and not exists (
    select 1 from public.project_memberships as pm
    join public.projects as p on p.id = pm.project_id
    where p.company_id = p_company_id and pm.user_id = p_user_id and pm.status = 'approved'
      and private.ai_actor_scope_role(p_company_id, p.id, p_user_id) is not null
  ) then
    raise exception 'This employee is unavailable for the company.' using errcode = '42501';
  end if;

  insert into private.ai_employee_access(company_id, project_id, user_id, enabled, calendar_month_message_limit)
  values (p_company_id, p_project_id, p_user_id, p_enabled, p_calendar_month_message_limit)
  on conflict (company_id, project_id, user_id) do update
    set enabled = excluded.enabled, calendar_month_message_limit = excluded.calendar_month_message_limit,
      changed_at = clock_timestamp();

  perform private.workflow_audit(v_actor, p_company_id, p_project_id, 'ai_employee_access_updated',
    'ai_employee_access', p_user_id,
    jsonb_build_object('enabled', p_enabled, 'calendar_month_message_limit', p_calendar_month_message_limit));
end
$$;

create function private.ai_window_summary(p_window private.ai_allowance_windows)
returns jsonb language sql immutable set search_path = ''
as $$
  select case when p_window.id is null then null else jsonb_build_object(
    'starts_at', p_window.starts_at, 'ends_at', p_window.ends_at,
    'included_messages', p_window.included_messages, 'additional_messages', p_window.additional_messages,
    'used_messages', p_window.used_messages, 'remaining_messages',
      p_window.included_messages + p_window.additional_messages - p_window.used_messages,
    'warning_threshold', (select max(threshold) from unnest(p_window.warning_thresholds) as threshold
      where 100 * p_window.used_messages >= threshold * (p_window.included_messages + p_window.additional_messages))
  ) end;
$$;

create function private.reserve_ai_message(
  p_company_id uuid, p_project_id uuid, p_actor_id uuid, p_idempotency_key uuid, p_intent_category text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_month_start timestamptz;
  v_entitlement private.ai_entitlements%rowtype;
  v_window private.ai_allowance_windows%rowtype;
  v_existing private.ai_usage_messages%rowtype;
  v_role public.siteflow_role;
  v_message_id uuid;
begin
  if p_company_id is null or p_actor_id is null or p_idempotency_key is null then
    raise exception 'Enter a valid message scope and submission key.' using errcode = '22023';
  end if;
  perform private.ai_actor_lock(p_company_id, p_actor_id);

  select * into v_entitlement from private.ai_entitlements
  where id = private.ai_current_entitlement(p_company_id, p_project_id, p_actor_id, v_now);
  if not found then return jsonb_build_object('allowed', false, 'reason', 'scope_unavailable'); end if;

  -- Pool-first locking matches the funding and top-up paths. The eligibility
  -- check runs again after any wait, including an entitlement changing pools.
  perform 1 from private.ai_usage_pools where id = v_entitlement.pool_id for update;
  if not found then return jsonb_build_object('allowed', false, 'reason', 'scope_unavailable'); end if;
  v_now := clock_timestamp();
  select * into v_entitlement from private.ai_entitlements
    where id = private.ai_current_entitlement(p_company_id, p_project_id, p_actor_id, v_now)
      and pool_id = v_entitlement.pool_id for share;
  if not found then return jsonb_build_object('allowed', false, 'reason', 'scope_unavailable'); end if;
  v_role := private.ai_actor_scope_role(p_company_id, p_project_id, p_actor_id);
  if v_role is null then return jsonb_build_object('allowed', false, 'reason', 'scope_unavailable'); end if;

  select * into v_existing from private.ai_usage_messages
    where company_id = p_company_id and actor_id = p_actor_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.project_id is distinct from p_project_id or v_existing.intent_category is distinct from p_intent_category then
      raise exception 'The submission key belongs to a different AI request.' using errcode = '23505';
    end if;
    return jsonb_build_object('allowed', true, 'created', false, 'message_id', v_existing.id, 'outcome', v_existing.outcome);
  end if;

  select * into v_window from private.ai_allowance_windows
    where pool_id = v_entitlement.pool_id and starts_at <= v_now and v_now < ends_at for update;
  if not found then return jsonb_build_object('allowed', false, 'reason', 'window_unavailable'); end if;
  if v_window.used_messages >= v_window.included_messages + v_window.additional_messages then
    return jsonb_build_object('allowed', false, 'reason', 'pool_exhausted');
  end if;
  if v_entitlement.pool_window_message_limit is not null and (
    select count(*) from private.ai_usage_messages where entitlement_id = v_entitlement.id and window_id = v_window.id
  ) >= v_entitlement.pool_window_message_limit then
    return jsonb_build_object('allowed', false, 'reason', 'scope_limit_reached');
  end if;

  v_month_start := date_trunc('month', v_now at time zone 'Europe/London') at time zone 'Europe/London';
  if exists (
    select 1 from private.ai_employee_access as a
    where a.company_id = p_company_id and a.user_id = p_actor_id and a.calendar_month_message_limit is not null
      and (a.project_id is null or a.project_id = p_project_id)
      and (select count(*) from private.ai_usage_messages as m
        where m.company_id = p_company_id and m.actor_id = p_actor_id and m.started_at >= v_month_start
          and (a.project_id is null or m.project_id = p_project_id)) >= a.calendar_month_message_limit
  ) then return jsonb_build_object('allowed', false, 'reason', 'employee_limit_reached'); end if;

  insert into private.ai_usage_messages(
    company_id, project_id, actor_id, actor_role, entitlement_id, pool_id, window_id,
    idempotency_key, started_at, intent_category
  ) values (
    p_company_id, p_project_id, p_actor_id, v_role, v_entitlement.id, v_window.pool_id, v_window.id,
    p_idempotency_key, v_now, p_intent_category
  ) returning id into v_message_id;
  update private.ai_allowance_windows set used_messages = used_messages + 1 where id = v_window.id
    returning * into v_window;

  return jsonb_build_object('allowed', true, 'created', true, 'message_id', v_message_id,
    'allowance', private.ai_window_summary(v_window));
end
$$;

create function private.finish_ai_message(
  p_message_id uuid, p_outcome text, p_completed_actions integer, p_clarification_count integer
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_message private.ai_usage_messages%rowtype;
begin
  if p_outcome is null or p_outcome not in ('answered', 'action_completed', 'clarification', 'denied', 'out_of_domain', 'unavailable', 'failed', 'abandoned')
    or p_completed_actions is null or p_clarification_count is null
    or (p_outcome = 'action_completed') <> (p_completed_actions > 0) then
    raise exception 'Enter a valid AI message outcome.' using errcode = '22023';
  end if;
  select * into v_message from private.ai_usage_messages where id = p_message_id for update;
  if not found then raise exception 'AI message unavailable.' using errcode = '22023'; end if;
  if v_message.completed_at is not null then
    if (v_message.outcome, v_message.completed_actions, v_message.clarification_count)
      is distinct from (p_outcome, p_completed_actions, p_clarification_count) then
      raise exception 'The AI message already has a different outcome.' using errcode = '23505';
    end if;
    return false;
  end if;
  update private.ai_usage_messages set outcome = p_outcome, completed_at = clock_timestamp(),
    completed_actions = p_completed_actions, clarification_count = p_clarification_count
    where id = p_message_id;
  return true;
end
$$;

create function private.start_ai_provider_call(
  p_message_id uuid, p_idempotency_key uuid, p_provider text, p_model text, p_purpose text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_message private.ai_usage_messages%rowtype;
  v_request private.ai_provider_requests%rowtype;
  v_id uuid;
begin
  select * into v_message from private.ai_usage_messages where id = p_message_id for update;
  if not found then return jsonb_build_object('claimed', false, 'reason', 'message_unavailable'); end if;
  select * into v_request from private.ai_provider_requests
    where message_id = p_message_id and idempotency_key = p_idempotency_key;
  if found then
    if (v_request.provider, v_request.model, v_request.purpose) is distinct from (p_provider, p_model, p_purpose) then
      raise exception 'The provider call key belongs to a different request.' using errcode = '23505';
    end if;
    return jsonb_build_object('claimed', false, 'call_id', v_request.id, 'outcome', v_request.outcome);
  end if;
  if v_message.completed_at is not null
    or private.ai_current_entitlement(v_message.company_id, v_message.project_id, v_message.actor_id, clock_timestamp())
      is distinct from v_message.entitlement_id
    or not exists (
      select 1 from private.ai_allowance_windows as w
      join private.ai_entitlements as e on e.id = v_message.entitlement_id and e.pool_id = w.pool_id
      where w.id = v_message.window_id and w.ends_at > clock_timestamp()
    ) then return jsonb_build_object('claimed', false, 'reason', 'message_unavailable'); end if;

  insert into private.ai_provider_requests(message_id, idempotency_key, provider, model, purpose)
  values (p_message_id, p_idempotency_key, p_provider, p_model, p_purpose) returning id into v_id;
  return jsonb_build_object('claimed', true, 'call_id', v_id);
end
$$;

create function private.finish_ai_provider_call(
  p_call_id uuid, p_outcome text, p_provider_request_id text, p_input_tokens bigint,
  p_output_tokens bigint, p_reasoning_tokens bigint, p_image_units bigint, p_latency_ms bigint,
  p_estimated_cost_micros bigint, p_estimated_currency text, p_actual_cost_micros bigint, p_actual_currency text
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_call private.ai_provider_requests%rowtype;
begin
  if p_outcome is null or p_outcome not in ('success', 'timeout', 'rate_limited', 'provider_error', 'invalid_response', 'abandoned') then
    raise exception 'Enter a valid provider outcome.' using errcode = '22023';
  end if;
  select * into v_call from private.ai_provider_requests where id = p_call_id for update;
  if not found then raise exception 'Provider call unavailable.' using errcode = '22023'; end if;
  if v_call.completed_at is not null then
    if (v_call.outcome, v_call.provider_request_id, v_call.input_tokens, v_call.output_tokens, v_call.reasoning_tokens,
      v_call.image_units, v_call.latency_ms, v_call.estimated_cost_micros, v_call.estimated_currency)
      is distinct from (p_outcome, p_provider_request_id, p_input_tokens, p_output_tokens, p_reasoning_tokens,
      p_image_units, p_latency_ms, p_estimated_cost_micros, p_estimated_currency)
      or (p_actual_cost_micros is not null and (v_call.actual_cost_micros, v_call.actual_currency)
        is distinct from (p_actual_cost_micros, p_actual_currency)) then
      raise exception 'The provider call already has different recorded metrics.' using errcode = '23505';
    end if;
    return false;
  end if;

  update private.ai_provider_requests set
    completed_at = clock_timestamp(), outcome = p_outcome, provider_request_id = p_provider_request_id,
    input_tokens = p_input_tokens, output_tokens = p_output_tokens, reasoning_tokens = p_reasoning_tokens,
    image_units = p_image_units, latency_ms = p_latency_ms, estimated_cost_micros = p_estimated_cost_micros,
    estimated_currency = p_estimated_currency, actual_cost_micros = p_actual_cost_micros, actual_currency = p_actual_currency,
    reconciled_at = case when p_actual_cost_micros is not null then clock_timestamp() end
  where id = p_call_id;
  return true;
end
$$;

create function private.reconcile_ai_provider_cost(p_call_id uuid, p_actual_cost_micros bigint, p_currency text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_call private.ai_provider_requests%rowtype;
begin
  if p_actual_cost_micros is null or p_currency is null then
    raise exception 'Enter a reconciled cost and currency.' using errcode = '22023';
  end if;
  select * into v_call from private.ai_provider_requests where id = p_call_id for update;
  if not found or v_call.completed_at is null then raise exception 'Completed provider call unavailable.' using errcode = '22023'; end if;
  if v_call.reconciled_at is not null then
    if (v_call.actual_cost_micros, v_call.actual_currency) is distinct from (p_actual_cost_micros, p_currency) then
      raise exception 'A reconciled cost is already recorded for the call.' using errcode = '23505';
    end if;
    return false;
  end if;
  update private.ai_provider_requests set actual_cost_micros = p_actual_cost_micros,
    actual_currency = p_currency, reconciled_at = clock_timestamp() where id = p_call_id;
  return true;
end
$$;

create function private.record_ai_commercial_entry(
  p_idempotency_key uuid, p_company_id uuid, p_project_id uuid, p_entry_type text,
  p_amount_minor bigint, p_currency text, p_occurred_at timestamptz,
  p_window_id uuid, p_added_messages bigint
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_existing private.ai_commercial_entries%rowtype;
  v_id uuid;
begin
  if p_idempotency_key is null or p_company_id is null or p_entry_type is null
    or p_entry_type not in ('subscription', 'allowance', 'infrastructure', 'support') then
    raise exception 'Enter a valid commercial entry and submission key.' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('flowgrithm-ai-commercial:' || p_idempotency_key::text, 0));
  select * into v_existing from private.ai_commercial_entries where idempotency_key = p_idempotency_key;
  if found then
    if (v_existing.company_id, v_existing.project_id, v_existing.entry_type, v_existing.amount_minor, v_existing.currency,
      v_existing.occurred_at, v_existing.window_id, v_existing.added_messages)
      is distinct from (p_company_id, p_project_id, p_entry_type, p_amount_minor, p_currency, p_occurred_at, p_window_id, p_added_messages) then
      raise exception 'The commercial submission key has different details.' using errcode = '23505';
    end if;
    return v_existing.id;
  end if;

  if p_entry_type = 'allowance' then
    perform 1 from private.ai_allowance_windows as w
      join private.ai_usage_pools as p on p.id = w.pool_id
      where w.id = p_window_id and p.company_id = p_company_id
        and (p.project_id is null or p.project_id = p_project_id) for update of p;
    if not found then raise exception 'The allowance window is outside this commercial scope.' using errcode = '22023'; end if;
    update private.ai_allowance_windows set additional_messages = additional_messages + p_added_messages
      where id = p_window_id;
  end if;

  insert into private.ai_commercial_entries(
    idempotency_key, company_id, project_id, entry_type, amount_minor, currency, occurred_at, window_id, added_messages
  ) values (
    p_idempotency_key, p_company_id, p_project_id, p_entry_type, p_amount_minor, p_currency, p_occurred_at, p_window_id, p_added_messages
  ) returning id into v_id;
  return v_id;
end
$$;

create function private.ai_scope_enabled(p_entitlement private.ai_entitlements, p_at timestamptz)
returns boolean language sql stable set search_path = ''
as $$
  select p_entitlement.id is not null and p_entitlement.enabled
    and p_entitlement.funded_from <= p_at and p_at < p_entitlement.funded_until
    and exists (select 1 from public.companies as c where c.id = p_entitlement.company_id and c.status = 'approved')
    and (p_entitlement.project_id is null or exists (
      select 1 from public.projects as p join public.subscriptions as s
        on s.project_id = p.id and s.company_id = p.company_id
      where p.id = p_entitlement.project_id and p.company_id = p_entitlement.company_id and p.status = 'active'
        and s.status in ('active', 'trialing', 'cancelling')
        and s.current_period_start <= p_at and s.current_period_end > p_at
    ));
$$;

create function private.my_ai_usage(p_company_id uuid, p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_now timestamptz := now();
  v_day timestamptz := date_trunc('day', v_now at time zone 'Europe/London') at time zone 'Europe/London';
  v_week timestamptz := date_trunc('week', v_now at time zone 'Europe/London') at time zone 'Europe/London';
  v_month timestamptz := date_trunc('month', v_now at time zone 'Europe/London') at time zone 'Europe/London';
  v_entitlement private.ai_entitlements%rowtype;
  v_window private.ai_allowance_windows%rowtype;
  v_remaining bigint;
  v_scope_remaining bigint;
begin
  if private.ai_actor_scope_role(p_company_id, p_project_id, v_actor) is null then
    raise exception 'This AI usage scope is unavailable.' using errcode = '42501';
  end if;

  select * into v_entitlement from private.ai_entitlements
    where company_id = p_company_id and project_id is not distinct from p_project_id;
  select * into v_window from private.ai_allowance_windows
    where pool_id = v_entitlement.pool_id and starts_at <= v_now and ends_at > v_now;
  select min(greatest(0, a.calendar_month_message_limit - (
    select count(*) from private.ai_usage_messages as m
      where m.company_id = p_company_id and m.actor_id = v_actor and m.started_at >= v_month
        and (a.project_id is null or m.project_id = p_project_id)
  ))) into v_remaining
  from private.ai_employee_access as a
  where a.company_id = p_company_id and a.user_id = v_actor and (a.project_id is null or a.project_id = p_project_id)
    and a.calendar_month_message_limit is not null;

  if v_entitlement.pool_window_message_limit is not null and v_window.id is not null then
    select greatest(0, v_entitlement.pool_window_message_limit - count(*)) into v_scope_remaining
    from private.ai_usage_messages where entitlement_id = v_entitlement.id and window_id = v_window.id;
  end if;

  return (
    select jsonb_build_object(
      'company_id', p_company_id, 'project_id', p_project_id,
      'enabled', private.ai_has_scope_access(p_company_id, p_project_id),
      'allowance', private.ai_window_summary(v_window),
      'scope_messages_remaining', v_scope_remaining,
      'employee_messages_remaining', v_remaining,
      'messages_today', count(*) filter (where started_at >= v_day),
      'messages_week', count(*) filter (where started_at >= v_week),
      'messages_month', count(*) filter (where started_at >= v_month),
      'questions_answered_month', count(*) filter (where started_at >= v_month and outcome = 'answered'),
      'actions_completed_month', coalesce(sum(completed_actions) filter (where started_at >= v_month), 0)
    )
    from private.ai_usage_messages
    where company_id = p_company_id and project_id is not distinct from p_project_id
      and actor_id = v_actor and started_at >= least(v_month, v_week)
  );
end
$$;

create function private.company_ai_usage(p_company_id uuid, p_project_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[])
    or (p_project_id is not null and not exists (
      select 1 from public.projects as p where p.id = p_project_id and p.company_id = p_company_id
    )) then raise exception 'Company AI usage is unavailable.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from >= p_to then
    raise exception 'Enter a valid AI usage date range.' using errcode = '22023';
  end if;

  return (
    with usage as materialized (
      select m.project_id, m.actor_id, m.actor_role, m.outcome, m.completed_actions
      from private.ai_usage_messages as m
      where m.company_id = p_company_id and (p_project_id is null or m.project_id = p_project_id)
        and m.started_at >= p_from and m.started_at < p_to
    ), entitlements as materialized (
      select e.*, private.ai_scope_enabled(e, now()) as available
      from private.ai_entitlements as e
      where e.company_id = p_company_id and (p_project_id is null or e.project_id = p_project_id)
    ), candidates as (
      select e.project_id, cm.user_id from entitlements as e
      join public.company_memberships as cm on cm.company_id = e.company_id and cm.status = 'approved'
      where e.available and cm.role = 'company_admin'
      union
      select e.project_id, pm.user_id from entitlements as e
      join public.project_memberships as pm on pm.project_id = e.project_id and pm.status = 'approved'
      where e.available
    ), eligible_employees as (
      select project_id, user_id from candidates
      where private.ai_current_entitlement(p_company_id, project_id, user_id, now()) is not null
    ), by_scope as (
      select project_id, count(*) as messages, count(distinct actor_id) as active_users,
        sum(completed_actions) as completed_actions from usage group by project_id
    ), by_role as (
      select actor_role as role, count(*) as messages, sum(completed_actions) as completed_actions from usage group by actor_role
    ), by_employee as (
      select actor_id as user_id, count(*) as messages, sum(completed_actions) as completed_actions
      from usage where actor_id is not null group by actor_id
    ), charges as (
      select c.currency, sum(c.amount_minor) filter (where c.entry_type = 'subscription') as subscription_minor,
        sum(c.amount_minor) filter (where c.entry_type = 'allowance') as allowance_minor
      from private.ai_commercial_entries as c
      where c.company_id = p_company_id and (p_project_id is null or c.project_id = p_project_id)
        and c.occurred_at >= p_from and c.occurred_at < p_to and c.entry_type in ('subscription', 'allowance')
      group by c.currency
    )
    select jsonb_build_object(
      'from', p_from, 'to', p_to, 'messages', count(*), 'active_users', count(distinct actor_id),
      'questions_answered', count(*) filter (where outcome = 'answered'), 'completed_actions', coalesce(sum(completed_actions), 0),
      'entitlements', coalesce((select jsonb_agg(jsonb_build_object(
        'project_id', e.project_id, 'enabled', e.available, 'enabled_setting', e.enabled, 'funded_until', e.funded_until,
        'pool_window_message_limit', e.pool_window_message_limit, 'allowance', private.ai_window_summary(w)
      ) order by e.project_id nulls first) from entitlements as e left join private.ai_allowance_windows as w
        on w.pool_id = e.pool_id and w.starts_at <= now() and w.ends_at > now()), '[]'::jsonb),
      'ai_enabled_employees', (select count(distinct user_id) from eligible_employees),
      'eligible_employees', coalesce((select jsonb_agg(to_jsonb(a)) from eligible_employees as a), '[]'::jsonb),
      'by_scope', coalesce((select jsonb_agg(to_jsonb(a)) from by_scope as a), '[]'::jsonb),
      'by_role', coalesce((select jsonb_agg(to_jsonb(a)) from by_role as a), '[]'::jsonb),
      'by_employee', coalesce((select jsonb_agg(to_jsonb(a)) from by_employee as a), '[]'::jsonb),
      'employee_controls', coalesce((select jsonb_agg(jsonb_build_object(
        'project_id', a.project_id, 'user_id', a.user_id, 'enabled', a.enabled,
        'calendar_month_message_limit', a.calendar_month_message_limit
      )) from private.ai_employee_access as a where a.company_id = p_company_id and
        (p_project_id is null or a.project_id = p_project_id or a.project_id is null)), '[]'::jsonb),
      'charges', coalesce((select jsonb_agg(to_jsonb(a)) from charges as a), '[]'::jsonb)
    )
    from usage
  );
end
$$;

create function private.platform_ai_usage(p_from timestamptz, p_to timestamptz, p_company_id uuid, p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_platform_owner() then
    raise exception 'Platform AI usage is unavailable.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from >= p_to then
    raise exception 'Enter a valid AI usage date range.' using errcode = '22023';
  end if;

  return (
    with usage as materialized (
      select m.company_id, m.project_id, m.actor_id, m.actor_role, m.outcome, m.completed_actions
      from private.ai_usage_messages as m
      where (p_company_id is null or m.company_id = p_company_id)
        and (p_project_id is null or m.project_id = p_project_id)
        and m.started_at >= p_from and m.started_at < p_to
    ), calls as materialized (
      select m.company_id, m.project_id, m.actor_role, pr.*
      from private.ai_provider_requests as pr join private.ai_usage_messages as m on m.id = pr.message_id
      where (p_company_id is null or m.company_id = p_company_id)
        and (p_project_id is null or m.project_id = p_project_id)
        and pr.started_at >= p_from and pr.started_at < p_to
    ), enabled as (
      select e.company_id, e.project_id from private.ai_entitlements as e
      where (p_company_id is null or e.company_id = p_company_id)
        and (p_project_id is null or e.project_id = p_project_id) and private.ai_scope_enabled(e, now())
    ), usage_totals as (
      select count(*) as messages, count(distinct actor_id) as active_users,
        count(*) filter (where outcome = 'answered') as questions_answered,
        coalesce(sum(completed_actions), 0) as completed_actions from usage
    ), call_totals as (
      select count(*) as provider_requests, sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
        sum(reasoning_tokens) as reasoning_tokens, sum(image_units) as image_units,
        count(*) filter (where actual_cost_micros is null and estimated_cost_micros is null) as calls_missing_cost,
        count(*) filter (where completed_at is null) as calls_pending,
        count(*) filter (where outcome = 'rate_limited') as rate_limit_events,
        count(*) filter (where outcome in ('timeout', 'provider_error', 'invalid_response')) as provider_errors
      from calls
    ), by_model as (
      select provider, model, count(*) as requests, sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
        sum(reasoning_tokens) as reasoning_tokens, sum(image_units) as image_units,
        round(avg(latency_ms)) as average_latency_ms from calls group by provider, model
    ), scope_keys as (
      select company_id, project_id, actor_role from usage
      union select company_id, project_id, actor_role from calls
    ), scope_messages as (
      select company_id, project_id, actor_role, count(*) as messages, sum(completed_actions) as completed_actions
      from usage group by company_id, project_id, actor_role
    ), scope_calls as (
      select company_id, project_id, actor_role, count(*) as provider_requests
      from calls group by company_id, project_id, actor_role
    ), scope_cost as (
      select company_id, project_id, actor_role, coalesce(actual_currency, estimated_currency) as currency,
        sum(coalesce(actual_cost_micros, estimated_cost_micros)) as economic_cost_micros
      from calls where coalesce(actual_currency, estimated_currency) is not null
      group by company_id, project_id, actor_role, coalesce(actual_currency, estimated_currency)
    ), by_scope as (
      select k.company_id, k.project_id, k.actor_role as role,
        coalesce(m.messages, 0) as messages, coalesce(m.completed_actions, 0) as completed_actions,
        coalesce(c.provider_requests, 0) as provider_requests, coalesce((
          select jsonb_agg(jsonb_build_object('currency', sc.currency, 'economic_cost_micros', sc.economic_cost_micros)
            order by sc.currency)
          from scope_cost as sc where sc.company_id = k.company_id and sc.actor_role = k.actor_role
            and sc.project_id is not distinct from k.project_id
        ), '[]'::jsonb) as costs
      from scope_keys as k left join scope_messages as m on m.company_id = k.company_id and m.actor_role = k.actor_role
        and m.project_id is not distinct from k.project_id
      left join scope_calls as c on c.company_id = k.company_id and c.actor_role = k.actor_role
        and c.project_id is not distinct from k.project_id
    ), cost_entries as (
      select estimated_currency as currency, 'estimated' as amount_type, estimated_cost_micros as amount from calls
        where estimated_cost_micros is not null
      union all select actual_currency, 'actual', actual_cost_micros from calls where actual_cost_micros is not null
      union all select coalesce(actual_currency, estimated_currency), 'economic',
        coalesce(actual_cost_micros, estimated_cost_micros) from calls
        where coalesce(actual_cost_micros, estimated_cost_micros) is not null
    ), costs as (
      select currency, sum(amount) filter (where amount_type = 'estimated') as estimated_cost_micros,
        sum(amount) filter (where amount_type = 'actual') as actual_cost_micros,
        sum(amount) filter (where amount_type = 'economic') as economic_cost_micros
      from cost_entries group by currency
    ), commercial as (
      select c.currency, sum(c.amount_minor) filter (where c.entry_type = 'subscription') as subscription_revenue_minor,
        sum(c.amount_minor) filter (where c.entry_type = 'allowance') as allowance_revenue_minor,
        sum(c.amount_minor) filter (where c.entry_type = 'infrastructure') as infrastructure_minor,
        sum(c.amount_minor) filter (where c.entry_type = 'support') as support_minor
      from private.ai_commercial_entries as c
      where (p_company_id is null or c.company_id = p_company_id)
        and (p_project_id is null or c.project_id = p_project_id)
        and c.occurred_at >= p_from and c.occurred_at < p_to group by c.currency
    ), economic_currencies as (
      select currency from costs where economic_cost_micros is not null
      union select currency from commercial where subscription_revenue_minor is not null or allowance_revenue_minor is not null
    ), contribution as (
      select ec.currency, t.calls_missing_cost = 0 and (select count(*) from economic_currencies) = 1 as complete,
        (coalesce(com.subscription_revenue_minor, 0) + coalesce(com.allowance_revenue_minor, 0)) * 10000 as revenue_micros,
        coalesce(c.economic_cost_micros, 0) as api_cost_micros,
        u.completed_actions,
        com.subscription_revenue_minor is not null or com.allowance_revenue_minor is not null as revenue_recorded
      from economic_currencies as ec cross join call_totals as t cross join usage_totals as u
      left join costs as c on c.currency = ec.currency
      left join commercial as com on com.currency = ec.currency
    )
    select jsonb_build_object(
      'from', p_from, 'to', p_to,
      'enabled_companies', (select count(distinct company_id) from enabled),
      'enabled_projects', (select count(distinct project_id) from enabled),
      'messages', u.messages, 'active_users', u.active_users,
      'questions_answered', u.questions_answered, 'completed_actions', u.completed_actions,
      'provider_requests', t.provider_requests, 'input_tokens', t.input_tokens, 'output_tokens', t.output_tokens,
      'reasoning_tokens', t.reasoning_tokens, 'image_units', t.image_units,
      'calls_missing_cost', t.calls_missing_cost, 'calls_pending', t.calls_pending,
      'rate_limit_events', t.rate_limit_events, 'provider_errors', t.provider_errors,
      'by_model', coalesce((select jsonb_agg(to_jsonb(m) order by m.provider, m.model) from by_model as m), '[]'::jsonb),
      'by_scope', coalesce((select jsonb_agg(to_jsonb(s) order by s.company_id, s.project_id nulls first, s.role) from by_scope as s), '[]'::jsonb),
      'costs', coalesce((select jsonb_agg(to_jsonb(c) order by c.currency) from costs as c), '[]'::jsonb),
      'commercial', coalesce((select jsonb_agg(to_jsonb(c) order by c.currency) from commercial as c), '[]'::jsonb),
      'contribution', coalesce((select jsonb_agg(jsonb_build_object(
        'currency', c.currency, 'complete', c.complete,
        'contribution_after_api_micros', case when c.complete and c.revenue_recorded then c.revenue_micros - c.api_cost_micros end,
        'ai_contribution_margin_percent', case when c.complete and c.revenue_micros > 0
          then round(100 * (c.revenue_micros - c.api_cost_micros) / c.revenue_micros, 2) end,
        'api_cost_per_completed_action_micros', case when c.complete and c.completed_actions > 0
          then round(c.api_cost_micros / c.completed_actions, 0) end
      ) order by c.currency) from contribution as c), '[]'::jsonb)
    )
    from call_totals as t cross join usage_totals as u
  );
end
$$;

-- The Data API exposes only these checked projections and backend operations.
-- Browser credentials cannot reserve budget, create provider calls or post charges.
grant usage on schema private to service_role;
revoke all on function private.ai_actor_scope_role(uuid, uuid, uuid),
  private.ai_current_entitlement(uuid, uuid, uuid, timestamptz),
  private.ai_actor_lock(uuid, uuid),
  private.ai_window_summary(private.ai_allowance_windows),
  private.ai_scope_enabled(private.ai_entitlements, timestamptz)
  from public, anon, authenticated, service_role;

create function public.ai_has_scope_access(
  p_company_id uuid,
  p_project_id uuid default null
)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.ai_has_scope_access(p_company_id, p_project_id); $$;
revoke all on function public.ai_has_scope_access(uuid, uuid), private.ai_has_scope_access(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.ai_has_scope_access(uuid, uuid), private.ai_has_scope_access(uuid, uuid) to authenticated;

create function public.ai_can_include_project(
  p_company_id uuid,
  p_project_id uuid
)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.ai_can_include_project(p_company_id, p_project_id); $$;
revoke all on function public.ai_can_include_project(uuid, uuid), private.ai_can_include_project(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.ai_can_include_project(uuid, uuid), private.ai_can_include_project(uuid, uuid) to authenticated;

create function public.update_ai_scope_access(
  p_company_id uuid,
  p_project_id uuid,
  p_enabled boolean
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.update_ai_scope_access(p_company_id, p_project_id, p_enabled); $$;
revoke all on function public.update_ai_scope_access(uuid, uuid, boolean), private.update_ai_scope_access(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.update_ai_scope_access(uuid, uuid, boolean), private.update_ai_scope_access(uuid, uuid, boolean) to authenticated;

create function public.update_ai_employee_access(
  p_company_id uuid,
  p_project_id uuid,
  p_user_id uuid,
  p_enabled boolean,
  p_calendar_month_message_limit bigint default null
)
returns void language sql security invoker set search_path = ''
as $$ select private.update_ai_employee_access(p_company_id, p_project_id, p_user_id, p_enabled, p_calendar_month_message_limit); $$;
revoke all on function public.update_ai_employee_access(uuid, uuid, uuid, boolean, bigint), private.update_ai_employee_access(uuid, uuid, uuid, boolean, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.update_ai_employee_access(uuid, uuid, uuid, boolean, bigint), private.update_ai_employee_access(uuid, uuid, uuid, boolean, bigint) to authenticated;

create function public.my_ai_usage(
  p_company_id uuid,
  p_project_id uuid default null
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.my_ai_usage(p_company_id, p_project_id); $$;
revoke all on function public.my_ai_usage(uuid, uuid), private.my_ai_usage(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.my_ai_usage(uuid, uuid), private.my_ai_usage(uuid, uuid) to authenticated;

create function public.company_ai_usage(
  p_company_id uuid,
  p_project_id uuid default null,
  p_from timestamptz default (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC'),
  p_to timestamptz default now()
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.company_ai_usage(p_company_id, p_project_id, p_from, p_to); $$;
revoke all on function public.company_ai_usage(uuid, uuid, timestamptz, timestamptz), private.company_ai_usage(uuid, uuid, timestamptz, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.company_ai_usage(uuid, uuid, timestamptz, timestamptz), private.company_ai_usage(uuid, uuid, timestamptz, timestamptz) to authenticated;

create function public.platform_ai_usage(
  p_from timestamptz,
  p_to timestamptz,
  p_company_id uuid default null,
  p_project_id uuid default null
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.platform_ai_usage(p_from, p_to, p_company_id, p_project_id); $$;
revoke all on function public.platform_ai_usage(timestamptz, timestamptz, uuid, uuid), private.platform_ai_usage(timestamptz, timestamptz, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.platform_ai_usage(timestamptz, timestamptz, uuid, uuid), private.platform_ai_usage(timestamptz, timestamptz, uuid, uuid) to authenticated;

create function public.create_ai_usage_pool(
  p_company_id uuid,
  p_project_id uuid,
  p_label text
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.create_ai_usage_pool(p_company_id, p_project_id, p_label); $$;
revoke all on function public.create_ai_usage_pool(uuid, uuid, text), private.create_ai_usage_pool(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_ai_usage_pool(uuid, uuid, text), private.create_ai_usage_pool(uuid, uuid, text) to service_role;

create function public.open_ai_allowance_window(
  p_pool_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_included_messages bigint,
  p_warning_thresholds integer[] default array[50,75,90,95]
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.open_ai_allowance_window(p_pool_id, p_starts_at, p_ends_at, p_included_messages, p_warning_thresholds); $$;
revoke all on function public.open_ai_allowance_window(uuid, timestamptz, timestamptz, bigint, integer[]), private.open_ai_allowance_window(uuid, timestamptz, timestamptz, bigint, integer[])
  from public, anon, authenticated, service_role;
grant execute on function public.open_ai_allowance_window(uuid, timestamptz, timestamptz, bigint, integer[]), private.open_ai_allowance_window(uuid, timestamptz, timestamptz, bigint, integer[]) to service_role;

create function public.provision_ai_entitlement(
  p_company_id uuid,
  p_project_id uuid,
  p_pool_id uuid,
  p_funded_from timestamptz,
  p_funded_until timestamptz,
  p_pool_window_message_limit bigint default null
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.provision_ai_entitlement(p_company_id, p_project_id, p_pool_id, p_funded_from, p_funded_until, p_pool_window_message_limit); $$;
revoke all on function public.provision_ai_entitlement(uuid, uuid, uuid, timestamptz, timestamptz, bigint), private.provision_ai_entitlement(uuid, uuid, uuid, timestamptz, timestamptz, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.provision_ai_entitlement(uuid, uuid, uuid, timestamptz, timestamptz, bigint), private.provision_ai_entitlement(uuid, uuid, uuid, timestamptz, timestamptz, bigint) to service_role;

create function public.record_ai_commercial_entry(
  p_idempotency_key uuid,
  p_company_id uuid,
  p_project_id uuid,
  p_entry_type text,
  p_amount_minor bigint,
  p_currency text,
  p_occurred_at timestamptz,
  p_window_id uuid default null,
  p_added_messages bigint default null
)
returns uuid language sql security invoker set search_path = ''
as $$ select private.record_ai_commercial_entry(p_idempotency_key, p_company_id, p_project_id, p_entry_type, p_amount_minor, p_currency, p_occurred_at, p_window_id, p_added_messages); $$;
revoke all on function public.record_ai_commercial_entry(uuid, uuid, uuid, text, bigint, text, timestamptz, uuid, bigint), private.record_ai_commercial_entry(uuid, uuid, uuid, text, bigint, text, timestamptz, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.record_ai_commercial_entry(uuid, uuid, uuid, text, bigint, text, timestamptz, uuid, bigint), private.record_ai_commercial_entry(uuid, uuid, uuid, text, bigint, text, timestamptz, uuid, bigint) to service_role;

create function public.reserve_ai_message(
  p_company_id uuid,
  p_project_id uuid,
  p_actor_id uuid,
  p_idempotency_key uuid,
  p_intent_category text default null
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.reserve_ai_message(p_company_id, p_project_id, p_actor_id, p_idempotency_key, p_intent_category); $$;
revoke all on function public.reserve_ai_message(uuid, uuid, uuid, uuid, text), private.reserve_ai_message(uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_ai_message(uuid, uuid, uuid, uuid, text), private.reserve_ai_message(uuid, uuid, uuid, uuid, text) to service_role;

create function public.finish_ai_message(
  p_message_id uuid,
  p_outcome text,
  p_completed_actions integer default 0,
  p_clarification_count integer default 0
)
returns boolean language sql security invoker set search_path = ''
as $$ select private.finish_ai_message(p_message_id, p_outcome, p_completed_actions, p_clarification_count); $$;
revoke all on function public.finish_ai_message(uuid, text, integer, integer), private.finish_ai_message(uuid, text, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.finish_ai_message(uuid, text, integer, integer), private.finish_ai_message(uuid, text, integer, integer) to service_role;

create function public.start_ai_provider_call(
  p_message_id uuid,
  p_idempotency_key uuid,
  p_provider text,
  p_model text,
  p_purpose text
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.start_ai_provider_call(p_message_id, p_idempotency_key, p_provider, p_model, p_purpose); $$;
revoke all on function public.start_ai_provider_call(uuid, uuid, text, text, text), private.start_ai_provider_call(uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.start_ai_provider_call(uuid, uuid, text, text, text), private.start_ai_provider_call(uuid, uuid, text, text, text) to service_role;

create function public.finish_ai_provider_call(
  p_call_id uuid,
  p_outcome text,
  p_provider_request_id text default null,
  p_input_tokens bigint default null,
  p_output_tokens bigint default null,
  p_reasoning_tokens bigint default null,
  p_image_units bigint default null,
  p_latency_ms bigint default null,
  p_estimated_cost_micros bigint default null,
  p_estimated_currency text default null,
  p_actual_cost_micros bigint default null,
  p_actual_currency text default null
)
returns boolean language sql security invoker set search_path = ''
as $$ select private.finish_ai_provider_call(p_call_id, p_outcome, p_provider_request_id, p_input_tokens, p_output_tokens, p_reasoning_tokens, p_image_units, p_latency_ms, p_estimated_cost_micros, p_estimated_currency, p_actual_cost_micros, p_actual_currency); $$;
revoke all on function public.finish_ai_provider_call(uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint, text, bigint, text), private.finish_ai_provider_call(uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint, text, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.finish_ai_provider_call(uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint, text, bigint, text), private.finish_ai_provider_call(uuid, text, text, bigint, bigint, bigint, bigint, bigint, bigint, text, bigint, text) to service_role;

create function public.reconcile_ai_provider_cost(
  p_call_id uuid,
  p_actual_cost_micros bigint,
  p_currency text
)
returns boolean language sql security invoker set search_path = ''
as $$ select private.reconcile_ai_provider_cost(p_call_id, p_actual_cost_micros, p_currency); $$;
revoke all on function public.reconcile_ai_provider_cost(uuid, bigint, text), private.reconcile_ai_provider_cost(uuid, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reconcile_ai_provider_cost(uuid, bigint, text), private.reconcile_ai_provider_cost(uuid, bigint, text) to service_role;
