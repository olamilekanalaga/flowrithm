-- Legacy stages, including paid conversions, are retained.
alter table public.website_leads drop constraint website_leads_stage_check;
alter table public.website_leads add constraint website_leads_stage_check check (stage in (
  'new', 'contacted', 'demo_scheduled', 'demo_completed', 'company_registered',
  'company_approved', 'subscription_activated', 'paying_customer', 'closed'
));

create or replace function private.update_website_lead_stage(p_lead_id uuid, p_stage text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  previous_stage text;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner access is required.' using errcode = '42501';
  end if;
  if p_stage is null or p_stage not in (
    'new', 'contacted', 'demo_scheduled', 'demo_completed', 'company_registered',
    'company_approved', 'subscription_activated', 'paying_customer', 'closed'
  ) then
    raise exception 'Select a valid lead stage.' using errcode = '22023';
  end if;
  select stage into previous_stage from public.website_leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead not found.' using errcode = '22023';
  end if;
  if p_stage = previous_stage then return; end if;
  update public.website_leads set stage = p_stage where id = p_lead_id;
  perform private.workflow_audit(
    auth.uid(), null, null, 'website_lead_stage_updated', 'website_lead', p_lead_id,
    jsonb_build_object('previous_stage', previous_stage, 'stage', p_stage)
  );
end;
$$;
