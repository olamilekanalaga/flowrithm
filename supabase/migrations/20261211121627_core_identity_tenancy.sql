-- Production identity, tenant registry and entitlement baseline.
-- Permissions are sourced from database assignments, never from user-controlled auth metadata.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create type public.siteflow_role as enum (
  'company_admin', 'site_manager', 'procurement', 'traffic_marshal', 'supervisor', 'finance', 'commercial'
);
create type public.membership_status as enum ('pending', 'approved', 'rejected', 'revoked', 'action_required');
create type public.company_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.project_status as enum ('active', 'archived');
create type public.subscription_status as enum (
  'incomplete', 'trialing', 'active', 'past_due', 'paused', 'cancelling', 'cancelled', 'expired'
);
create type public.notification_scope as enum ('personal', 'company', 'platform');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (btrim(email) <> ''),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  first_name text check (char_length(first_name) <= 80),
  middle_name text check (char_length(middle_name) <= 80),
  last_name text check (char_length(last_name) <= 80),
  phone text check (char_length(phone) <= 40),
  avatar_url text check (char_length(avatar_url) <= 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  registration_number text not null check (char_length(btrim(registration_number)) between 1 and 32),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 120),
  contact_email text not null check (char_length(btrim(contact_email)) between 1 and 320),
  status public.company_status not null default 'pending',
  created_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index companies_registration_number_key on public.companies (upper(btrim(registration_number)));
create index companies_created_by_idx on public.companies (created_by);

create table public.company_applications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies (id) on delete cascade,
  applicant_user_id uuid references auth.users (id) on delete set null,
  status public.membership_status not null default 'pending',
  decision_note text check (char_length(decision_note) <= 1000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index company_applications_applicant_idx on public.company_applications (applicant_user_id);
create index company_applications_queue_idx on public.company_applications (status, created_at);

create table public.company_memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.siteflow_role not null,
  status public.membership_status not null default 'pending',
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index company_memberships_user_idx on public.company_memberships (user_id, status, company_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  location text not null check (char_length(btrim(location)) between 1 and 160),
  status public.project_status not null default 'active',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);
create index projects_company_idx on public.projects (company_id, created_at desc);

create table public.project_memberships (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.siteflow_role not null check (role <> 'company_admin'),
  status public.membership_status not null default 'pending',
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);
create index project_memberships_user_idx on public.project_memberships (user_id, status, project_id);

create table public.project_invitations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  invited_email text check (char_length(btrim(invited_email)) between 1 and 320),
  requested_role public.siteflow_role check (requested_role <> 'company_admin'),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, project_id)
);
create index project_invitations_project_idx on public.project_invitations (project_id, created_at desc);

create table public.employee_applications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  invitation_id uuid,
  requested_role public.siteflow_role not null check (requested_role <> 'company_admin'),
  assigned_role public.siteflow_role check (assigned_role <> 'company_admin'),
  status public.membership_status not null default 'pending',
  decision_note text check (char_length(decision_note) <= 1000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id),
  foreign key (invitation_id, project_id)
    references public.project_invitations (id, project_id) on delete set null (invitation_id),
  check (status <> 'approved' or assigned_role is not null)
);
create index employee_applications_user_idx on public.employee_applications (user_id, created_at desc);
create index employee_applications_project_queue_idx on public.employee_applications (project_id, status, created_at);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  project_id uuid not null unique,
  status public.subscription_status not null default 'incomplete',
  provider text not null default 'manual' check (char_length(btrim(provider)) between 1 and 40),
  provider_customer_id text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancellation_reason text check (char_length(cancellation_reason) <= 500),
  amount_minor integer not null default 5000 check (amount_minor >= 0),
  currency text not null default 'gbp' check (currency ~ '^[a-z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects (id, company_id) on delete cascade,
  check (current_period_end is null or current_period_start is null or current_period_end > current_period_start)
);
create index subscriptions_company_idx on public.subscriptions (company_id);
create unique index subscriptions_provider_reference_idx
  on public.subscriptions (provider, provider_subscription_id) where provider_subscription_id is not null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references auth.users (id) on delete cascade,
  company_id uuid references public.companies (id) on delete cascade,
  project_id uuid,
  scope public.notification_scope not null default 'company',
  type text not null check (char_length(btrim(type)) between 1 and 80),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null check (char_length(body) <= 2000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects (id, company_id) on delete cascade,
  check (project_id is null or company_id is not null),
  check (scope <> 'company' or company_id is not null),
  check (scope <> 'personal' or recipient_user_id is not null)
);
create index notifications_recipient_idx on public.notifications (recipient_user_id, created_at desc);
create index notifications_company_idx on public.notifications (company_id, created_at desc);
create index notifications_platform_idx on public.notifications (created_at desc) where scope = 'platform';

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users (id) on delete set null,
  company_id uuid references public.companies (id) on delete restrict,
  project_id uuid,
  action text not null check (char_length(btrim(action)) between 1 and 120),
  entity_type text not null check (char_length(btrim(entity_type)) between 1 and 80),
  entity_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (project_id, company_id) references public.projects (id, company_id) on delete restrict,
  check (project_id is null or company_id is not null)
);
create index audit_logs_company_idx on public.audit_logs (company_id, created_at desc);
create index audit_logs_project_idx on public.audit_logs (project_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_user_id, created_at desc);

