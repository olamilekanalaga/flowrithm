-- Operational mutations are exposed through invoker wrappers. The private
-- implementations are definer functions because clients have no direct write grants.
-- Every mutation derives its actor from the verified Auth session and authorises
-- the affected tenant before writing. The audit log records no invitation secrets.

create table private.siteflow_settings (
  id boolean primary key default true check (id),
  manual_billing_enabled boolean not null default false
);
alter table private.siteflow_settings enable row level security;
revoke all on table private.siteflow_settings from public, anon, authenticated, service_role;
insert into private.siteflow_settings default values;

create function private.workflow_actor()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not private.is_verified_user() then
    raise exception 'A verified account is required.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create function private.workflow_audit(
  p_actor uuid, p_company uuid, p_project uuid, p_action text,
  p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_logs
    (actor_user_id, company_id, project_id, action, entity_type, entity_id, details)
  values
    (p_actor, p_company, p_project, p_action, p_entity_type, p_entity_id, p_details);
$$;

create function private.workflow_project_company(p_project_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select p.company_id
  from public.projects as p
  join public.companies as c on c.id = p.company_id
  where p.id = p_project_id and p.status = 'active' and c.status = 'approved';
$$;

create function private.workflow_can_manage_project(p_project_id uuid, p_company_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_company_id is not null and (
    private.has_company_role(p_company_id, array['company_admin'::public.siteflow_role])
    or private.has_project_role(p_project_id, array['site_manager'::public.siteflow_role])
  );
$$;

create function private.workflow_invite_hash(p_token text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8')), 'hex');
$$;

create function private.submit_company_registration(
  p_name text, p_registration_number text, p_contact_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_name text := pg_catalog.btrim(p_name);
  v_number text := pg_catalog.upper(pg_catalog.btrim(p_registration_number));
  v_contact text := pg_catalog.btrim(p_contact_name);
  v_email text;
  v_company uuid;
  v_application uuid;
begin
  if v_name is null or pg_catalog.length(v_name) not between 2 and 160
    or v_contact is null or pg_catalog.length(v_contact) not between 2 and 120
    or v_number is null or v_number !~ '^[A-Z0-9]{8}$' then
    raise exception 'Enter a company name, an eight-character registration number and a contact name.'
      using errcode = '22023';
  end if;

  select pg_catalog.lower(u.email) into v_email from auth.users as u where u.id = v_actor;
  if v_email is null then
    raise exception 'A verified email is required.' using errcode = '42501';
  end if;

  -- Serialise applications by one actor. The registry number uniqueness constraint
  -- separately protects against concurrent submissions from different actors.
  perform 1 from auth.users as u where u.id = v_actor for update;
  select a.id into v_application
  from public.company_applications as a
  join public.companies as c on c.id = a.company_id
  where a.applicant_user_id = v_actor and a.status = 'pending'
    and c.registration_number = v_number and c.name = v_name and c.contact_name = v_contact;
  if found then
    return v_application;
  end if;
  if exists (
    select 1 from public.company_applications as a where a.applicant_user_id = v_actor and a.status = 'pending'
  ) then
    raise exception 'An application is already awaiting review.' using errcode = '23505';
  end if;

  insert into public.companies (name, registration_number, contact_name, contact_email, status, created_by)
    values (v_name, v_number, v_contact, v_email, 'pending', v_actor)
    returning id into v_company;
  insert into public.company_applications (company_id, applicant_user_id, status)
    values (v_company, v_actor, 'pending')
    returning id into v_application;
  insert into public.notifications (company_id, scope, type, title, body)
    values (v_company, 'platform', 'company_registration_submitted', 'Company application submitted',
      'A registered-company application is awaiting platform review.');

  perform private.workflow_audit(v_actor, v_company, null, 'company_registration_submitted', 'company_application', v_application);
  return v_application;
end;
$$;

create function private.decide_company_registration(p_application_id uuid, p_decision text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_application public.company_applications%rowtype;
  v_note text := nullif(pg_catalog.btrim(p_note), '');
  v_status public.membership_status;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner approval is required.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject')
    or pg_catalog.length(v_note) > 500 or (p_decision = 'reject' and v_note is null) then
    raise exception 'Enter a valid decision and a short rejection reason where applicable.' using errcode = '22023';
  end if;

  select a.* into v_application from public.company_applications as a where a.id = p_application_id for update;
  if not found or v_application.applicant_user_id = v_actor then
    raise exception 'This company application cannot be reviewed.' using errcode = '42501';
  end if;
  if v_application.status <> 'pending' then
    raise exception 'This company application has already been reviewed.' using errcode = '55000';
  end if;

  if p_decision = 'approve' then
    update public.companies
      set status = 'approved', approved_by = v_actor, approved_at = pg_catalog.now(), updated_at = pg_catalog.now()
      where id = v_application.company_id and status = 'pending';
    if not found then
      raise exception 'This company is not awaiting approval.' using errcode = '55000';
    end if;
    insert into public.company_memberships (company_id, user_id, role, status, approved_by, approved_at)
      values (v_application.company_id, v_application.applicant_user_id, 'company_admin', 'approved', v_actor, pg_catalog.now());
    v_status := 'approved';
  else
    update public.companies set status = 'rejected', updated_at = pg_catalog.now()
      where id = v_application.company_id and status = 'pending';
    if not found then
      raise exception 'This company is not awaiting approval.' using errcode = '55000';
    end if;
    v_status := 'rejected';
  end if;

  update public.company_applications
    set status = v_status, decision_note = v_note, reviewed_by = v_actor,
      reviewed_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where id = p_application_id;

  insert into public.notifications (recipient_user_id, company_id, scope, type, title, body)
    values (v_application.applicant_user_id, v_application.company_id, 'personal', 'company_registration_' || v_status::text,
      'Company application ' || v_status::text, 'Open your account to view the company decision.');

  perform private.workflow_audit(v_actor, v_application.company_id, null,
    'company_registration_' || v_status::text, 'company_application', p_application_id);
  return v_application.company_id;
end;
$$;

create function private.create_project(p_company_id uuid, p_name text, p_location text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_name text := pg_catalog.btrim(p_name);
  v_location text := pg_catalog.btrim(p_location);
  v_project uuid;
begin
  if not private.has_company_role(p_company_id, array['company_admin'::public.siteflow_role]) then
    raise exception 'A company administrator is required.' using errcode = '42501';
  end if;
  if v_name is null or pg_catalog.length(v_name) not between 2 and 160
    or v_location is null or pg_catalog.length(v_location) not between 2 and 160 then
    raise exception 'Enter a project name and location.' using errcode = '22023';
  end if;

  perform 1 from public.companies as c where c.id = p_company_id and c.status = 'approved' for update;
  if not found then
    raise exception 'The company is unavailable.' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.projects as p where p.company_id = p_company_id and pg_catalog.lower(p.name) = pg_catalog.lower(v_name)
  ) then
    raise exception 'This project name is already registered for the company.' using errcode = '23505';
  end if;

  insert into public.projects (company_id, name, location, status, created_by)
    values (p_company_id, v_name, v_location, 'active', v_actor) returning id into v_project;
  perform private.workflow_audit(v_actor, p_company_id, v_project, 'project_created', 'project', v_project);
  return v_project;
end;
$$;

create function private.create_project_invitation(
  p_project_id uuid, p_invited_email text, p_requested_role public.siteflow_role, p_expires_at timestamptz
)
returns table (invitation_id uuid, invite_token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_project_company(p_project_id);
  v_email text := nullif(pg_catalog.lower(pg_catalog.btrim(p_invited_email)), '');
  v_expiry timestamptz := coalesce(p_expires_at, pg_catalog.now() + interval '7 days');
  v_token text;
  v_invitation uuid;
begin
  if not private.workflow_can_manage_project(p_project_id, v_company) then
    raise exception 'A manager for this project is required.' using errcode = '42501';
  end if;
  if p_requested_role = 'company_admin' then
    raise exception 'Company administrator is not an invitation role.' using errcode = '22023';
  end if;
  if p_requested_role = 'site_manager' and not private.has_company_role(v_company, array['company_admin'::public.siteflow_role]) then
    raise exception 'Only a company administrator can invite a site manager.' using errcode = '42501';
  end if;
  if v_expiry <= pg_catalog.now() or v_expiry > pg_catalog.now() + interval '30 days'
    or (v_email is not null and (pg_catalog.length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) then
    raise exception 'Enter a valid email and choose an expiry within 30 days.' using errcode = '22023';
  end if;

  v_token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
  insert into public.project_invitations (project_id, token_hash, invited_email, requested_role, created_by, expires_at)
    values (p_project_id, private.workflow_invite_hash(v_token), v_email, p_requested_role, v_actor, v_expiry)
    returning id into v_invitation;

  perform private.workflow_audit(v_actor, v_company, p_project_id, 'project_invitation_created', 'project_invitation', v_invitation);
  return query select v_invitation, v_token, v_expiry;
end;
$$;

create function private.resolve_project_invitation(p_token text)
returns table (project_id uuid, project_name text, company_name text, requested_role public.siteflow_role, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- This read is available before sign-in only to someone holding the random
  -- invitation code. It never exposes email, token hash or member information.
  select p.id, p.name, c.name, i.requested_role, i.expires_at
  from public.project_invitations as i
  join public.projects as p on p.id = i.project_id
  join public.companies as c on c.id = p.company_id
  where p_token ~ '^[0-9a-f]{64}$' and i.token_hash = private.workflow_invite_hash(p_token)
    and i.expires_at > pg_catalog.now() and i.revoked_at is null and i.used_at is null
    and p.status = 'active' and c.status = 'approved';
$$;

create function private.revoke_project_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_invitation public.project_invitations%rowtype;
  v_company uuid;
begin
  select i.* into v_invitation
    from public.project_invitations as i where i.id = p_invitation_id for update;
  v_company := private.workflow_project_company(v_invitation.project_id);
  if not private.workflow_can_manage_project(v_invitation.project_id, v_company) then
    raise exception 'A manager for this project is required.' using errcode = '42501';
  end if;
  if v_invitation.revoked_at is null and v_invitation.used_at is null then
    update public.project_invitations set revoked_at = pg_catalog.now() where id = p_invitation_id;
    perform private.workflow_audit(v_actor, v_company, v_invitation.project_id,
      'project_invitation_revoked', 'project_invitation', p_invitation_id);
  end if;
  return p_invitation_id;
end;
$$;

create function private.submit_employee_application(p_token text, p_requested_role public.siteflow_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_invitation public.project_invitations%rowtype;
  v_company uuid;
  v_email text;
  v_role public.siteflow_role;
  v_application uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'This invitation is unavailable.' using errcode = '22023';
  end if;
  select i.* into v_invitation
    from public.project_invitations as i where i.token_hash = private.workflow_invite_hash(p_token) for update;
  v_company := private.workflow_project_company(v_invitation.project_id);
  select pg_catalog.lower(u.email) into v_email from auth.users as u where u.id = v_actor;
  if v_company is null or v_invitation.revoked_at is not null
    or (v_invitation.invited_email is not null and pg_catalog.lower(v_invitation.invited_email) is distinct from v_email) then
    raise exception 'This invitation is unavailable.' using errcode = '22023';
  end if;

  if v_invitation.used_by = v_actor then
    select a.id into v_application
    from public.employee_applications as a
    where a.invitation_id = v_invitation.id and a.user_id = v_actor;
    if found then
      return v_application;
    end if;
  end if;
  if v_invitation.used_at is not null or v_invitation.expires_at <= pg_catalog.now() then
    raise exception 'This invitation is unavailable.' using errcode = '22023';
  end if;
  v_role := coalesce(p_requested_role, v_invitation.requested_role);
  if v_role is null or v_role = 'company_admin' then
    raise exception 'Choose a project role.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.project_memberships as pm
      where pm.project_id = v_invitation.project_id and pm.user_id = v_actor and pm.status = 'approved'
  ) then
    raise exception 'You already have access to this project.' using errcode = '55000';
  end if;

  insert into public.employee_applications (project_id, user_id, invitation_id, requested_role, status)
    values (v_invitation.project_id, v_actor, v_invitation.id, v_role, 'pending') returning id into v_application;
  update public.project_invitations
    set used_at = pg_catalog.now(), used_by = v_actor where id = v_invitation.id;

  insert into public.notifications (company_id, project_id, scope, type, title, body)
    values (v_company, v_invitation.project_id, 'company', 'employee_application_submitted',
      'Project access requested', 'An employee application is awaiting project review.');
  perform private.workflow_audit(v_actor, v_company, v_invitation.project_id,
    'employee_application_submitted', 'employee_application', v_application,
    pg_catalog.jsonb_build_object('requested_role', v_role));
  return v_application;
end;
$$;

create function private.resubmit_employee_application(p_application_id uuid, p_requested_role public.siteflow_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_application public.employee_applications%rowtype;
  v_company uuid;
begin
  if p_requested_role is null or p_requested_role = 'company_admin' then
    raise exception 'Choose a project role.' using errcode = '22023';
  end if;
  select a.* into v_application from public.employee_applications as a
    where a.id = p_application_id and a.user_id = v_actor for update;
  v_company := private.workflow_project_company(v_application.project_id);
  if v_company is null or v_application.status is distinct from 'action_required'::public.membership_status then
    raise exception 'You cannot resubmit this application.' using errcode = '42501';
  end if;

  update public.employee_applications
    set status = 'pending', requested_role = p_requested_role, assigned_role = null,
      decision_note = null, reviewed_by = null, reviewed_at = null, updated_at = pg_catalog.now()
    where id = p_application_id;
  insert into public.notifications (company_id, project_id, scope, type, title, body)
    values (v_company, v_application.project_id, 'company', 'employee_application_resubmitted',
      'Project access request resubmitted', 'An updated employee application is awaiting project review.');
  perform private.workflow_audit(v_actor, v_company, v_application.project_id,
    'employee_application_resubmitted', 'employee_application', p_application_id,
    pg_catalog.jsonb_build_object('requested_role', p_requested_role));
  return p_application_id;
end;
$$;

create function private.decide_employee_application(
  p_application_id uuid, p_decision text, p_assigned_role public.siteflow_role, p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_application public.employee_applications%rowtype;
  v_membership public.project_memberships%rowtype;
  v_company uuid;
  v_company_admin boolean;
  v_note text := nullif(pg_catalog.btrim(p_note), '');
  v_status public.membership_status;
  v_action text;
begin
  if p_decision is null or p_decision not in ('approve', 'reject', 'request_changes')
    or pg_catalog.length(v_note) > 500 or (p_decision <> 'approve' and v_note is null)
    or (p_decision = 'approve' and (p_assigned_role is null or p_assigned_role = 'company_admin'))
    or (p_decision <> 'approve' and p_assigned_role is not null) then
    raise exception 'Enter a valid project role or a short decision reason.' using errcode = '22023';
  end if;

  select a.* into v_application from public.employee_applications as a where a.id = p_application_id for update;
  v_company := private.workflow_project_company(v_application.project_id);
  if not private.workflow_can_manage_project(v_application.project_id, v_company) or v_application.user_id = v_actor then
    raise exception 'This project application cannot be reviewed.' using errcode = '42501';
  end if;
  if v_application.status <> 'pending' then
    raise exception 'This application is not awaiting a decision.' using errcode = '55000';
  end if;
  v_company_admin := private.has_company_role(v_company, array['company_admin'::public.siteflow_role]);

  select pm.* into v_membership from public.project_memberships as pm
    where pm.project_id = v_application.project_id and pm.user_id = v_application.user_id for update;
  if not v_company_admin and (p_assigned_role = 'site_manager' or v_membership.role = 'site_manager') then
    raise exception 'Only a company administrator can assign or change a site manager.' using errcode = '42501';
  end if;
  if p_decision = 'approve' then
    insert into public.project_memberships (project_id, user_id, role, status, approved_by, approved_at)
      values (v_application.project_id, v_application.user_id, p_assigned_role, 'approved', v_actor, pg_catalog.now())
    on conflict (project_id, user_id) do update set
      role = excluded.role, status = excluded.status, approved_by = excluded.approved_by,
      approved_at = excluded.approved_at, updated_at = pg_catalog.now();
    v_status := 'approved';
    v_action := 'employee_application_approved';
  elsif p_decision = 'reject' then
    v_status := 'rejected';
    v_action := 'employee_application_rejected';
  else
    v_status := 'action_required';
    v_action := 'employee_application_changes_requested';
  end if;

  update public.employee_applications
    set status = v_status, assigned_role = p_assigned_role, decision_note = v_note,
      reviewed_by = v_actor, reviewed_at = pg_catalog.now(), updated_at = pg_catalog.now()
    where id = p_application_id;
  insert into public.notifications (recipient_user_id, company_id, project_id, scope, type, title, body)
    values (v_application.user_id, v_company, v_application.project_id, 'personal', v_action,
      'Project access decision', 'Open your project application to view the decision.');

  perform private.workflow_audit(v_actor, v_company, v_application.project_id, v_action, 'employee_application', p_application_id,
    pg_catalog.jsonb_build_object('status', v_status, 'assigned_role', p_assigned_role));
  return p_application_id;
end;
$$;

create function private.update_project_access(
  p_membership_id uuid, p_role public.siteflow_role, p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_membership public.project_memberships%rowtype;
  v_company uuid;
  v_role public.siteflow_role;
  v_status public.membership_status;
  v_action text;
  v_now timestamptz := pg_catalog.now();
begin
  if p_role is null or p_role = 'company_admin' or p_enabled is null then
    raise exception 'Choose a valid project role and access status.' using errcode = '22023';
  end if;

  select pm.* into v_membership
  from public.project_memberships as pm
  join public.projects as p on p.id = pm.project_id
  where pm.id = p_membership_id and pm.user_id <> v_actor
    and private.has_company_role(p.company_id, array['company_admin'::public.siteflow_role])
  for update of pm;
  if not found then
    raise exception 'This project assignment cannot be managed.' using errcode = '42501';
  end if;
  if v_membership.status not in ('approved', 'revoked') then
    raise exception 'Review the application before changing this assignment.' using errcode = '55000';
  end if;

  select p.company_id into v_company from public.projects as p where p.id = v_membership.project_id;
  v_role := case when p_enabled then p_role else v_membership.role end;
  v_status := case when p_enabled then 'approved'::public.membership_status else 'revoked'::public.membership_status end;
  if v_status = v_membership.status and v_role = v_membership.role then
    return p_membership_id;
  end if;

  update public.project_memberships
    set role = v_role, status = v_status,
      approved_by = case when p_enabled then v_actor else approved_by end,
      approved_at = case when p_enabled then v_now else approved_at end,
      updated_at = v_now
    where id = p_membership_id;
  update public.employee_applications
    set assigned_role = v_role, status = v_status, reviewed_by = v_actor, reviewed_at = v_now, updated_at = v_now
    where project_id = v_membership.project_id and user_id = v_membership.user_id
      and status in ('approved', 'revoked');

  v_action := case
    when not p_enabled then 'project_access_revoked'
    when v_membership.status = 'revoked' then 'project_access_restored'
    else 'project_role_updated'
  end;
  insert into public.notifications (recipient_user_id, company_id, project_id, scope, type, title, body)
    values (v_membership.user_id, v_company, v_membership.project_id, 'personal', v_action,
      'Project access updated', 'Open your account to view your project access.');
  perform private.workflow_audit(v_actor, v_company, v_membership.project_id, v_action, 'project_membership', p_membership_id,
    pg_catalog.jsonb_build_object('previous_role', v_membership.role, 'role', v_role,
      'previous_status', v_membership.status, 'status', v_status));
  return p_membership_id;
end;
$$;

create function private.workflow_billing_company(p_project_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_company uuid := private.workflow_project_company(p_project_id);
  v_manual_billing_enabled boolean;
begin
  if v_company is null or not (
    private.is_platform_owner()
    or private.has_company_role(v_company, array['company_admin'::public.siteflow_role])
  ) then
    raise exception 'Authorised project billing access is required.' using errcode = '42501';
  end if;
  select s.manual_billing_enabled into v_manual_billing_enabled
    from private.siteflow_settings as s where s.id for share;
  if v_manual_billing_enabled is not true then
    raise exception 'Manual demo billing is disabled for this database.' using errcode = '55000';
  end if;
  perform 1 from public.projects as p
    where p.id = p_project_id and p.company_id = v_company and p.status = 'active' for update;
  if not found then
    raise exception 'This project is unavailable.' using errcode = '42501';
  end if;
  return v_company;
end;
$$;

create function private.workflow_billing_notice(
  p_company_id uuid, p_project_id uuid, p_type text, p_title text, p_body text
)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (company_id, project_id, scope, type, title, body)
  values
    (p_company_id, p_project_id, 'company', p_type, p_title, p_body),
    (p_company_id, p_project_id, 'platform', p_type, p_title, p_body);
$$;

create function private.activate_demo_subscription(p_project_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_billing_company(p_project_id);
  v_subscription public.subscriptions%rowtype;
  v_id uuid;
  v_now timestamptz := pg_catalog.now();
begin
  select s.* into v_subscription from public.subscriptions as s
    where s.project_id = p_project_id and s.company_id = v_company for update;
  if found then
    if v_subscription.provider <> 'demo' then
      raise exception 'This action applies to demo subscriptions only.' using errcode = '55000';
    end if;
    if v_subscription.status = 'active' and v_subscription.current_period_end > v_now then
      return v_subscription.id;
    end if;
    if v_subscription.status <> 'incomplete' then
      raise exception 'Use the appropriate renewal or cancellation action for this subscription.' using errcode = '55000';
    end if;
    update public.subscriptions
      set status = 'active', current_period_start = v_now, current_period_end = v_now + interval '1 month',
        cancel_at_period_end = false, cancellation_reason = null, updated_at = v_now
      where id = v_subscription.id returning id into v_id;
  else
    insert into public.subscriptions (
      company_id, project_id, status, provider, current_period_start, current_period_end,
      cancel_at_period_end, amount_minor, currency
    ) values (
      v_company, p_project_id, 'active', 'demo', v_now, v_now + interval '1 month', false, 5000, 'gbp'
    ) returning id into v_id;
  end if;

  perform private.workflow_billing_notice(v_company, p_project_id, 'demo_subscription_activated',
    'Demo subscription activated', 'Project access was activated. No payment was collected.');
  perform private.workflow_audit(v_actor, v_company, p_project_id,
    'demo_subscription_activated', 'subscription', v_id, pg_catalog.jsonb_build_object('provider', 'demo'));
  return v_id;
end;
$$;

create function private.renew_demo_subscription(p_project_id uuid, p_expected_period_end timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_billing_company(p_project_id);
  v_subscription public.subscriptions%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  select s.* into v_subscription from public.subscriptions as s
    where s.project_id = p_project_id and s.company_id = v_company for update;
  if not found or v_subscription.provider <> 'demo' then
    raise exception 'No demo subscription is available for renewal.' using errcode = '55000';
  end if;
  if v_subscription.cancel_at_period_end or v_subscription.status not in ('active', 'trialing', 'past_due', 'expired') then
    raise exception 'This demo subscription cannot be renewed.' using errcode = '55000';
  end if;
  if p_expected_period_end is null or p_expected_period_end is distinct from v_subscription.current_period_end then
    raise exception 'The subscription period changed. Refresh before renewing.' using errcode = '55000';
  end if;

  -- An early renewal extends the existing entitlement without moving its
  -- start into the future. An expired entitlement starts again immediately.
  v_start := case when v_subscription.current_period_end > pg_catalog.now()
    then v_subscription.current_period_start else pg_catalog.now() end;
  v_end := greatest(v_subscription.current_period_end, pg_catalog.now()) + interval '1 month';
  update public.subscriptions
    set status = 'active', current_period_start = v_start, current_period_end = v_end,
      cancel_at_period_end = false, cancellation_reason = null, updated_at = pg_catalog.now()
    where id = v_subscription.id;

  perform private.workflow_billing_notice(v_company, p_project_id, 'demo_subscription_renewed',
    'Demo subscription renewed', 'The project access period was extended. No payment was collected.');
  perform private.workflow_audit(v_actor, v_company, p_project_id,
    'demo_subscription_renewed', 'subscription', v_subscription.id,
    pg_catalog.jsonb_build_object('previous_period_end', p_expected_period_end, 'period_end', v_end));
  return v_subscription.id;
end;
$$;

create function private.end_demo_subscription(p_project_id uuid, p_cancel_at_period_end boolean, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_billing_company(p_project_id);
  v_subscription public.subscriptions%rowtype;
  v_note text := nullif(pg_catalog.btrim(p_note), '');
  v_scheduled boolean;
  v_action text;
  v_now timestamptz := pg_catalog.now();
begin
  if p_cancel_at_period_end is null or pg_catalog.length(v_note) > 500 then
    raise exception 'Choose a cancellation option and enter an optional short reason.' using errcode = '22023';
  end if;

  select s.* into v_subscription from public.subscriptions as s
    where s.project_id = p_project_id and s.company_id = v_company for update;
  if not found or v_subscription.provider <> 'demo' then
    raise exception 'No demo subscription is available for cancellation.' using errcode = '55000';
  end if;
  if v_subscription.status = 'cancelled' then
    return v_subscription.id;
  end if;

  if v_subscription.status not in ('active', 'trialing', 'past_due', 'cancelling') then
    raise exception 'This demo subscription cannot be cancelled.' using errcode = '55000';
  end if;
  v_scheduled := p_cancel_at_period_end and coalesce(v_subscription.current_period_end > v_now, false);
  if v_scheduled and v_subscription.status = 'cancelling' and v_subscription.cancel_at_period_end then
    return v_subscription.id;
  end if;

  if v_scheduled then
    update public.subscriptions
      set status = 'cancelling', cancel_at_period_end = true, cancellation_reason = v_note, updated_at = v_now
      where id = v_subscription.id;
    v_action := 'demo_subscription_cancellation_scheduled';
    perform private.workflow_billing_notice(v_company, p_project_id, v_action,
      'Demo cancellation scheduled', 'Project access will end at the current period end.');
  else
    update public.subscriptions
      set status = 'cancelled', cancel_at_period_end = false,
        current_period_end = least(current_period_end, greatest(current_period_start + interval '1 millisecond', v_now)),
        cancellation_reason = coalesce(v_note, cancellation_reason), updated_at = v_now
      where id = v_subscription.id;
    v_action := 'demo_subscription_ended';
    perform private.workflow_billing_notice(v_company, p_project_id, v_action,
      'Demo subscription ended', 'Demo project access has ended. No refund or payment was processed.');
  end if;

  perform private.workflow_audit(v_actor, v_company, p_project_id, v_action, 'subscription', v_subscription.id,
    pg_catalog.jsonb_build_object('scheduled', v_scheduled));
  return v_subscription.id;
end;
$$;

create function private.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notification public.notifications%rowtype;
begin
  perform private.workflow_actor();
  select n.* into v_notification from public.notifications as n where n.id = p_notification_id for update;
  if not found or private.can_read_notification(
    v_notification.scope, v_notification.recipient_user_id, v_notification.company_id, v_notification.project_id
  ) is not true then
    raise exception 'This notification is unavailable.' using errcode = '42501';
  end if;
  if v_notification.read_at is null then
    update public.notifications set read_at = pg_catalog.now() where id = p_notification_id;
  end if;
end;
$$;

-- Controlled database administration only. No browser or service-role execution
-- grant. Use the existing verified Auth user identifier after checking ownership
-- of that account and the approved platform role outside the application UI.
create function private.provision_platform_owner(p_user_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user <> 'postgres' then
    raise exception 'A database administrator is required.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.users as u where u.id = p_user_id and u.email is not null and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous, false)
      and (u.banned_until is null or u.banned_until <= pg_catalog.now())
  ) then
    raise exception 'Select an existing verified Auth user.' using errcode = '22023';
  end if;

  lock table private.platform_role_assignments in share row exclusive mode;
  if exists (select 1 from private.platform_role_assignments where user_id <> p_user_id) then
    raise exception 'A platform owner has already been provisioned.' using errcode = '55000';
  end if;

  insert into private.platform_role_assignments (user_id, role)
    values (p_user_id, 'platform_owner') on conflict do nothing;
  if found then
    perform private.workflow_audit(null, null, null, 'platform_owner_provisioned', 'platform_role_assignment', p_user_id,
      pg_catalog.jsonb_build_object('source', 'database_administration', 'database_actor', session_user::text));
  end if;
end;
$$;

revoke all on function private.workflow_actor() from public, anon, authenticated, service_role;
revoke all on function private.workflow_audit(uuid, uuid, uuid, text, text, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function private.workflow_project_company(uuid) from public, anon, authenticated, service_role;
revoke all on function private.workflow_can_manage_project(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.workflow_invite_hash(text) from public, anon, authenticated, service_role;
revoke all on function private.workflow_billing_company(uuid) from public, anon, authenticated, service_role;
revoke all on function private.workflow_billing_notice(uuid, uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.provision_platform_owner(uuid) from public, anon, authenticated, service_role;

-- Public API functions run as the caller. Their narrowly scoped implementations
-- are in a schema outside the Data API's exposed schemas.
grant usage on schema private to anon;

create function public.submit_company_registration(p_name text, p_registration_number text, p_contact_name text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.submit_company_registration(p_name, p_registration_number, p_contact_name);
$$;

revoke all on function public.submit_company_registration(text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.submit_company_registration(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_company_registration(text, text, text) to authenticated;
grant execute on function private.submit_company_registration(text, text, text) to authenticated;

create function public.decide_company_registration(p_application_id uuid, p_decision text, p_note text default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.decide_company_registration(p_application_id, p_decision, p_note);
$$;

revoke all on function public.decide_company_registration(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function private.decide_company_registration(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_company_registration(uuid, text, text) to authenticated;
grant execute on function private.decide_company_registration(uuid, text, text) to authenticated;

create function public.create_project(p_company_id uuid, p_name text, p_location text)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_project(p_company_id, p_name, p_location);
$$;

revoke all on function public.create_project(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function private.create_project(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_project(uuid, text, text) to authenticated;
grant execute on function private.create_project(uuid, text, text) to authenticated;

create function public.create_project_invitation(
  p_project_id uuid,
  p_invited_email text default null,
  p_requested_role public.siteflow_role default null,
  p_expires_at timestamptz default null
)
returns table(invitation_id uuid, invite_token text, expires_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select * from private.create_project_invitation(p_project_id, p_invited_email, p_requested_role, p_expires_at);
$$;

revoke all on function public.create_project_invitation(uuid, text, public.siteflow_role, timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.create_project_invitation(uuid, text, public.siteflow_role, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.create_project_invitation(uuid, text, public.siteflow_role, timestamptz) to authenticated;
grant execute on function private.create_project_invitation(uuid, text, public.siteflow_role, timestamptz) to authenticated;

create function public.resolve_project_invitation(p_token text)
returns table(
  project_id uuid,
  project_name text,
  company_name text,
  requested_role public.siteflow_role,
  expires_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.resolve_project_invitation(p_token);
$$;

revoke all on function public.resolve_project_invitation(text) from public, anon, authenticated, service_role;
revoke all on function private.resolve_project_invitation(text) from public, anon, authenticated, service_role;
grant execute on function public.resolve_project_invitation(text) to anon, authenticated;
grant execute on function private.resolve_project_invitation(text) to anon, authenticated;

create function public.revoke_project_invitation(p_invitation_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.revoke_project_invitation(p_invitation_id);
$$;

revoke all on function public.revoke_project_invitation(uuid) from public, anon, authenticated, service_role;
revoke all on function private.revoke_project_invitation(uuid) from public, anon, authenticated, service_role;
grant execute on function public.revoke_project_invitation(uuid) to authenticated;
grant execute on function private.revoke_project_invitation(uuid) to authenticated;

create function public.submit_employee_application(p_token text, p_requested_role public.siteflow_role)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.submit_employee_application(p_token, p_requested_role);
$$;

revoke all on function public.submit_employee_application(text, public.siteflow_role) from public, anon, authenticated, service_role;
revoke all on function private.submit_employee_application(text, public.siteflow_role) from public, anon, authenticated, service_role;
grant execute on function public.submit_employee_application(text, public.siteflow_role) to authenticated;
grant execute on function private.submit_employee_application(text, public.siteflow_role) to authenticated;

create function public.resubmit_employee_application(p_application_id uuid, p_requested_role public.siteflow_role)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.resubmit_employee_application(p_application_id, p_requested_role);
$$;

revoke all on function public.resubmit_employee_application(uuid, public.siteflow_role) from public, anon, authenticated, service_role;
revoke all on function private.resubmit_employee_application(uuid, public.siteflow_role) from public, anon, authenticated, service_role;
grant execute on function public.resubmit_employee_application(uuid, public.siteflow_role) to authenticated;
grant execute on function private.resubmit_employee_application(uuid, public.siteflow_role) to authenticated;

create function public.decide_employee_application(
  p_application_id uuid,
  p_decision text,
  p_assigned_role public.siteflow_role default null,
  p_note text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.decide_employee_application(p_application_id, p_decision, p_assigned_role, p_note);
$$;

revoke all on function public.decide_employee_application(uuid, text, public.siteflow_role, text) from public, anon, authenticated, service_role;
revoke all on function private.decide_employee_application(uuid, text, public.siteflow_role, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_employee_application(uuid, text, public.siteflow_role, text) to authenticated;
grant execute on function private.decide_employee_application(uuid, text, public.siteflow_role, text) to authenticated;

create function public.update_project_access(p_membership_id uuid, p_role public.siteflow_role, p_enabled boolean)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.update_project_access(p_membership_id, p_role, p_enabled);
$$;

revoke all on function public.update_project_access(uuid, public.siteflow_role, boolean) from public, anon, authenticated, service_role;
revoke all on function private.update_project_access(uuid, public.siteflow_role, boolean) from public, anon, authenticated, service_role;
grant execute on function public.update_project_access(uuid, public.siteflow_role, boolean) to authenticated;
grant execute on function private.update_project_access(uuid, public.siteflow_role, boolean) to authenticated;

create function public.activate_demo_subscription(p_project_id uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.activate_demo_subscription(p_project_id);
$$;

revoke all on function public.activate_demo_subscription(uuid) from public, anon, authenticated, service_role;
revoke all on function private.activate_demo_subscription(uuid) from public, anon, authenticated, service_role;
grant execute on function public.activate_demo_subscription(uuid) to authenticated;
grant execute on function private.activate_demo_subscription(uuid) to authenticated;

create function public.renew_demo_subscription(p_project_id uuid, p_expected_period_end timestamptz)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.renew_demo_subscription(p_project_id, p_expected_period_end);
$$;

revoke all on function public.renew_demo_subscription(uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.renew_demo_subscription(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.renew_demo_subscription(uuid, timestamptz) to authenticated;
grant execute on function private.renew_demo_subscription(uuid, timestamptz) to authenticated;

create function public.end_demo_subscription(
  p_project_id uuid,
  p_cancel_at_period_end boolean default true,
  p_note text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.end_demo_subscription(p_project_id, p_cancel_at_period_end, p_note);
$$;

revoke all on function public.end_demo_subscription(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function private.end_demo_subscription(uuid, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.end_demo_subscription(uuid, boolean, text) to authenticated;
grant execute on function private.end_demo_subscription(uuid, boolean, text) to authenticated;

create function public.mark_notification_read(p_notification_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.mark_notification_read(p_notification_id);
$$;

revoke all on function public.mark_notification_read(uuid) from public, anon, authenticated, service_role;
revoke all on function private.mark_notification_read(uuid) from public, anon, authenticated, service_role;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function private.mark_notification_read(uuid) to authenticated;

comment on function public.resolve_project_invitation(text) is
  'Resolve minimal project context from an unexpired invitation. Call via POST with a token body.';
comment on function private.provision_platform_owner(uuid) is
  'Controlled database administration. Provision the first platform owner from a verified Auth user UUID.';
