create table public.employment_requirements (
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in (
    'profile_photo', 'birth_date', 'residential_address', 'phone', 'passport',
    'right_to_work', 'cscs_card', 'qualification', 'training_certificate'
  )),
  required boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (company_id, kind)
);

alter table public.employment_requirements enable row level security;
revoke all on public.employment_requirements from public, anon, authenticated;
grant select on public.employment_requirements to authenticated;
create policy employment_requirements_read_assigned on public.employment_requirements
  for select to authenticated
  using (
    private.has_company_role(company_id, null)
    or exists (
      select 1 from public.projects as p
      where p.company_id = employment_requirements.company_id and private.can_read_project(p.id)
    )
  );

create function private.set_employment_requirements(p_company_id uuid, p_required text[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  all_kinds constant text[] := array[
    'profile_photo', 'birth_date', 'residential_address', 'phone', 'passport',
    'right_to_work', 'cscs_card', 'qualification', 'training_certificate'
  ];
begin
  if not private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company access required' using errcode = '42501';
  end if;
  if p_required is null or not (p_required <@ all_kinds) then
    raise exception 'Invalid employment requirement' using errcode = '22023';
  end if;
  insert into public.employment_requirements (company_id, kind, required)
  select p_company_id, kind, kind = any(p_required)
  from pg_catalog.unnest(all_kinds) as kind
  on conflict (company_id, kind) do update
    set required = excluded.required, updated_at = now();
  insert into public.audit_logs (actor_user_id, company_id, action, entity_type, entity_id)
  values ((select auth.uid()), p_company_id, 'employment.requirements_updated', 'company', p_company_id);
end;
$$;

create function public.set_employment_requirements(p_company_id uuid, p_required text[])
returns void language sql security invoker set search_path = ''
as $$ select private.set_employment_requirements(p_company_id, p_required); $$;

revoke execute on function private.set_employment_requirements(uuid, text[]),
  public.set_employment_requirements(uuid, text[]) from public, anon, authenticated;
grant execute on function private.set_employment_requirements(uuid, text[]),
  public.set_employment_requirements(uuid, text[]) to authenticated;
