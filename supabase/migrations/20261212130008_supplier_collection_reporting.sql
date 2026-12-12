create view public.op_supplier_collection_performance
with (security_invoker = true)
as
select
  lifecycle.project_id,
  coalesce(nullif(btrim(lifecycle.supplier_name), ''), 'Supplier not recorded') as supplier,
  count(*) filter (where lifecycle.collected_at is not null) as collected_assets,
  count(*) filter (where lifecycle.off_hire_effective_at is not null and lifecycle.delivered_at is not null
    and lifecycle.collected_at is null) as awaiting_after_off_hire,
  count(distinct lifecycle.collection_visit_id) filter (
    where lifecycle.collected_at is not null and lifecycle.collection_expected_date is not null
  ) as compared_collections,
  count(distinct lifecycle.collection_visit_id) filter (where lifecycle.collected_at is not null and lifecycle.collection_expected_date is not null
    and (lifecycle.collected_at at time zone 'Europe/London')::date > lifecycle.collection_expected_date) as late_collections,
  count(*) filter (where lifecycle.collected_at >= lifecycle.off_hire_effective_at) as observed_intervals,
  count(*) filter (where lifecycle.collected_at >= lifecycle.off_hire_effective_at
    and (lifecycle.collected_at at time zone 'Europe/London')::date = (lifecycle.off_hire_effective_at at time zone 'Europe/London')::date
  ) as same_day_collections,
  round(avg(extract(epoch from (lifecycle.collected_at - lifecycle.off_hire_effective_at)) / 86400)
    filter (where lifecycle.collected_at >= lifecycle.off_hire_effective_at), 1) as average_days_to_collect,
  round((percentile_cont(0.5) within group (
    order by extract(epoch from (lifecycle.collected_at - lifecycle.off_hire_effective_at)) / 86400
  ) filter (where lifecycle.collected_at >= lifecycle.off_hire_effective_at))::numeric, 1) as median_days_to_collect
from public.op_equipment_lifecycle lifecycle
where lifecycle.hired
  and (lifecycle.collected_at is not null or lifecycle.off_hire_effective_at is not null)
  and private.has_project_role(lifecycle.project_id,
    array['company_admin','site_manager','supervisor','commercial']::public.siteflow_role[])
group by 1, 2;
revoke all on public.op_supplier_collection_performance from public, anon, authenticated;
grant select on public.op_supplier_collection_performance to authenticated;

create function private.signal_site_management_permissions()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  changed_project uuid;
begin
  select m.project_id into changed_project from public.project_memberships m where m.id = new.membership_id;
  if changed_project is not null then
    perform private.bump_project_revision(changed_project, 'routing');
    perform private.bump_project_revision(changed_project, 'receipts');
  end if;
  return new;
end;
$$;
revoke all on function private.signal_site_management_permissions() from public, anon, authenticated;
create trigger signal_site_management_permissions after insert or update on private.site_management_permissions
for each row execute function private.signal_site_management_permissions();
