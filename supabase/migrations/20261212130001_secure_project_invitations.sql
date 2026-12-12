-- Project invitation membership changes are read immediately by the existing RLS
-- predicates. The access cutoff survives corrections and blocks stale invitations.
alter table public.project_memberships
  add column source_invitation_id uuid,
  add column access_revoked_at timestamptz,
  add foreign key (source_invitation_id, project_id)
    references public.project_invitations (id, project_id) on delete set null (source_invitation_id);

update public.project_memberships
set access_revoked_at = updated_at where status = 'revoked';

update public.project_memberships as m
set source_invitation_id = a.invitation_id
from public.employee_applications as a
join public.project_invitations as i on i.id = a.invitation_id and i.used_by = a.user_id
where a.project_id = m.project_id and a.user_id = m.user_id
  and a.status in ('approved', 'revoked');

create function private.track_project_invitation_access()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'revoked' then
    if tg_op = 'INSERT' or old.status <> 'revoked' then
      new.access_revoked_at := pg_catalog.clock_timestamp();
    end if;
    return new;
  end if;

  if new.status = 'approved' then
    -- Existing pending applications still have a legacy manager decision path.
    if new.source_invitation_id is null then
      select a.invitation_id into new.source_invitation_id
      from public.employee_applications as a
      join public.project_invitations as i on i.id = a.invitation_id and i.used_by = a.user_id
      where a.project_id = new.project_id and a.user_id = new.user_id
        and a.status in ('pending', 'approved');
    end if;

    if exists (
      select 1 from public.project_invitations as i
      where i.id = new.source_invitation_id and i.revoked_at is not null
    ) then
      raise exception 'Issue a new invitation to restore this project access.' using errcode = '55000';
    end if;
  end if;
  return new;
end;
$$;

create trigger siteflow_track_project_invitation_access
before insert or update of status, source_invitation_id on public.project_memberships
for each row execute function private.track_project_invitation_access();

revoke all on function private.track_project_invitation_access() from public, anon, authenticated, service_role;

-- Unknown codes share a fixed bucket. Known codes and verified redemption
-- actors have separate buckets. No client-provided identity or IP is trusted.
create table private.project_invitation_limits (
  bucket text primary key,
  window_started timestamptz not null,
  attempts integer not null check (attempts > 0)
);
alter table private.project_invitation_limits enable row level security;
revoke all on table private.project_invitation_limits from public, anon, authenticated, service_role;

create function private.record_project_invitation_attempt(p_bucket text, p_maximum integer)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  insert into private.project_invitation_limits as l (bucket, window_started, attempts)
  values (p_bucket, v_now, 1)
  on conflict (bucket) do update set
    window_started = case when l.window_started <= v_now - interval '10 minutes' then v_now else l.window_started end,
    attempts = case when l.window_started <= v_now - interval '10 minutes' then 1 else l.attempts + 1 end
  where l.window_started <= v_now - interval '10 minutes' or l.attempts < p_maximum;
  return found;
end;
$$;

revoke all on function private.record_project_invitation_attempt(text, integer)
  from public, anon, authenticated, service_role;

create or replace function private.create_project_invitation(
  p_project_id uuid, p_invited_email text, p_requested_role public.siteflow_role, p_expires_at timestamptz
)
returns table (invitation_id uuid, invite_token text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_project_company(p_project_id);
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(p_invited_email)), '');
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_expiry timestamptz := coalesce(p_expires_at, v_now + interval '7 days');
  v_token text;
  v_invitation uuid;
