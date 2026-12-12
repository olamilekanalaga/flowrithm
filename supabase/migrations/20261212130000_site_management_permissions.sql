-- Individual Site Management capabilities preserve the existing job titles and defaults.
create table private.site_management_permissions (
  membership_id uuid primary key references public.project_memberships(id) on delete cascade,
  publish_instructions boolean not null,
  approve_receipts boolean not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default clock_timestamp()
);
alter table private.site_management_permissions enable row level security;
revoke all on private.site_management_permissions from public, anon, authenticated;

create function private.has_site_management_permission(target_project_id uuid, permission_code text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case permission_code
    when 'routing.approve' then private.has_project_role(target_project_id, array['company_admin']::public.siteflow_role[])
    else false
  end or (
    private.has_project_role(target_project_id, array['site_manager','supervisor']::public.siteflow_role[])
    and coalesce((
      select case permission_code
        when 'routing.approve' then coalesce(o.publish_instructions, m.role = 'site_manager')
        when 'receipts.approve' then coalesce(o.approve_receipts, m.role = 'supervisor')
        else false
      end
      from public.project_memberships m
      left join private.site_management_permissions o on o.membership_id = m.id
      where m.project_id = target_project_id and m.user_id = (select auth.uid())
        and m.status = 'approved' and m.role in ('site_manager','supervisor')
    ), false)
  );
$$;

create function private.site_management_team(target_project_id uuid)
returns table (
  membership_id uuid, full_name text, job_role public.siteflow_role,
  publish_instructions boolean, approve_receipts boolean
)
language sql stable security definer
set search_path = ''
as $$
  select m.id, p.full_name, m.role, coalesce(o.publish_instructions, m.role = 'site_manager'),
    coalesce(o.approve_receipts, m.role = 'supervisor')
  from public.project_memberships m
  join public.profiles p on p.id = m.user_id
  left join private.site_management_permissions o on o.membership_id = m.id
  where m.project_id = target_project_id and m.status = 'approved'
    and m.role in ('site_manager','supervisor')
    and private.has_project_role(target_project_id, array['company_admin']::public.siteflow_role[])
  order by p.full_name, m.id;
$$;

create function private.set_site_management_permissions(
  target_project_id uuid, target_membership_id uuid, allow_instructions boolean, allow_receipts boolean
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target_company_id uuid;
begin
  if not private.has_project_role(target_project_id, array['company_admin']::public.siteflow_role[]) then
    raise exception 'Company management access is required.' using errcode = '42501';
  end if;
  select p.company_id into target_company_id
    from public.project_memberships m
    join public.projects p on p.id = m.project_id
    where p.id = target_project_id and m.id = target_membership_id
      and m.status = 'approved' and m.role in ('site_manager','supervisor')
    for update of m;
  if not found then
    raise exception 'Select an approved Site Management assignment.' using errcode = '22023';
  end if;

  insert into private.site_management_permissions (membership_id, publish_instructions, approve_receipts, changed_by)
  values (target_membership_id, allow_instructions, allow_receipts, actor)
  on conflict (membership_id) do update
    set publish_instructions = excluded.publish_instructions,
        approve_receipts = excluded.approve_receipts,
        changed_by = excluded.changed_by,
        changed_at = clock_timestamp();
  insert into public.audit_logs (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
    values (actor, target_company_id, target_project_id, 'project.site_permissions_updated',
      'project_membership', target_membership_id,
      jsonb_build_object('publish_instructions', allow_instructions, 'approve_receipts', allow_receipts));
end;
$$;

-- Overrides belong to a specific assignment. A role change or revocation should not carry them into a new grant.
create function private.clear_site_management_permissions()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.role is distinct from new.role or (old.status = 'approved' and new.status <> 'approved') then
    delete from private.site_management_permissions where membership_id = old.id;
  end if;
  return new;
end;
$$;
create trigger clear_site_management_permissions after update of role, status on public.project_memberships
for each row execute function private.clear_site_management_permissions();

create function public.my_site_management_permissions()
returns table (project_id uuid, publish_instructions boolean, approve_receipts boolean)
language sql stable security invoker
set search_path = ''
as $$
  select m.project_id, private.has_site_management_permission(m.project_id, 'routing.approve'),
    private.has_site_management_permission(m.project_id, 'receipts.approve')
  from public.project_memberships m
  where m.user_id = (select auth.uid()) and m.status = 'approved'
    and m.role in ('site_manager','supervisor') and private.can_read_project(m.project_id);
$$;

create function public.site_management_team(target_project_id uuid)
returns table (
  membership_id uuid, full_name text, job_role public.siteflow_role,
  publish_instructions boolean, approve_receipts boolean
)
language sql stable security invoker
set search_path = ''
as $$ select * from private.site_management_team(target_project_id); $$;

create function public.set_site_management_permissions(
  target_project_id uuid, target_membership_id uuid, allow_instructions boolean, allow_receipts boolean
)
returns void
language sql security invoker
set search_path = ''
as $$
  select private.set_site_management_permissions(
    target_project_id, target_membership_id, allow_instructions, allow_receipts
  );
$$;

revoke all on function private.has_site_management_permission(uuid, text),
  private.site_management_team(uuid), private.set_site_management_permissions(uuid, uuid, boolean, boolean),
  private.clear_site_management_permissions(), public.my_site_management_permissions(),
  public.site_management_team(uuid), public.set_site_management_permissions(uuid, uuid, boolean, boolean)
  from public, anon, authenticated;
grant execute on function private.has_site_management_permission(uuid, text),
  private.site_management_team(uuid), private.set_site_management_permissions(uuid, uuid, boolean, boolean),
  public.my_site_management_permissions(), public.site_management_team(uuid),
  public.set_site_management_permissions(uuid, uuid, boolean, boolean)
  to authenticated;
