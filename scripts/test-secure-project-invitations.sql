\set ON_ERROR_STOP on
begin;

create temp table invitation_test (name text primary key, id uuid, code text);
grant all on invitation_test to anon, authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  ('b0100000-0000-4000-8000-000000000001', 'invite-admin@example.test', now()),
  ('b0100000-0000-4000-8000-000000000002', 'invite-employee@example.test', now()),
  ('b0100000-0000-4000-8000-000000000003', 'invite-other@example.test', now()),
  ('b0100000-0000-4000-8000-000000000004', 'invite-unverified@example.test', null),
  ('b0100000-0000-4000-8000-000000000005', 'invite-legacy@example.test', now());

insert into public.companies (id, name, registration_number, contact_name, contact_email, status)
values ('b0200000-0000-4000-8000-000000000001', 'Fictional Invitation Works', 'INV00001',
  'Fictional Manager', 'invite-admin@example.test', 'approved');

insert into public.company_memberships (company_id, user_id, role, status)
values ('b0200000-0000-4000-8000-000000000001', 'b0100000-0000-4000-8000-000000000001', 'company_admin', 'approved');

insert into public.projects (id, company_id, name, location) values
  ('b0300000-0000-4000-8000-000000000001','b0200000-0000-4000-8000-000000000001','Fictional Main Project','Kent'),
  ('b0300000-0000-4000-8000-000000000002','b0200000-0000-4000-8000-000000000001','Fictional Other Project','London');

set local role authenticated;
set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000001';

insert into invitation_test
select 'bound', invitation_id, invite_token from public.create_project_invitation(
  'b0300000-0000-4000-8000-000000000001', 'invite-employee@example.test', 'traffic_marshal'
);
insert into invitation_test
select 'stale', invitation_id, invite_token from public.create_project_invitation(
  'b0300000-0000-4000-8000-000000000001', null, 'supervisor'
);
insert into invitation_test
select 'rate', invitation_id, invite_token from public.create_project_invitation(
  'b0300000-0000-4000-8000-000000000001', null, 'procurement'
);
do $$ begin
  begin
    perform * from public.create_project_invitation('b0300000-0000-4000-8000-000000000001');
    raise exception 'An invitation without a preset project role was created';
  exception when invalid_parameter_value then null;
  end;
  if has_column_privilege(current_user, 'public.project_invitations', 'token_hash', 'SELECT') then
    raise exception 'A project reviewer can read a stored invitation hash';
  end if;
end $$;

set local role anon;
set local request.jwt.claim.sub = '';
do $$
declare
  code text := (select t.code from invitation_test as t where name = 'rate');
begin
  if (select project_name from public.resolve_project_invitation((select t.code from invitation_test as t where name = 'bound')))
    is distinct from 'Fictional Main Project' then
    raise exception 'Anonymous validation failed for a valid invitation';
  end if;
  for attempt in 1..40 loop
    if not exists (select from public.resolve_project_invitation(code)) then
      raise exception 'Expected validation success inside the invitation rate limit';
    end if;
  end loop;
  if exists (select from public.resolve_project_invitation(code)) then
    raise exception 'Repeated validation escaped the invitation rate limit';
  end if;
  begin
    perform * from public.redeem_project_invitation(code);
    raise exception 'An anonymous applicant can redeem project access';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000004';
do $$ begin
  begin
    perform * from public.redeem_project_invitation((select code from invitation_test where name = 'bound'));
    raise exception 'An unverified account can redeem project access';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000003';
do $$ begin
  if exists (select from public.resolve_project_invitation((select code from invitation_test where name = 'bound'))) then
    raise exception 'A signed-in account with the wrong email can resolve a bound invitation';
  end if;
  if (select outcome from public.redeem_project_invitation((select code from invitation_test where name = 'bound')))
    is distinct from 'unavailable' then
    raise exception 'An account with the wrong email can redeem a bound invitation';
  end if;
  begin
    perform public.revoke_project_invitation((select id from invitation_test where name = 'bound'));
    raise exception 'An unassigned employee can revoke an invitation';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000002';