begin
  if not private.workflow_can_manage_project(p_project_id, v_company) then
    raise exception 'A manager for this project is required.' using errcode = '42501';
  end if;
  if p_requested_role is null or p_requested_role = 'company_admin' then
    raise exception 'Choose a project role.' using errcode = '22023';
  end if;
  if p_requested_role = 'site_manager' and not private.has_company_role(v_company, array['company_admin'::public.siteflow_role]) then
    raise exception 'Only a company administrator can invite a site manager.' using errcode = '42501';
  end if;
  if v_expiry <= v_now or v_expiry > v_now + interval '30 days'
    or (v_email is not null and (pg_catalog.length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) then
    raise exception 'Enter a valid email and expiry within 30 days.' using errcode = '22023';
  end if;

  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.project_invitations (project_id, token_hash, invited_email, requested_role, created_by, created_at, expires_at)
    values (p_project_id, private.workflow_invite_hash(v_token), v_email, p_requested_role, v_actor, v_now, v_expiry)
    returning id into v_invitation;
  perform private.workflow_audit(v_actor, v_company, p_project_id, 'project_invitation_created', 'project_invitation', v_invitation);

  return query select v_invitation, v_token, v_expiry;
end;
$$;

create or replace function private.resolve_project_invitation(p_token text)
returns table (project_id uuid, project_name text, company_name text, requested_role public.siteflow_role, expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_digest text;
  v_id uuid;
begin
  if p_token ~ '^[0-9a-f]{64}$' then
    v_digest := private.workflow_invite_hash(p_token);
    select i.id into v_id from public.project_invitations as i where i.token_hash = v_digest;
  end if;
  if v_id is null then
    perform private.record_project_invitation_attempt('resolve:unknown', 120);
    return;
  end if;
  if not private.record_project_invitation_attempt('resolve:' || v_id::text, 40) then
    return;
  end if;

  return query select p.id, p.name, c.name, i.requested_role, i.expires_at
    from public.project_invitations as i
    join public.projects as p on p.id = i.project_id
    join public.companies as c on c.id = p.company_id
    where i.id = v_id and i.expires_at > pg_catalog.clock_timestamp()
      and i.revoked_at is null and i.used_at is null and i.requested_role is not null
      and p.status = 'active' and c.status = 'approved'
      and (i.invited_email is null or (select auth.uid()) is null or exists (
        select 1 from auth.users as u where u.id = (select auth.uid())
          and pg_catalog.lower(pg_catalog.btrim(u.email)) = i.invited_email and private.is_verified_user()
      ));
end;
$$;

create or replace function public.resolve_project_invitation(p_token text)
returns table (project_id uuid, project_name text, company_name text, requested_role public.siteflow_role, expires_at timestamptz)
language sql volatile security invoker set search_path = ''
as $$ select * from private.resolve_project_invitation(p_token); $$;

create function private.redeem_project_invitation(p_token text)
returns table (project_id uuid, outcome text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_invitation public.project_invitations%rowtype;
  v_membership public.project_memberships%rowtype;
  v_company uuid;
  v_email text;
  v_profile jsonb;
  v_first text;
  v_last text;
  v_phone text;
  v_application_id uuid;
  v_now timestamptz;
begin
  if private.is_platform_owner()
    or not private.record_project_invitation_attempt('redeem:' || v_actor::text, 20)
    or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return query select null::uuid, 'unavailable'::text;
    return;
  end if;

  select i.* into v_invitation
    from public.project_invitations as i where i.token_hash = private.workflow_invite_hash(p_token) for update;
  v_company := private.workflow_project_company(v_invitation.project_id);
  if v_company is null or v_invitation.revoked_at is not null or v_invitation.requested_role is null then
    return query select null::uuid, 'unavailable'::text;
    return;
  end if;

  select pg_catalog.lower(pg_catalog.btrim(u.email)), u.raw_user_meta_data -> 'project_profile_draft'
    into v_email, v_profile from auth.users as u where u.id = v_actor for update;
  if v_invitation.invited_email is not null and v_invitation.invited_email is distinct from v_email then
    return query select null::uuid, 'unavailable'::text;
    return;
  end if;
  if private.has_company_role(v_company, array['company_admin'::public.siteflow_role]) then
    return query select v_invitation.project_id, 'existing_access'::text;
    return;
  end if;

  select a.id into v_application_id from public.employee_applications as a
    where a.project_id = v_invitation.project_id and a.user_id = v_actor for update;
  select m.* into v_membership from public.project_memberships as m
    where m.project_id = v_invitation.project_id and m.user_id = v_actor for update;
  v_now := pg_catalog.clock_timestamp();

  if v_invitation.used_by = v_actor and v_membership.status = 'approved'
    and v_membership.source_invitation_id = v_invitation.id then
    return query select v_invitation.project_id, 'joined'::text;
    return;
  end if;
  if v_invitation.used_at is not null or v_invitation.expires_at <= v_now
    or v_invitation.created_at <= v_membership.access_revoked_at then
    return query select null::uuid, 'unavailable'::text;
    return;
  end if;
  if v_membership.status = 'approved' then
    return query select v_invitation.project_id, 'existing_access'::text;
    return;
  end if;

  insert into public.project_memberships (project_id, user_id, role, status, approved_by, approved_at, source_invitation_id)
  values (v_invitation.project_id, v_actor, v_invitation.requested_role, 'approved', v_invitation.created_by, v_now, v_invitation.id)
  on conflict on constraint project_memberships_project_id_user_id_key do update
    set role = excluded.role, status = excluded.status, approved_by = excluded.approved_by,
      approved_at = excluded.approved_at, source_invitation_id = excluded.source_invitation_id
    where public.project_memberships.status <> 'approved'
      and (public.project_memberships.access_revoked_at is null
        or v_invitation.created_at > public.project_memberships.access_revoked_at);
  if not found then
    return query select null::uuid, 'unavailable'::text;
    return;
  end if;

  update public.project_invitations set used_at = v_now, used_by = v_actor where id = v_invitation.id;

  update public.employee_applications set status = 'revoked', reviewed_at = v_now
    where id = v_application_id and status in ('pending', 'action_required');

  v_first := pg_catalog.btrim(v_profile ->> 'first_name');
  v_last := pg_catalog.btrim(v_profile ->> 'last_name');
  v_phone := pg_catalog.btrim(v_profile ->> 'phone');
  if pg_catalog.length(v_first) between 1 and 59 and pg_catalog.length(v_last) between 1 and 60
    and pg_catalog.length(v_phone) between 7 and 40 and v_phone ~ '^[+0-9().[:space:]-]+$'
    and pg_catalog.length(pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g')) between 7 and 15 then
    update public.profiles set first_name = v_first, last_name = v_last, full_name = v_first || ' ' || v_last, phone = v_phone
      where id = v_actor;
  end if;

  insert into public.notifications (company_id, project_id, scope, type, title, body)
  values (v_company, v_invitation.project_id, 'company', 'project_invitation_redeemed',
    'Employee joined project', 'A verified employee accepted a project invitation.');
  perform private.workflow_audit(v_actor, v_company, v_invitation.project_id, 'project_invitation_redeemed', 'project_invitation',
    v_invitation.id, pg_catalog.jsonb_build_object('role', v_invitation.requested_role));

  return query select v_invitation.project_id, 'joined'::text;
end;
$$;

create function public.redeem_project_invitation(p_token text)
returns table (project_id uuid, outcome text)
language sql security invoker set search_path = ''
as $$ select * from private.redeem_project_invitation(p_token); $$;

revoke all on function public.redeem_project_invitation(text), private.redeem_project_invitation(text)
  from public, anon, authenticated, service_role;
grant execute on function public.redeem_project_invitation(text), private.redeem_project_invitation(text)
  to authenticated;

create or replace function private.revoke_project_invitation(p_invitation_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_invitation public.project_invitations%rowtype;
  v_company uuid;
  v_company_admin boolean;
  v_application uuid;
  v_membership public.project_memberships%rowtype;
  v_now timestamptz;
begin
  select i.* into v_invitation from public.project_invitations as i where i.id = p_invitation_id for update;
  select p.company_id into v_company from public.projects as p where p.id = v_invitation.project_id;

  if not private.workflow_can_manage_project(v_invitation.project_id, v_company) then
    raise exception 'A manager for this project is required.' using errcode = '42501';
  end if;
  v_company_admin := private.has_company_role(v_company, array['company_admin'::public.siteflow_role]);
  if not v_company_admin and v_invitation.requested_role = 'site_manager' then
    raise exception 'Only a company administrator can revoke a site manager invitation.' using errcode = '42501';
  end if;
  if v_invitation.revoked_at is not null then
    return p_invitation_id;
  end if;

  select a.id into v_application from public.employee_applications as a
    where a.invitation_id = p_invitation_id and a.project_id = v_invitation.project_id
      and a.user_id = v_invitation.used_by for update;
  select m.* into v_membership from public.project_memberships as m
    where m.project_id = v_invitation.project_id and m.user_id = v_invitation.used_by
      and (m.source_invitation_id = p_invitation_id or (m.source_invitation_id is null and v_application is not null))
    for update;
  if not v_company_admin and v_membership.role = 'site_manager' then
    raise exception 'Only a company administrator can revoke site manager access.' using errcode = '42501';
  end if;

  v_now := pg_catalog.clock_timestamp();
  update public.project_invitations set revoked_at = v_now where id = p_invitation_id;
  update public.employee_applications
    set status = 'revoked', reviewed_by = v_actor, reviewed_at = v_now
    where id = v_application and status in ('pending', 'action_required', 'approved');
  update public.project_memberships set status = 'revoked', access_revoked_at = v_now where id = v_membership.id;
  if found then
    insert into public.notifications (recipient_user_id, company_id, project_id, scope, type, title, body)
    values (v_membership.user_id, v_company, v_invitation.project_id, 'personal', 'project_access_revoked',
      'Project access revoked', 'An authorised manager revoked the invitation linked to your project access.');
  end if;
  perform private.workflow_audit(v_actor, v_company, v_invitation.project_id, 'project_invitation_revoked',
    'project_invitation', p_invitation_id, pg_catalog.jsonb_build_object('membership_id', v_membership.id));
  return p_invitation_id;
end;
$$;

-- Legacy pending applications retain their decision routes. A new invitation
-- can only go through verified redemption using its assigned role.
revoke all on function public.submit_employee_application(text, public.siteflow_role),
  private.submit_employee_application(text, public.siteflow_role)
  from public, anon, authenticated, service_role;

comment on function public.redeem_project_invitation(text) is
  'Accept a single-use invitation for the currently verified user. Assigned project role is read from the stored invitation.';
