\set ON_ERROR_STOP on
begin;

create temporary table registration_test (application_id uuid, company_id uuid, project_id uuid);
grant all on registration_test to authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  ('b1100000-0000-4000-8000-000000000001', 'business-applicant@example.test', now()),
  ('b1100000-0000-4000-8000-000000000002', 'business-reviewer@example.test', now()),
  ('b1100000-0000-4000-8000-000000000003', 'business-worker@example.test', now()),
  ('b1100000-0000-4000-8000-000000000004', 'business-unverified@example.test', null),
  ('b1100000-0000-4000-8000-000000000005', 'business-legacy@example.test', now()),
  ('b1100000-0000-4000-8000-000000000006', 'business-rejected@example.test', now()),
  ('b1100000-0000-4000-8000-000000000007', 'business-reviewed@example.test', now());

insert into private.platform_role_assignments (user_id, role)
values ('b1100000-0000-4000-8000-000000000002', 'platform_owner');

insert into public.companies (id, name, registration_number, contact_name, contact_email, status, created_by) values
  ('b1200000-0000-4000-8000-000000000005', 'Legacy Test Company', 'BR900005', 'Legacy Applicant',
    'business-legacy@example.test', 'pending', 'b1100000-0000-4000-8000-000000000005'),
  ('b1200000-0000-4000-8000-000000000006', 'Rejected Test Company', 'BR900006', 'Rejected Applicant',
    'business-rejected@example.test', 'pending', 'b1100000-0000-4000-8000-000000000006'),
  ('b1200000-0000-4000-8000-000000000007', 'Reviewed Test Company', 'BR900007', 'Reviewed Applicant',
    'business-reviewed@example.test', 'pending', 'b1100000-0000-4000-8000-000000000007');
insert into public.company_applications (id, company_id, applicant_user_id, reviewed_by, reviewed_at, decision_note) values
  ('b1300000-0000-4000-8000-000000000005', 'b1200000-0000-4000-8000-000000000005',
    'b1100000-0000-4000-8000-000000000005', null, null, null),
  ('b1300000-0000-4000-8000-000000000006', 'b1200000-0000-4000-8000-000000000006',
    'b1100000-0000-4000-8000-000000000006', null, null, null),
  ('b1300000-0000-4000-8000-000000000007', 'b1200000-0000-4000-8000-000000000007',
    'b1100000-0000-4000-8000-000000000007', 'b1100000-0000-4000-8000-000000000002', now(), 'Legacy review recorded');