do $$ begin
  if (select outcome from public.redeem_project_invitation((select code from invitation_test where name = 'bound')))
    is distinct from 'joined' then
    raise exception 'Verified invitee could not gain project access';
  end if;
  if not exists (
    select from public.project_memberships
    where project_id = 'b0300000-0000-4000-8000-000000000001' and role = 'traffic_marshal' and status = 'approved'
  ) or public.can_read_project('b0300000-0000-4000-8000-000000000002') then
    raise exception 'Invitation did not grant the exact role and project';
  end if;
  if exists (select from public.employee_applications where status = 'pending') then
    raise exception 'New invitation resulted in a manual approval';
  end if;
end $$;

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000001';
select public.revoke_project_invitation((select id from invitation_test where name = 'bound'));

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000002';
do $$ begin
  if public.can_read_project('b0300000-0000-4000-8000-000000000001') then
    raise exception 'Existing Auth identity retained revoked project access';
  end if;
  if (select outcome from public.redeem_project_invitation((select code from invitation_test where name = 'bound')))
    is distinct from 'unavailable' or
    (select outcome from public.redeem_project_invitation((select code from invitation_test where name = 'stale')))
    is distinct from 'unavailable' then
    raise exception 'Previously issued invitation restored revoked project access';
  end if;
end $$;

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000001';
insert into invitation_test
select 'new', invitation_id, invite_token from public.create_project_invitation(
  'b0300000-0000-4000-8000-000000000001', 'invite-employee@example.test', 'supervisor'
);

set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000002';
do $$ begin
  if (select outcome from public.redeem_project_invitation((select code from invitation_test where name = 'new')))
    is distinct from 'joined' then
    raise exception 'Manager could not deliberately restore access with a fresh invitation';
  end if;
  if not exists (
    select from public.project_memberships
    where project_id = 'b0300000-0000-4000-8000-000000000001' and role = 'supervisor' and status = 'approved'
  ) then
    raise exception 'A fresh invitation did not apply the new fixed role';
  end if;
end $$;

reset role;
-- Represent an already-approved assignment from the former application flow.
insert into invitation_test values ('legacy', 'b0400000-0000-4000-8000-000000000001', repeat('c', 64));
insert into public.project_invitations (id, project_id, token_hash, requested_role, expires_at, used_at, used_by)
select id, 'b0300000-0000-4000-8000-000000000001', private.workflow_invite_hash(code), 'procurement',
  now() + interval '7 days', now(), 'b0100000-0000-4000-8000-000000000005'
from invitation_test where name = 'legacy';
insert into public.employee_applications (project_id, user_id, invitation_id, requested_role, assigned_role, status)
select 'b0300000-0000-4000-8000-000000000001', 'b0100000-0000-4000-8000-000000000005', id, 'procurement', 'procurement', 'approved'
from invitation_test where name = 'legacy';
insert into public.project_memberships (project_id, user_id, role, status)
values ('b0300000-0000-4000-8000-000000000001', 'b0100000-0000-4000-8000-000000000005', 'procurement', 'approved');

set local role authenticated;
set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000001';
select public.revoke_project_invitation((select id from invitation_test where name = 'legacy'));
set local request.jwt.claim.sub = 'b0100000-0000-4000-8000-000000000005';
do $$ begin
  if public.can_read_project('b0300000-0000-4000-8000-000000000001') or not exists (
    select 1 from public.employee_applications where status = 'revoked'
      and invitation_id = (select id from invitation_test where name = 'legacy')
  ) then
    raise exception 'A revoked legacy invitation retained access or lost its historical application state';
  end if;
end $$;

reset role;
do $$ begin
  if exists (
    select from public.audit_logs as a cross join invitation_test as t
    where a.details::text like '%' || t.code || '%'
  ) or exists (
    select from public.project_invitations as i join invitation_test as t on t.id = i.id
    where i.token_hash is distinct from private.workflow_invite_hash(t.code)
  ) then
    raise exception 'Raw invitation data was logged or stored incorrectly';
  end if;
end $$;

rollback;
