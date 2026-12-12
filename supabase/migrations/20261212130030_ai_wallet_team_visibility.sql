-- Company opt-in only permits aggregate charges for an assigned, authorised site.
alter table private.ai_usage_pools
  add column wallet_team_usage_visible boolean not null default false,
  add check (not wallet_team_usage_visible or billing_scheme='wallet');

create function private.company_ai_wallet_team_visibility(p_company_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode='42501';
  end if;
  return coalesce((
    select wallet_team_usage_visible from private.ai_usage_pools where company_id=p_company_id and billing_scheme='wallet'
  ),false);
end
$$;

create function private.set_ai_wallet_team_visibility(p_company_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare pool private.ai_usage_pools%rowtype;
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company billing access is required.' using errcode='42501';
  end if;
  if p_enabled is null then
    raise exception 'Choose whether to share aggregate site usage.' using errcode='22023';
  end if;
  pool := private.ai_wallet_lock(p_company_id,true);
  if pool.wallet_team_usage_visible is distinct from p_enabled then
    update private.ai_usage_pools set wallet_team_usage_visible=p_enabled where id=pool.id;
    perform private.workflow_audit((select auth.uid()),p_company_id,null,'ai_wallet_team_visibility_updated',
      'ai_wallet',pool.id,jsonb_build_object('enabled',p_enabled));
  end if;
  return p_enabled;
end
$$;

create function private.project_ai_wallet_team_usage(p_company_id uuid,p_project_id uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
declare report_today date := (statement_timestamp() at time zone 'Europe/London')::date;
declare start_day date := coalesce(p_from,report_today-29);
declare end_day date := coalesce(p_to,report_today);
declare rows_summary jsonb;
begin
  if p_project_id is null or not exists (
    select 1 from public.project_memberships m join public.projects p on p.id=m.project_id
    where m.user_id=actor and m.project_id=p_project_id and m.status='approved' and p.company_id=p_company_id
  ) or private.ai_wallet_actor_role(p_company_id,p_project_id,actor,statement_timestamp()) is null then
    raise exception 'This site usage summary is unavailable.' using errcode='42501';
  end if;
  if not exists (
    select 1 from private.ai_usage_pools p where p.company_id=p_company_id
      and p.billing_scheme='wallet' and p.wallet_team_usage_visible
  ) then
    return jsonb_build_object('visible',false);
  end if;
  if not isfinite(start_day) or not isfinite(end_day) or end_day>report_today
    or start_day>end_day or end_day-start_day>=90 then
    raise exception 'Choose a site usage range of up to 90 days ending today or earlier.' using errcode='22023';
  end if;

  select jsonb_build_object(
    'request_count',count(*),
    'consumed_credit_micros',coalesce(sum(m.wallet_charged_credit_micros),0)::text,
    'charge_gbp_micros',coalesce(sum(m.wallet_charged_gbp_micros),0)::text
  ) into rows_summary
  from private.ai_usage_messages m
  where m.company_id=p_company_id and m.project_id=p_project_id
    and m.wallet_rate_id is not null and m.completed_at is not null
    and m.started_at>=(start_day::timestamp at time zone 'Europe/London')
    and m.started_at<((end_day+1)::timestamp at time zone 'Europe/London');
  return jsonb_build_object('visible',true,'project_id',p_project_id,'from',start_day,'to',end_day) || rows_summary;
end
$$;

create function public.company_ai_wallet_team_visibility(p_company_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.company_ai_wallet_team_visibility(p_company_id);
$$;
create function public.set_ai_wallet_team_visibility(p_company_id uuid,p_enabled boolean)
returns boolean language sql security invoker set search_path = '' as $$
  select private.set_ai_wallet_team_visibility(p_company_id,p_enabled);
$$;
create function public.project_ai_wallet_team_usage(
  p_company_id uuid,p_project_id uuid,p_from date default null,p_to date default null
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.project_ai_wallet_team_usage(p_company_id,p_project_id,p_from,p_to);
$$;

revoke all on function
  private.company_ai_wallet_team_visibility(uuid),public.company_ai_wallet_team_visibility(uuid),
  private.set_ai_wallet_team_visibility(uuid,boolean),public.set_ai_wallet_team_visibility(uuid,boolean),
  private.project_ai_wallet_team_usage(uuid,uuid,date,date),public.project_ai_wallet_team_usage(uuid,uuid,date,date)
from public,anon,authenticated,service_role;
grant execute on function
  private.company_ai_wallet_team_visibility(uuid),public.company_ai_wallet_team_visibility(uuid),
  private.set_ai_wallet_team_visibility(uuid,boolean),public.set_ai_wallet_team_visibility(uuid,boolean),
  private.project_ai_wallet_team_usage(uuid,uuid,date,date),public.project_ai_wallet_team_usage(uuid,uuid,date,date)
to authenticated;