create table private.platform_role_assignments (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role = 'platform_owner'),
  created_at timestamptz not null default now()
);
alter table private.platform_role_assignments enable row level security;
revoke all on private.platform_role_assignments from public, anon, authenticated;

create table public.roles (
  code public.siteflow_role primary key,
  scope text not null check (scope in ('company', 'project')),
  label text not null
);
create table public.permissions (
  code text primary key,
  description text not null
);
create table public.role_permissions (
  role_code public.siteflow_role not null references public.roles (code),
  permission_code text not null references public.permissions (code),
  primary key (role_code, permission_code)
);
create index role_permissions_permission_idx on public.role_permissions (permission_code);

insert into public.roles (code, scope, label) values
  ('company_admin', 'company', 'Company administrator'),
  ('site_manager', 'project', 'Site manager'),
  ('procurement', 'project', 'Procurement'),
  ('traffic_marshal', 'project', 'Traffic marshal'),
  ('supervisor', 'project', 'Supervisor'),
  ('finance', 'project', 'Finance'),
  ('commercial', 'project', 'Commercial');
insert into public.permissions (code, description) values
  ('company.manage', 'Manage the company workspace and its projects'),
  ('project.read', 'Read assigned project records'),
  ('project.members.review', 'Review access requests and assignments for a project'),
  ('orders.create', 'Create purchase orders and scheduled loads'),
  ('routing.approve', 'Approve unloading directions'),
  ('gate.record', 'Record vehicle arrival and departure'),
  ('receipts.approve', 'Approve goods received'),
  ('invoices.reconcile', 'Record and reconcile invoices'),
  ('finance.read', 'Read authorized commercial and finance records');
insert into public.role_permissions (role_code, permission_code)
select code, 'project.read' from public.roles;
insert into public.role_permissions (role_code, permission_code) values
  ('company_admin', 'company.manage'),
  ('company_admin', 'project.members.review'),
  ('company_admin', 'routing.approve'),
  ('company_admin', 'finance.read'),
  ('site_manager', 'project.members.review'),
  ('site_manager', 'routing.approve'),
  ('procurement', 'orders.create'),
  ('traffic_marshal', 'gate.record'),
  ('supervisor', 'receipts.approve'),
  ('finance', 'invoices.reconcile'),
  ('finance', 'finance.read'),
  ('commercial', 'finance.read');

-- Confirmed email accounts only. Current assignment revocation is effective without refreshing a JWT.
create function private.is_verified_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where u.id = (select auth.uid())
      and u.email is not null
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and not coalesce(u.is_anonymous, false)
      and (u.banned_until is null or u.banned_until <= now())
  );
$$;

create function private.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_verified_user() and exists (
    select 1 from private.platform_role_assignments as r
    where r.user_id = (select auth.uid()) and r.role = 'platform_owner'
  );
$$;