set local role anon;
do $$ begin
  begin
    perform public.submit_company_registration('Anonymous Test Company', 'BR900008', 'Anonymous Applicant',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'An anonymous request provisioned a company';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000004';
do $$ begin
  begin
    perform public.submit_company_registration('Unverified Test Company', 'BR900004', 'Unverified Applicant',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'An unverified account provisioned a company';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000001';
insert into registration_test (application_id) select public.submit_company_registration(
  'Fictional Registered Builder Ltd', 'BR900001', 'Fictional Representative',
  '01632 960100', '1 Fictional Business Way', 'me4 4zz'
);
update registration_test set company_id = (select company_id from public.company_applications
  where id = registration_test.application_id);

do $$ declare
  v_company uuid := (select company_id from registration_test);
  v_application uuid := (select application_id from registration_test);
begin
  assert (select status = 'approved' and reviewed_by is null and reviewed_at is null
    from public.company_applications where id = v_application), 'Registration required an owner decision';
  assert (select status = 'approved' and approved_at is not null and approved_by is null
    from public.companies where id = v_company), 'Company did not become active after verified registration';
  assert (select count(*) = 1 from public.company_memberships
    where user_id = auth.uid() and company_id = v_company and role = 'company_admin' and status = 'approved'),
    'The applicant did not receive Company Admin for their own company';
  assert not exists (select 1 from public.projects where company_id = v_company)
    and not exists (select 1 from public.subscriptions where company_id = v_company),
    'Registration created a project or subscription';
  assert exists (select 1 from public.company_registration_details
    where company_id = v_company and registered_postcode = 'ME4 4ZZ'
      and contact_phone = '01632 960100' and registered_address = '1 Fictional Business Way'),
    'The applicant cannot read their protected company details';
  assert public.submit_company_registration('Fictional Registered Builder Ltd', 'br900001', 'Fictional Representative',
    '01632 960100', '1 Fictional Business Way', 'ME4   4ZZ') = v_application, 'An exact retry did not reuse the first application';
  begin
    perform public.submit_company_registration('Fictional Incomplete Builder Ltd', 'BR900002', 'Fictional Representative');
    raise exception 'The old registration RPC allows required business details to be skipped';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.submit_company_registration('Incomplete Test Company', 'BR900002', 'Fictional Representative',
      '7', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'Invalid contact details provisioned a company';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_company_registration('Fictional Registered Builder Ltd', 'BR900001', 'Fictional Representative',
      '01632 960100', '2 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'A repeat submission rewrote previously registered details';
  exception when object_not_in_prerequisite_state then null;
  end;
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000002';
do $$ begin
  assert exists (select 1 from public.company_registration_details where company_id = (select company_id from registration_test)),
    'Platform owner cannot review registered company details';
  assert (select count(*) = 1 from public.notifications where company_id = (select company_id from registration_test)
    and type = 'company_registered') and not exists (select 1 from public.notifications
    where company_id = (select company_id from registration_test) and type = 'company_registration_submitted'),
    'Verified registration queued a review notice or duplicated the new-company notification';
  begin
    perform public.decide_company_registration((select application_id from registration_test), 'approve');
    raise exception 'An owner decision modified a completed registration';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    perform public.submit_company_registration('Owner Test Company', 'BR900009', 'Owner Applicant',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'A platform owner provisioned a customer workspace on their owner account';
  exception when insufficient_privilege then null;
  end;
end $$;
select public.decide_company_registration('b1300000-0000-4000-8000-000000000006', 'reject', 'Reflect legacy decision');

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000006';
do $$ begin
  begin
    perform public.submit_company_registration('Rejected Test Company', 'BR900006', 'Rejected Applicant',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'A rejected registration was reopened';
  exception when object_not_in_prerequisite_state then null;
  end;
  assert (select status = 'rejected' and decision_note = 'Reflect legacy decision' and reviewed_at is not null
    from public.company_applications where id = 'b1300000-0000-4000-8000-000000000006'), 'The rejected decision was overwritten';
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000007';
do $$ begin
  begin
    perform public.submit_company_registration('Reviewed Test Company', 'BR900007', 'Reviewed Applicant',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'A reviewed registration was reopened';
  exception when object_not_in_prerequisite_state then null;
  end;
  assert (select status = 'pending' and decision_note = 'Legacy review recorded'
    from public.company_applications where id = 'b1300000-0000-4000-8000-000000000007'), 'The reviewed decision was overwritten';
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000005';
do $$ begin
  assert (select status = 'pending' from public.company_applications
    where id = 'b1300000-0000-4000-8000-000000000005'), 'A legacy application was provisioned before the applicant acted';
  assert public.submit_company_registration('Legacy Test Company', 'BR900005', 'Legacy Applicant',
    '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ') = 'b1300000-0000-4000-8000-000000000005',
    'A verified retry did not resume the original untouched application';
  assert exists (select 1 from public.company_memberships where company_id = 'b1200000-0000-4000-8000-000000000005'
    and user_id = auth.uid() and role = 'company_admin' and status = 'approved'), 'Verified retry granted no Company Admin access';
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000001';
update registration_test set project_id = public.create_project(company_id, 'Fictional Access Project', 'Chatham');

reset role;
insert into public.project_memberships (project_id, user_id, role, status)
select project_id, 'b1100000-0000-4000-8000-000000000003', 'traffic_marshal', 'approved' from registration_test;

do $$ begin
  assert (select count(*) = 1 from public.audit_logs where entity_id = (select application_id from registration_test)
    and action = 'company_registration_self_provisioned' and details = '{"resumed_pending_application": false}'::jsonb),
    'The registration did not write a single audit entry';
  assert exists (select 1 from public.audit_logs where entity_id = 'b1300000-0000-4000-8000-000000000005'
    and action = 'company_registration_self_provisioned' and details = '{"resumed_pending_application": true}'::jsonb),
    'The explicitly resumed legacy application was not identified in the audit trail';
  assert not exists (select 1 from public.company_memberships
    where company_id in ('b1200000-0000-4000-8000-000000000006', 'b1200000-0000-4000-8000-000000000007')),
    'An old reviewed decision granted company access';
end $$;

set local role authenticated;
set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000003';
do $$ begin
  assert public.can_read_project((select project_id from registration_test)) and not exists (
    select 1 from public.company_registration_details where company_id = (select company_id from registration_test)),
    'An operational worker could read protected company registration details';
  begin
    perform public.submit_company_registration('Fictional Registered Builder Ltd', 'br900001', 'Fictional Representative',
      '01632 960100', '1 Fictional Business Way', 'ME4 4ZZ');
    raise exception 'A second user claimed the company registration number';
  exception when unique_violation then null;
  end;
  assert not exists (select 1 from public.company_memberships where user_id = auth.uid()),
    'Registering against an existing company granted cross-company access';
end $$;

rollback;
