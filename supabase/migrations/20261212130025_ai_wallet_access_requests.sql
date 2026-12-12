create table private.ai_wallet_access_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  project_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role public.siteflow_role not null,
  requested_at timestamptz not null default clock_timestamp(),
  restored_at timestamptz,
  foreign key (project_id, company_id) references public.projects(id, company_id),
  check (restored_at is null or restored_at >= requested_at)
);
create unique index ai_wallet_one_pending_access
  on private.ai_wallet_access_requests(company_id, project_id, actor_id)
  where restored_at is null and actor_id is not null;
create index ai_wallet_access_company_date
  on private.ai_wallet_access_requests(company_id, requested_at desc);
alter table private.ai_wallet_access_requests enable row level security;
revoke all on private.ai_wallet_access_requests from public, anon, authenticated, service_role;

create function private.ai_wallet_access_request_json(request private.ai_wallet_access_requests)
returns jsonb language sql immutable set search_path = ''
as $$
  select case when request.id is not null then jsonb_build_object(
    'id', request.id,
    'status', case when request.restored_at is null then 'pending' else 'restored' end,
    'requested_at', request.requested_at,
    'restored_at', request.restored_at
  ) end
$$;

create function private.my_ai_wallet_access_request(p_company_id uuid, p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := (select auth.uid());
begin
  if p_project_id is null or private.ai_actor_scope_role(p_company_id, p_project_id, v_actor) is null then
    raise exception 'AI access status is unavailable.' using errcode = '42501';
  end if;
  return (select private.ai_wallet_access_request_json(r)
    from private.ai_wallet_access_requests r
    where r.company_id = p_company_id and r.project_id = p_project_id and r.actor_id = v_actor
    order by r.requested_at desc, r.id
    limit 1);
end
$$;

create function private.request_ai_wallet_access(p_company_id uuid, p_project_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.siteflow_role := private.ai_wallet_actor_role(p_company_id, p_project_id, v_actor, statement_timestamp());
  v_request private.ai_wallet_access_requests%rowtype;
  v_wallet jsonb;
  v_project_name text;
begin
  if v_role is null or p_project_id is null or not private.can_write_project(p_project_id) then
    raise exception 'AI access requests require an active assigned site.' using errcode = '42501';
  end if;
  perform private.ai_wallet_lock(p_company_id,true);
  select * into v_request from private.ai_wallet_access_requests
  where company_id = p_company_id and project_id = p_project_id and actor_id = v_actor and restored_at is null;
  if found then return private.ai_wallet_access_request_json(v_request); end if;

  v_wallet := public.my_ai_wallet(p_company_id, p_project_id);
  if not coalesce(v_wallet->>'access_status' in (
    'exhausted', 'critical_balance', 'low_balance', 'insufficient_credits', 'insufficient_balance', 'spending_limit_reached'
  ), false) then
    raise exception 'This site does not have a funding-related AI restriction.' using errcode = '22023';
  end if;

  insert into private.ai_wallet_access_requests(company_id, project_id, actor_id, actor_role)
  values (p_company_id, p_project_id, v_actor, v_role)
  on conflict (company_id, project_id, actor_id) where restored_at is null and actor_id is not null
    do nothing
  returning * into v_request;
  if not found then
    select * into strict v_request from private.ai_wallet_access_requests
    where company_id = p_company_id and project_id = p_project_id and actor_id = v_actor and restored_at is null;
    return private.ai_wallet_access_request_json(v_request);
  end if;

  select name into v_project_name from public.projects where id = p_project_id and company_id = p_company_id;
  insert into public.notifications(scope, recipient_user_id, company_id, project_id, type, title, body)
  select 'personal', m.user_id, p_company_id, p_project_id, 'ai_wallet_access_requested',
    'AI access requested', 'Review AI funding for ' || v_project_name || ' in AI Wallet and Billing.'
  from public.company_memberships m
  where m.company_id = p_company_id and m.role = 'company_admin' and m.status = 'approved';
  return private.ai_wallet_access_request_json(v_request);
end
$$;

create function private.company_ai_wallet_access_requests(p_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.ai_actor_scope_role(p_company_id, null, (select auth.uid())) is distinct from 'company_admin'::public.siteflow_role then
    raise exception 'This company AI approval queue is unavailable.' using errcode = '42501';
  end if;

  return (select coalesce(jsonb_agg(row_data order by requested_at desc, id), '[]'::jsonb)
    from (
      select r.requested_at, r.id, private.ai_wallet_access_request_json(r) || jsonb_build_object(
        'employee_name', coalesce(e.full_name, 'Former employee'), 'employee_id', r.actor_id,
        'project_id', r.project_id, 'site_name', p.name, 'role', r.actor_role
      ) as row_data
      from private.ai_wallet_access_requests r
      join public.projects p on p.id = r.project_id and p.company_id = r.company_id
      left join public.profiles e on e.id = r.actor_id
      where r.company_id = p_company_id
      order by r.requested_at desc, r.id
      limit 100
    ) as rows);
end
$$;

create function public.my_ai_wallet_access_request(p_company_id uuid, p_project_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.my_ai_wallet_access_request(p_company_id, p_project_id) $$;

create function public.request_ai_wallet_access(p_company_id uuid, p_project_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.request_ai_wallet_access(p_company_id, p_project_id) $$;

create function public.company_ai_wallet_access_requests(p_company_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.company_ai_wallet_access_requests(p_company_id) $$;

revoke all on function private.ai_wallet_access_request_json(private.ai_wallet_access_requests),
  private.my_ai_wallet_access_request(uuid, uuid), private.request_ai_wallet_access(uuid, uuid),
  private.company_ai_wallet_access_requests(uuid), public.my_ai_wallet_access_request(uuid, uuid),
  public.request_ai_wallet_access(uuid, uuid), public.company_ai_wallet_access_requests(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.my_ai_wallet_access_request(uuid, uuid), private.request_ai_wallet_access(uuid, uuid),
  private.company_ai_wallet_access_requests(uuid), public.my_ai_wallet_access_request(uuid, uuid),
  public.request_ai_wallet_access(uuid, uuid), public.company_ai_wallet_access_requests(uuid)
  to authenticated;

-- The financial ledger stays immutable. This row deduplicates in-app state
-- transitions and can be rebuilt from balance and billing-period records.
create table private.ai_wallet_alert_states (
  company_id uuid primary key references public.companies(id),
  status text not null check (status in ('active','low','critical','exhausted','payg','limit')),
  changed_at timestamptz not null default clock_timestamp()
);
alter table private.ai_wallet_alert_states enable row level security;
revoke all on private.ai_wallet_alert_states from public, anon, authenticated, service_role;

create function private.ai_wallet_alert(p_company_id uuid, p_funding_added boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_pool_id uuid;
  v_balance numeric;
  v_purchased numeric;
  v_mode private.ai_wallet_payg_periods%rowtype;
  v_payg_charge numeric;
  v_rate private.ai_wallet_rates%rowtype := private.ai_wallet_rate(statement_timestamp());
  v_now timestamptz := clock_timestamp();
  v_status text;
  v_changed text;
begin
  select id into v_pool_id from private.ai_usage_pools where company_id=p_company_id and billing_scheme='wallet';
  select balance into v_balance from private.ai_wallet_balance(v_pool_id);
  v_purchased := private.ai_wallet_funding_baseline(v_pool_id);
  select * into v_mode from private.ai_wallet_payg_periods
    where company_id = p_company_id and starts_at <= v_now and coalesce(closed_at,ends_at) > v_now
    order by approved_at desc limit 1;
  if found then
    select coalesce(sum(payg_charged_gbp_micros),0) into v_payg_charge
      from private.ai_wallet_entries where payg_period_id = v_mode.id;
    v_status := case when v_payg_charge >= v_mode.limit_gbp_micros then 'limit' else 'payg' end;
  else
    v_status := case when v_balance <= 0 then 'exhausted'
      when v_balance * 10000 <= v_purchased * v_rate.critical_balance_bps then 'critical'
      when v_balance * 10000 <= v_purchased * v_rate.low_balance_bps then 'low' else 'active' end;
  end if;

  insert into private.ai_wallet_alert_states(company_id,status)
  values(p_company_id,v_status)
  on conflict(company_id) do update set status=excluded.status,changed_at=clock_timestamp()
  where private.ai_wallet_alert_states.status is distinct from excluded.status
  returning status into v_changed;

  if v_changed in ('low','critical','exhausted','limit') then
    insert into public.notifications(scope,recipient_user_id,company_id,type,title,body)
    select 'personal',m.user_id,p_company_id,'ai_wallet_'||v_changed,
      case v_changed when 'low' then 'AI wallet balance is low' when 'critical' then 'AI wallet balance is critical'
        when 'limit' then 'AI spending limit reached' else 'AI wallet balance exhausted' end,
      'Review funding and limits in AI Wallet and Billing.'
    from public.company_memberships m
    where m.company_id=p_company_id and m.role='company_admin' and m.status='approved';
  end if;

  if p_funding_added and v_status in ('active','low','critical','payg') then
    with restored as (
      update private.ai_wallet_access_requests r set restored_at = greatest(v_now,r.requested_at)
      where r.company_id=p_company_id and r.restored_at is null
        and private.ai_wallet_actor_role(r.company_id,r.project_id,r.actor_id,v_now) is not null
      returning r.actor_id,r.project_id
    )
    insert into public.notifications(scope,recipient_user_id,company_id,project_id,type,title,body)
    select 'personal',r.actor_id,p_company_id,r.project_id,'ai_wallet_access_restored',
      'AI wallet funding restored','Open Ask AI to continue. Review and send any saved draft when ready.'
    from restored r;
  end if;
end
$$;

create function private.ai_wallet_entry_alert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform private.ai_wallet_alert(new.company_id,
    new.entry_type in ('purchase','promotion','refund','adjustment') and new.balance_credit_micros>0);
  return new;
end
$$;

create function private.ai_wallet_period_alert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.starts_at<=clock_timestamp() and coalesce(new.closed_at,new.ends_at)>clock_timestamp() then
    perform private.ai_wallet_alert(new.company_id,true);
  end if;
  return new;
end
$$;

create trigger ai_wallet_alert_on_settlement after insert on private.ai_wallet_entries
for each row when (new.entry_type in ('purchase','promotion','refund','adjustment','consumption'))
execute function private.ai_wallet_entry_alert();
create trigger ai_wallet_alert_on_period after insert on private.ai_wallet_payg_periods
for each row execute function private.ai_wallet_period_alert();

create function private.ai_wallet_daily_summary(p_company_id uuid,p_project_id uuid,p_day date,p_company_summary boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.siteflow_role := private.ai_actor_scope_role(p_company_id,p_project_id,v_actor);
  v_from timestamptz;
  v_to timestamptz;
  v_summary jsonb;
begin
  if v_role is null or p_company_summary is null or (p_company_summary and v_role <> 'company_admin') or (not p_company_summary and p_project_id is null)
    or p_day is null or not isfinite(p_day) then
    raise exception 'This AI report scope is unavailable.' using errcode='42501';
  end if;
  v_from := p_day::timestamp at time zone 'Europe/London';
  v_to := (p_day+1)::timestamp at time zone 'Europe/London';
  select jsonb_build_object(
    'requests', count(*)::text, 'credits_micros', coalesce(sum(m.wallet_charged_credit_micros),0)::text,
    'charge_gbp_micros', coalesce(sum(m.wallet_charged_gbp_micros),0)::text
  ) into v_summary
  from private.ai_usage_messages m
  where m.company_id=p_company_id and (p_project_id is null or m.project_id=p_project_id)
    and (p_company_summary or m.actor_id=v_actor) and m.wallet_rate_id is not null
    and m.completed_at>=v_from and m.completed_at<v_to;
  if p_company_summary then
    v_summary := v_summary || jsonb_build_object(
      'pending_requests',(
        select count(*)::text from private.ai_wallet_access_requests r
        where r.company_id=p_company_id and (p_project_id is null or r.project_id=p_project_id)
          and r.requested_at<v_to and (r.restored_at is null or r.restored_at>=v_to)
      ),
      'balance_credit_micros',(
        select greatest(0,coalesce(sum(e.balance_credit_micros-e.held_credit_micros),0))::text
        from private.ai_wallet_entries e where e.company_id=p_company_id and e.created_at<v_to
      ),
      'sites', coalesce((
        select jsonb_agg(jsonb_build_object('name',name,'requests',requests::text,'charge_gbp_micros',amount::text)
          order by amount desc, name)
        from (
          select coalesce(p.name,'Company workspace') as name, count(*) as requests,
            sum(m.wallet_charged_gbp_micros) as amount
          from private.ai_usage_messages m left join public.projects p on p.id=m.project_id and p.company_id=m.company_id
          where m.company_id=p_company_id and (p_project_id is null or m.project_id=p_project_id)
            and m.wallet_rate_id is not null and m.completed_at>=v_from and m.completed_at<v_to
          group by p.id,p.name order by amount desc, name limit 20
        ) split
      ), '[]'::jsonb),
      'highest_role',(
        select m.actor_role::text from private.ai_usage_messages m
        where m.company_id=p_company_id and (p_project_id is null or m.project_id=p_project_id)
          and m.wallet_rate_id is not null and m.completed_at>=v_from and m.completed_at<v_to
          and m.wallet_charged_gbp_micros>0
        group by m.actor_role order by sum(m.wallet_charged_gbp_micros) desc,m.actor_role limit 1
      ),
      'usage_pattern',(
        select case when count(*)<7 then 'Insufficient historical usage'
          when (v_summary->>'charge_gbp_micros')::numeric>2*avg(previous_charges) then 'Above twice the recent active-day average'
          else 'Within recent recorded range' end
        from (
          select sum(m.wallet_charged_gbp_micros) as previous_charges
          from private.ai_usage_messages m
          where m.company_id=p_company_id and (p_project_id is null or m.project_id=p_project_id)
            and m.wallet_rate_id is not null and m.completed_at>=(p_day-14)::timestamp at time zone 'Europe/London'
            and m.completed_at<v_from and m.wallet_charged_gbp_micros>0
          group by (m.completed_at at time zone 'Europe/London')::date
        ) baseline
      )
    );
  end if;
  return v_summary;
end
$$;

create function public.ai_wallet_daily_summary(p_company_id uuid,p_project_id uuid,p_day date,p_company_summary boolean)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.ai_wallet_daily_summary(p_company_id,p_project_id,p_day,p_company_summary) $$;

-- A loopback runner can close its own synthetic provider fixture without
-- inventing a real provider cost. All live/unknown usage stays pending review.
create function private.abandon_ai_wallet_provider_call(p_call_id uuid)
returns void language sql security definer set search_path = ''
as $$
  update private.ai_provider_requests set outcome='abandoned', completed_at=clock_timestamp(),
    wallet_provider_gbp_micros=0,wallet_provider_gbp_zeptos=0,wallet_metered_at=clock_timestamp()
  where id=p_call_id and model='test-model' and wallet_max_provider_gbp_micros is not null
    and outcome is null and completed_at is null
    and exists(select 1 from private.ai_usage_messages m where m.id=message_id and m.intent_category='billing_test')
$$;

create function public.abandon_ai_wallet_provider_call(p_call_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.abandon_ai_wallet_provider_call(p_call_id) $$;

revoke all on function private.ai_wallet_alert(uuid,boolean),private.ai_wallet_entry_alert(),private.ai_wallet_period_alert(),
  private.ai_wallet_daily_summary(uuid,uuid,date,boolean),public.ai_wallet_daily_summary(uuid,uuid,date,boolean),
  private.abandon_ai_wallet_provider_call(uuid),public.abandon_ai_wallet_provider_call(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.ai_wallet_daily_summary(uuid,uuid,date,boolean),public.ai_wallet_daily_summary(uuid,uuid,date,boolean)
  to authenticated;
grant execute on function private.abandon_ai_wallet_provider_call(uuid),public.abandon_ai_wallet_provider_call(uuid)
  to service_role;