create function private.has_company_role(
  p_company_id uuid, p_allowed_roles public.siteflow_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_verified_user() and not private.is_platform_owner() and exists (
    select 1
    from public.companies as c
    join public.company_memberships as m on m.company_id = c.id
    where c.id = p_company_id and c.status = 'approved'
      and m.user_id = (select auth.uid()) and m.status = 'approved'
      and (p_allowed_roles is null or m.role = any(p_allowed_roles))
  );
$$;

-- Administrative parent-company roles are inherited only as company_admin.
-- Assignment to a different project or department grants no access here.
create function private.has_project_role(
  p_project_id uuid, p_allowed_roles public.siteflow_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_verified_user() and not private.is_platform_owner() and exists (
    select 1
    from public.projects as p
    join public.companies as c on c.id = p.company_id and c.status = 'approved'
    where p.id = p_project_id
      and (
        (
          (p_allowed_roles is null or 'company_admin'::public.siteflow_role = any(p_allowed_roles))
          and exists (
            select 1 from public.company_memberships as cm
            where cm.company_id = p.company_id and cm.user_id = (select auth.uid())
              and cm.status = 'approved' and cm.role = 'company_admin'
          )
        )
        or exists (
          select 1 from public.project_memberships as pm
          where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.status = 'approved'
            and (p_allowed_roles is null or pm.role = any(p_allowed_roles))
        )
      )
  );
$$;

create function private.can_read_project(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select private.has_project_role(p_project_id); $$;

create function private.can_write_project(
  p_project_id uuid, p_allowed_roles public.siteflow_role[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_role(p_project_id, p_allowed_roles) and exists (
    select 1
    from public.projects as p
    join public.subscriptions as s on s.project_id = p.id and s.company_id = p.company_id
    where p.id = p_project_id and p.status = 'active'
      and s.status in ('active', 'trialing', 'cancelling')
      and s.current_period_start <= now() and s.current_period_end > now()
  );
$$;

create function private.can_review_project(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_project_role(p_project_id, array['company_admin', 'site_manager']::public.siteflow_role[]);
$$;

create function private.can_read_company(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_verified_user() and (
    private.is_platform_owner()
    or exists (
      select 1 from public.companies as c
      where c.id = p_company_id and (
        c.created_by = (select auth.uid())
        or (
          c.status = 'approved' and (
            exists (
              select 1 from public.company_memberships as cm
              where cm.company_id = c.id and cm.user_id = (select auth.uid()) and cm.status = 'approved'
            )
            or exists (
              select 1
              from public.projects as p
              join public.project_memberships as pm on pm.project_id = p.id
              where p.company_id = c.id and pm.user_id = (select auth.uid()) and pm.status = 'approved'
            )
          )
        )
      )
    )
  );
$$;

create function private.can_read_notification(
  p_scope public.notification_scope, p_recipient uuid, p_company_id uuid, p_project_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_verified_user()
    and (p_recipient is null or p_recipient = (select auth.uid()))
    and case p_scope
      when 'platform' then private.is_platform_owner()
      when 'personal' then p_recipient = (select auth.uid())
      when 'company' then
        not private.is_platform_owner() and (
          private.has_company_role(p_company_id, array['company_admin']::public.siteflow_role[])
          or private.can_review_project(p_project_id)
          or (p_recipient = (select auth.uid()) and private.can_read_project(p_project_id))
        )
    end;
$$;

-- These projection functions intentionally omit operational fields and private profile attributes.
create function private.platform_project_directory()
returns table (id uuid, company_id uuid, name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.company_id, p.name
  from public.projects as p
  where (select private.is_platform_owner())
  order by p.company_id, p.name, p.id;
$$;

create function private.project_people_directory(p_project_id uuid)
returns table (id uuid, full_name text, email text)
language sql stable security definer set search_path = ''
as $$
  select person.id, person.full_name, person.email
  from public.profiles as person
  where (select private.can_review_project(p_project_id))
    and (
      exists (
        select 1 from public.project_memberships as m
        where m.project_id = p_project_id and m.user_id = person.id
      )
      or exists (
        select 1 from public.employee_applications as a
        where a.project_id = p_project_id and a.user_id = person.id
      )
    )
  order by person.full_name, person.id;
$$;

create function public.is_verified_user()
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.is_verified_user(); $$;
create function public.is_platform_owner()
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.is_platform_owner(); $$;
create function public.can_read_project(p_project_id uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.can_read_project(p_project_id); $$;
create function public.can_write_project(
  p_project_id uuid, p_allowed_roles public.siteflow_role[] default null
)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.can_write_project(p_project_id, p_allowed_roles); $$;
create function public.platform_project_directory()
returns table (id uuid, company_id uuid, name text)
language sql stable security invoker set search_path = ''
as $$ select * from private.platform_project_directory(); $$;
create function public.project_people_directory(p_project_id uuid)
returns table (id uuid, full_name text, email text)
language sql stable security invoker set search_path = ''
as $$ select * from private.project_people_directory(p_project_id); $$;

create function private.set_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- The Auth trigger synchronizes the email; users cannot update its profile copy directly.
-- Registration metadata supplies display text only.
create function private.sync_auth_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is not null and btrim(new.email) <> '' and not coalesce(new.is_anonymous, false) then
    insert into public.profiles (id, email, full_name)
    values (
      new.id,
      lower(btrim(new.email)),
      coalesce(nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''),
        nullif(left(split_part(new.email, '@', 1), 120), ''), 'SiteFlow user')
    )
    on conflict (id) do update set email = excluded.email, updated_at = now();
  end if;
  return new;
end;
$$;

create trigger siteflow_sync_auth_profile
  after insert or update of email on auth.users
  for each row execute function private.sync_auth_profile();

insert into public.profiles (id, email, full_name)
select
  u.id, lower(btrim(u.email)),
  coalesce(nullif(left(btrim(u.raw_user_meta_data ->> 'full_name'), 120), ''),
    nullif(left(split_part(u.email, '@', 1), 120), ''), 'SiteFlow user')
from auth.users as u
where u.email is not null and btrim(u.email) <> '' and not coalesce(u.is_anonymous, false)
on conflict (id) do nothing;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'companies', 'company_applications', 'company_memberships', 'projects',
    'project_memberships', 'employee_applications', 'subscriptions'
  ] loop
    execute format('create trigger siteflow_touch_updated_at before update on public.%I for each row execute function private.set_updated_at()', table_name);
  end loop;
  foreach table_name in array array[
    'profiles', 'companies', 'company_applications', 'company_memberships', 'projects',
    'project_memberships', 'project_invitations', 'employee_applications', 'subscriptions',
    'notifications', 'audit_logs', 'roles', 'permissions', 'role_permissions'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
  end loop;
end;
$$;

-- Core business changes flow through separately granted, transactional RPCs.
grant select on
  public.profiles, public.companies, public.company_applications, public.company_memberships, public.projects,
  public.project_memberships, public.employee_applications, public.subscriptions,
  public.notifications, public.audit_logs, public.roles, public.permissions, public.role_permissions
  to authenticated;
grant select (id, project_id, invited_email, requested_role, created_by, expires_at, revoked_at, used_at, used_by, created_at)
  on public.project_invitations to authenticated;
grant update (full_name, first_name, middle_name, last_name, phone, avatar_url)
  on public.profiles to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function
  private.is_verified_user(),
  private.is_platform_owner(),
  private.has_company_role(uuid, public.siteflow_role[]),
  private.has_project_role(uuid, public.siteflow_role[]),
  private.can_read_project(uuid),
  private.can_write_project(uuid, public.siteflow_role[]),
  private.can_review_project(uuid),
  private.can_read_company(uuid),
  private.can_read_notification(public.notification_scope, uuid, uuid, uuid),
  private.platform_project_directory(),
  private.project_people_directory(uuid)
  to authenticated;

revoke execute on function
  public.is_verified_user(), public.is_platform_owner(), public.can_read_project(uuid),
  public.can_write_project(uuid, public.siteflow_role[]), public.platform_project_directory(),
  public.project_people_directory(uuid)
  from public, anon, authenticated;
grant execute on function
  public.is_verified_user(), public.is_platform_owner(), public.can_read_project(uuid),
  public.can_write_project(uuid, public.siteflow_role[]), public.platform_project_directory(),
  public.project_people_directory(uuid)
  to authenticated;

create policy profiles_read_self on public.profiles
  for select to authenticated using ((select private.is_verified_user()) and id = (select auth.uid()));
create policy profiles_update_self on public.profiles
  for update to authenticated
  using ((select private.is_verified_user()) and id = (select auth.uid()))
  with check ((select private.is_verified_user()) and id = (select auth.uid()));

create policy companies_read_registry_scope on public.companies
  for select to authenticated using (private.can_read_company(id));
create policy company_applications_read_scope on public.company_applications
  for select to authenticated
  using ((select private.is_verified_user()) and (applicant_user_id = (select auth.uid()) or (select private.is_platform_owner())));

create policy company_memberships_read_scope on public.company_memberships
  for select to authenticated using (
    (select private.is_verified_user()) and not (select private.is_platform_owner()) and (
      user_id = (select auth.uid())
      or private.has_company_role(company_id, array['company_admin']::public.siteflow_role[])
    )
  );

create policy projects_read_assigned on public.projects
  for select to authenticated using (private.can_read_project(id));
create policy project_memberships_read_scope on public.project_memberships
  for select to authenticated using (
    (select private.is_verified_user()) and not (select private.is_platform_owner())
    and (user_id = (select auth.uid()) or private.can_review_project(project_id))
  );
create policy invitations_read_review_scope on public.project_invitations
  for select to authenticated using (private.can_review_project(project_id));
create policy employee_applications_read_scope on public.employee_applications
  for select to authenticated using (
    (select private.is_verified_user()) and not (select private.is_platform_owner())
    and (user_id = (select auth.uid()) or private.can_review_project(project_id))
  );

create policy subscriptions_read_billing_scope on public.subscriptions
  for select to authenticated using (
    (select private.is_platform_owner())
    or private.has_company_role(company_id, array['company_admin']::public.siteflow_role[])
  );

create policy notifications_read_scope on public.notifications
  for select to authenticated
  using (private.can_read_notification(scope, recipient_user_id, company_id, project_id));

create policy audit_logs_read_administrative_scope on public.audit_logs
  for select to authenticated using (
    (select private.is_verified_user()) and (
      (actor_user_id = (select auth.uid()) and ((select private.is_platform_owner()) or private.can_read_company(company_id)))
      or private.has_company_role(company_id, array['company_admin']::public.siteflow_role[])
      or private.can_review_project(project_id)
    )
  );

create policy roles_read_verified on public.roles
  for select to authenticated using ((select private.is_verified_user()));
create policy permissions_read_verified on public.permissions
  for select to authenticated using ((select private.is_verified_user()));
create policy role_permissions_read_verified on public.role_permissions
  for select to authenticated using ((select private.is_verified_user()));
