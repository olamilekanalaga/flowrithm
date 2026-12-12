\set ON_ERROR_STOP on
begin;

create temporary table batch_confirmation_qa (invitation_id uuid, invite_token text, expires_at timestamptz);
grant select, insert on batch_confirmation_qa to authenticated;

insert into auth.users(id, email, email_confirmed_at) values
 ('ba201000-0000-4000-8000-000000000001','batch-admin@example.test',now()),
 ('ba201000-0000-4000-8000-000000000002','batch-marshal@example.test',now()),
 ('ba201000-0000-4000-8000-000000000003','batch-stranger@example.test',now());

insert into public.companies(id,name,registration_number,contact_name,contact_email,status) values
 ('ba202000-0000-4000-8000-000000000001','Fictional Batch Works','BATCH001','Example Admin','batch-admin@example.test','approved'),
 ('ba202000-0000-4000-8000-000000000002','Fictional Other Works','BATCH002','Other Admin','batch-stranger@example.test','approved');
insert into public.company_memberships(company_id,user_id,role,status) values
 ('ba202000-0000-4000-8000-000000000001','ba201000-0000-4000-8000-000000000001','company_admin','approved'),
 ('ba202000-0000-4000-8000-000000000002','ba201000-0000-4000-8000-000000000003','company_admin','approved');

insert into public.projects(id,company_id,name,location) values
 ('ba203000-0000-4000-8000-000000000001','ba202000-0000-4000-8000-000000000001','Eligible Project','Kent'),
 ('ba203000-0000-4000-8000-000000000002','ba202000-0000-4000-8000-000000000001','Inactive Subscription','Kent'),
 ('ba203000-0000-4000-8000-000000000003','ba202000-0000-4000-8000-000000000002','Another Tenant','London');
insert into public.subscriptions(company_id,project_id,status,current_period_start,current_period_end)
select company_id,id,'active',now()-interval '1 day',now()+interval '28 days'
from public.projects where id in ('ba203000-0000-4000-8000-000000000001','ba203000-0000-4000-8000-000000000003');
insert into public.project_memberships(project_id,user_id,role,status) values
 ('ba203000-0000-4000-8000-000000000001','ba201000-0000-4000-8000-000000000002','traffic_marshal','approved');

set local role authenticated;
set local request.jwt.claim.sub = 'ba201000-0000-4000-8000-000000000001';

insert into batch_confirmation_qa
select * from public.create_project_invitation_batch(
  'ba204000-0000-4000-8000-000000000001','ba203000-0000-4000-8000-000000000001',
  'supervisor',3,null,now()+interval '7 days'
);

do $$ begin
  if (select count(*) from batch_confirmation_qa) <> 3
    or (select count(distinct invite_token) from batch_confirmation_qa) <> 3
    or exists (select 1 from batch_confirmation_qa where invite_token !~ '^[0-9a-f]{64}$') then
    raise exception 'The batch did not issue three independent secure project tokens.';
  end if;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000001','ba203000-0000-4000-8000-000000000001','supervisor',3);
    raise exception 'A replay should not issue or return credentials.';
  exception when unique_violation then null;
  end;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000001','company_admin',1);
    raise exception 'A project batch must not grant company-wide access.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000001','procurement',2,'batch-marshal@example.test');
    raise exception 'A bound address must not be repeated across a single batch.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000001','procurement',1,'invalid-address');
    raise exception 'A malformed address should fail inside the existing credential service.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000002','procurement',1);
    raise exception 'A project without an active subscription should not issue through this handoff.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000003','procurement',1);
    raise exception 'A company administrator should not issue another tenant’s invitations.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A failed request rolls back its reserved idempotency key.
insert into batch_confirmation_qa
select * from public.create_project_invitation_batch(
  'ba204000-0000-4000-8000-000000000002','ba203000-0000-4000-8000-000000000001',
  'procurement',1,'batch-marshal@example.test',now()+interval '2 days');

set local request.jwt.claim.sub = 'ba201000-0000-4000-8000-000000000002';
do $$ begin
  begin
    perform * from public.create_project_invitation_batch(
      'ba204000-0000-4000-8000-000000000003','ba203000-0000-4000-8000-000000000001','supervisor',1);
    raise exception 'A traffic marshal cannot create a credential.';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$ begin
  if (select count(*) from private.project_invitation_batches where actor_id='ba201000-0000-4000-8000-000000000001') <> 2
    or (select count(*) from public.project_invitations where project_id='ba203000-0000-4000-8000-000000000001') <> 4
    or (select count(*) from public.audit_logs where action='project_invitation_batch_created'
      and actor_user_id='ba201000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'The replay or a rejected request mutated issuance or audit state.';
  end if;
  if exists (
    select 1 from batch_confirmation_qa q
    join public.project_invitations i on q.invitation_id=i.id
    where q.invite_token=i.token_hash or i.token_hash<>private.workflow_invite_hash(q.invite_token)
  ) then
    raise exception 'The invitation credential was not stored as a hash.';
  end if;
end $$;

rollback;
