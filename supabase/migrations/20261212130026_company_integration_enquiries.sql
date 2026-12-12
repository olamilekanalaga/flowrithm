-- Detailed commercial requests extend the existing lead, stage, and outbox workflow.
-- No integration credentials or operational payloads are accepted.
create table private.company_integration_enquiries (
  lead_id uuid primary key references public.website_leads(id),
  company_id uuid not null references public.companies(id),
  requested_by uuid references auth.users(id) on delete set null,
  request_id uuid not null,
  provider_name text not null check (char_length(provider_name) between 2 and 120),
  business_requirement text not null check (char_length(business_requirement) between 2 and 1500),
  required_data text not null check (char_length(required_data) between 2 and 1500),
  expected_usage text not null check (char_length(expected_usage) between 2 and 500),
  project_ids uuid[] not null default '{}',
  created_at timestamptz not null default clock_timestamp(),
  unique (company_id, request_id),
  check (cardinality(project_ids) <= 50 and array_position(project_ids,null) is null)
);
create index company_integration_enquiries_company_date on private.company_integration_enquiries(company_id,created_at desc);
alter table private.company_integration_enquiries enable row level security;
revoke all on private.company_integration_enquiries from public,anon,authenticated,service_role;

create function private.submit_company_integration_enquiry(
  p_company_id uuid, p_request_id uuid, p_provider_name text, p_business_requirement text,
  p_required_data text, p_expected_usage text, p_contact_name text, p_contact_email text, p_project_ids uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  company_name text;
  provider_value text := nullif(btrim(p_provider_name),'');
  requirement_value text := nullif(btrim(p_business_requirement),'');
  data_value text := nullif(btrim(p_required_data),'');
  usage_value text := nullif(btrim(p_expected_usage),'');
  selected_projects uuid[];
  existing private.company_integration_enquiries%rowtype;
  lead uuid;
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Integration enquiries require company administrator access.' using errcode='42501';
  end if;
  select c.name into company_name from public.companies c where c.id=p_company_id and c.status='approved';
  if company_name is null then
    raise exception 'Integration enquiries require an approved company.' using errcode='42501';
  end if;
  if p_request_id is null or coalesce(char_length(provider_value),0) not between 2 and 120
    or coalesce(char_length(requirement_value),0) not between 2 and 1500
    or coalesce(char_length(data_value),0) not between 2 and 1500
    or coalesce(char_length(usage_value),0) not between 2 and 500
    or coalesce(cardinality(p_project_ids),0)>50 or array_position(p_project_ids,null) is not null then
    raise exception 'Enter the requested integration details.' using errcode='22023';
  end if;
  select coalesce(array_agg(distinct project_id order by project_id),'{}')
    into selected_projects from unnest(coalesce(p_project_ids,'{}')) as sites(project_id);

  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text||'/'||p_request_id::text,682606));
  select * into existing from private.company_integration_enquiries
  where company_id=p_company_id and request_id=p_request_id;
  if found then
    if existing.requested_by=actor and existing.provider_name=provider_value
      and existing.business_requirement=requirement_value and existing.required_data=data_value
      and existing.expected_usage=usage_value and existing.project_ids=selected_projects
      and exists (select 1 from public.website_leads w where w.id=existing.lead_id
        and w.full_name=btrim(p_contact_name) and w.work_email=lower(btrim(p_contact_email))) then
      return existing.lead_id;
    end if;
    raise exception 'This enquiry reference has already been submitted.' using errcode='22023';
  end if;

  if exists (select 1 from unnest(selected_projects) as sites(project_id)
    where not exists (select 1 from public.projects p
      where p.company_id=p_company_id and p.id=sites.project_id and p.status='active')) then
    raise exception 'Select active sites from this company.' using errcode='42501';
  end if;

  lead := private.submit_website_lead('contact',p_contact_name,company_name,p_contact_email,null,null,null,
    'External integration enquiry · ' || provider_value);
  insert into private.company_integration_enquiries(
    lead_id,company_id,requested_by,request_id,provider_name,business_requirement,required_data,expected_usage,project_ids
  ) values(lead,p_company_id,actor,p_request_id,provider_value,requirement_value,data_value,usage_value,selected_projects);
  perform private.workflow_audit(actor,p_company_id,null,'company_integration_enquiry_submitted','website_lead',lead);
  return lead;
end
$$;

create function private.company_integration_enquiries(p_company_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company integration enquiries are unavailable.' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id',request.lead_id,'provider_name',request.provider_name,'stage',request.stage,
      'contact_name',request.full_name,'created_at',request.created_at,
      'sites',coalesce((select jsonb_agg(p.name order by p.name,p.id) from public.projects p
        where p.company_id=p_company_id and p.id=any(request.project_ids)),'[]')
    ) order by request.created_at desc,request.lead_id),'[]')
    from (select e.*, w.full_name, w.stage from private.company_integration_enquiries e
      join public.website_leads w on w.id=e.lead_id where e.company_id=p_company_id
      order by e.created_at desc,e.lead_id limit 50) as request);
end
$$;

create function private.owned_integration_enquiry(p_lead_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_owner() then
    raise exception 'Platform integration enquiries are unavailable.' using errcode='42501';
  end if;
  return (select jsonb_build_object(
    'provider_name',e.provider_name,'business_requirement',e.business_requirement,'required_data',e.required_data,
    'expected_usage',e.expected_usage,'sites',coalesce((select jsonb_agg(p.name order by p.name,p.id) from public.projects p
      where p.company_id=e.company_id and p.id=any(e.project_ids)),'[]')
  ) from private.company_integration_enquiries e where e.lead_id=p_lead_id);
end
$$;

create function public.submit_company_integration_enquiry(
  p_company_id uuid, p_request_id uuid, p_provider_name text, p_business_requirement text,
  p_required_data text, p_expected_usage text, p_contact_name text, p_contact_email text, p_project_ids uuid[]
) returns uuid language sql security invoker set search_path = '' as $$
  select private.submit_company_integration_enquiry(p_company_id,p_request_id,p_provider_name,
    p_business_requirement,p_required_data,p_expected_usage,p_contact_name,p_contact_email,p_project_ids)
$$;

create function public.company_integration_enquiries(p_company_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.company_integration_enquiries(p_company_id)
$$;

create function public.owned_integration_enquiry(p_lead_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.owned_integration_enquiry(p_lead_id)
$$;

revoke all on function
  private.submit_company_integration_enquiry(uuid,uuid,text,text,text,text,text,text,uuid[]),
  public.submit_company_integration_enquiry(uuid,uuid,text,text,text,text,text,text,uuid[]),
  private.company_integration_enquiries(uuid),public.company_integration_enquiries(uuid),
  private.owned_integration_enquiry(uuid),public.owned_integration_enquiry(uuid)
from public,anon,authenticated,service_role;
grant execute on function
  private.submit_company_integration_enquiry(uuid,uuid,text,text,text,text,text,text,uuid[]),
  public.submit_company_integration_enquiry(uuid,uuid,text,text,text,text,text,text,uuid[]),
  private.company_integration_enquiries(uuid),public.company_integration_enquiries(uuid),
  private.owned_integration_enquiry(uuid),public.owned_integration_enquiry(uuid)
to authenticated;
