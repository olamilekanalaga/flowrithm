-- Customer-facing prices and recorded consumption. Source money and credit values
-- remain integers serialized as strings. Provider charges, secrets, and prompts are excluded.
create function private.company_ai_wallet_activity(
  p_company_id uuid, p_from timestamptz, p_to timestamptz, p_project_id uuid,
  p_actor_id uuid, p_roles public.siteflow_role[]
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company wallet activity is unavailable.' using errcode='42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to <= p_from or p_to > p_from + interval '367 days'
    or p_to > statement_timestamp() + interval '2 days' then
    raise exception 'Choose a valid usage period of up to one year.' using errcode='22023';
  end if;
  if p_project_id is not null and not exists (
    select 1 from public.projects p where p.id=p_project_id and p.company_id=p_company_id
  ) then
    raise exception 'Company wallet activity is unavailable.' using errcode='42501';
  end if;

  return (
    with company_usage as materialized (
      select m.actor_id,m.actor_role,m.project_id,m.started_at,m.wallet_charged_gbp_micros,m.wallet_charged_credit_micros,
        case m.actor_role
          when 'company_admin' then 'Company administration'
          when 'site_manager' then 'Site management'
          when 'supervisor' then 'Site management'
          when 'procurement' then 'Procurement'
          when 'traffic_marshal' then 'Gate and logistics'
          when 'finance' then 'Finance'
          when 'commercial' then 'Commercial'
        end department
      from private.ai_usage_messages m where m.company_id=p_company_id and m.wallet_rate_id is not null
        and m.started_at>=p_from and m.started_at<p_to
    ), usage as materialized (
      select * from company_usage u
      where (p_project_id is null or u.project_id=p_project_id)
        and (p_actor_id is null or u.actor_id=p_actor_id)
        and (p_roles is null or u.actor_role=any(p_roles))
    ), totals as (
      select count(*) requests,coalesce(sum(wallet_charged_gbp_micros),0) charge,
        coalesce(sum(wallet_charged_credit_micros),0) credits,
        (select coalesce(sum(wallet_charged_gbp_micros),0) from company_usage) company_charge from usage
    ), team as (
      select u.actor_id employee_id,coalesce(e.full_name,'Former employee') employee_name,
        case when e.avatar_url ~ '^/images/avatars/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$' then e.avatar_url end avatar_path,
        u.actor_role role,u.department,u.project_id,
        coalesce(p.name,'Company workspace') site_name,count(*) requests,max(u.started_at) last_activity,
        coalesce(sum(u.wallet_charged_gbp_micros),0) charge,coalesce(sum(u.wallet_charged_credit_micros),0) credits
      from usage u left join public.profiles e on e.id=u.actor_id
      left join public.projects p on p.id=u.project_id and p.company_id=p_company_id
      group by u.actor_id,e.full_name,e.avatar_url,u.actor_role,u.department,u.project_id,p.name
    ), dimensions as (
      select v.kind,v.label,coalesce(sum(u.wallet_charged_gbp_micros),0) charge,count(*) requests
      from usage u left join public.projects p on p.id=u.project_id and p.company_id=p_company_id
      left join public.profiles e on e.id=u.actor_id
      cross join lateral (values
        ('day',(u.started_at at time zone 'Europe/London')::date::text, (u.started_at at time zone 'Europe/London')::date::text),
        ('site',coalesce(p.name,'Company workspace'),coalesce(u.project_id::text,'')),
        ('department',u.department,u.department),
        ('employee',coalesce(e.full_name,'Former employee'),coalesce(u.actor_id::text,''))
      ) v(kind,label,stable_key)
      group by v.kind,v.label,v.stable_key
    ), staff_ids as (
      select m.user_id from public.company_memberships m
      where m.company_id=p_company_id and m.role='company_admin' and m.status='approved'
      union
      select m.user_id from public.project_memberships m
      join public.projects p on p.id=m.project_id and p.company_id=p_company_id
      where m.status='approved'
      union
      select m.actor_id from usage m where m.actor_id is not null
    ), staff as (
      select e.id,e.full_name from staff_ids s join public.profiles e on e.id=s.user_id
      order by e.full_name,e.id limit 500
    ), ledger as (
      select e.id,e.created_at,e.entry_type,e.balance_credit_micros,e.held_credit_micros,e.payg_held_gbp_micros,
        e.amount_gbp_micros,coalesce(p.name,'Company workspace') site_name
      from private.ai_wallet_entries e left join private.ai_usage_messages m
        on m.id=e.message_id and m.company_id=e.company_id
      left join public.projects p on p.id=m.project_id and p.company_id=p_company_id
      where e.company_id=p_company_id and e.created_at>=p_from and e.created_at<p_to
      order by e.created_at desc,e.id limit 200
    ), forecast as (
      select count(distinct (started_at at time zone 'Europe/London')::date) charged_days,
        (statement_timestamp() at time zone 'Europe/London')::date
          - min((started_at at time zone 'Europe/London')::date) covered_days,
        sum(wallet_charged_credit_micros) used
      from private.ai_usage_messages
      where company_id=p_company_id and wallet_rate_id is not null and wallet_charged_credit_micros>0
        and started_at>=date_trunc('day',statement_timestamp(),'Europe/London')-interval '28 days'
        and started_at<date_trunc('day',statement_timestamp(),'Europe/London')
    )
    select jsonb_build_object(
      'requests',t.requests,'charge_gbp_micros',t.charge::text,'credit_micros',t.credits::text,
      'team_count',(select count(*) from team),
      'team',coalesce((select jsonb_agg(to_jsonb(x)-'charge'-'credits' || jsonb_build_object(
        'charge_gbp_micros',x.charge::text,'credit_micros',x.credits::text,
        'average_gbp_micros',round(x.charge/x.requests)::text,
        'expenditure_percent',case when t.company_charge>0 then round(x.charge*100/t.company_charge,2) end
      ) order by x.charge desc,x.requests desc,x.employee_name,x.employee_id,x.project_id,x.role)
      from (select * from team order by charge desc,requests desc,employee_name,employee_id,project_id,role limit 500) x),'[]'),
      'staff',coalesce((select jsonb_agg(to_jsonb(s) order by s.full_name,s.id) from staff s),'[]'),
      'breakdowns',coalesce((select jsonb_agg(to_jsonb(x)-'charge' || jsonb_build_object('charge_gbp_micros',x.charge::text)
        order by x.kind,case when x.kind='day' then x.label end,x.charge desc,x.label,x.requests desc)
        from (select d.*,row_number() over (partition by kind
          order by case when kind='day' then label end,charge desc,label) position from dimensions d) x
        where x.position<=case when x.kind='day' then 366 else 500 end),'[]'),
      'history',coalesce((select jsonb_agg(to_jsonb(x)
        || jsonb_build_object(
          'balance_credit_micros',x.balance_credit_micros::text,'held_credit_micros',x.held_credit_micros::text,
          'payg_held_gbp_micros',x.payg_held_gbp_micros::text,'amount_gbp_micros',x.amount_gbp_micros::text
        ) order by x.created_at desc,x.id) from ledger x),'[]'),
      'trailing_daily_credit_micros',(select case when f.charged_days>=7 and f.covered_days>=14
        then ceil(f.used/f.covered_days)::text end from forecast f),
      'controls',coalesce((select jsonb_agg(jsonb_build_object(
        'role', c.role,'employee_id',c.user_id,'employee_name',e.full_name,'enabled',c.enabled,
        'daily_limit_gbp_micros',c.daily_limit_gbp_micros::text,'monthly_limit_gbp_micros',c.monthly_limit_gbp_micros::text,
        'request_limit_gbp_micros',c.request_limit_gbp_micros::text,'allowed_models',c.allowed_models
      ) order by c.role nulls first,c.user_id nulls first)
      from private.ai_wallet_controls c left join public.profiles e on e.id=c.user_id where c.company_id=p_company_id),'[]')
    ) from totals t
  );
end
$$;

create function public.company_ai_wallet_activity(
  p_company_id uuid, p_from timestamptz, p_to timestamptz, p_project_id uuid default null,
  p_actor_id uuid default null, p_roles public.siteflow_role[] default null
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.company_ai_wallet_activity(p_company_id,p_from,p_to,p_project_id,p_actor_id,p_roles)
$$;

revoke all on function
  private.company_ai_wallet_activity(uuid,timestamptz,timestamptz,uuid,uuid,public.siteflow_role[]),
  public.company_ai_wallet_activity(uuid,timestamptz,timestamptz,uuid,uuid,public.siteflow_role[])
from public,anon,authenticated,service_role;
grant execute on function
  private.company_ai_wallet_activity(uuid,timestamptz,timestamptz,uuid,uuid,public.siteflow_role[]),
  public.company_ai_wallet_activity(uuid,timestamptz,timestamptz,uuid,uuid,public.siteflow_role[])
to authenticated;

create function private.get_public_ai_package()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('amount_minor',r.package_minor,'currency','GBP',
    'credit_micros',(r.package_minor::bigint*10000*r.credits_per_gbp)::text)
  from private.ai_wallet_rate(statement_timestamp()) r
  where r.id is not null
$$;

create function public.get_public_ai_package()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_public_ai_package()
$$;

revoke all on function private.get_public_ai_package(),public.get_public_ai_package()
from public,anon,authenticated,service_role;
grant execute on function private.get_public_ai_package(),public.get_public_ai_package() to anon,authenticated;
