\set ON_ERROR_STOP on
begin;

create temporary table registration_test (application_id uuid, company_id uuid, project_id uuid);
grant all on registration_test to authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  ('b1100000-0000-4000-8000-000000000001', 'business-applicant@example.test', now()),
  ('b1100000-0000-4000-8000-000000000002', 'business-reviewer@example.test', now()),
  ('b1100000-0000-4000-8000-000000000003', 'business-worker@example.test', now());

insert into private.platform_role_assignments (user_id, role)
values ('b1100000-0000-4000-8000-000000000002', 'platform_owner');

set local role authenticated;
set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000001';
insert into registration_test (application_id) select public.submit_company_registration(
  'Fictional Registered Builder Ltd', 'BR900001', 'Fictional Representative',
  '01632 960100', '1 Fictional Business Way', 'me4 4zz'
);
update registration_test set company_id = (select company_id from public.company_applications
  where id = registration_test.application_id);

do $$ begin
  if not exists (
    select 1 from public.company_registration_details
    where company_id = (select company_id from registration_test) and registered_postcode = 'ME4 4ZZ'
      and contact_phone = '01632 960100' and registered_address = '1 Fictional Business Way'
  ) then
    raise exception 'The verified applicant cannot review their protected company registration details';
  end if;
  begin
    perform public.submit_company_registration('Fictional Incomplete Builder Ltd', 'BR900002', 'Fictional Representative');
    raise exception 'The old registration RPC allows required business details to be skipped';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000002';
do $$ begin
  if not exists (select 1 from public.company_registration_details where company_id = (select company_id from registration_test)) then
    raise exception 'Platform owner cannot review the company registration details';
  end if;
end $$;
select public.decide_company_registration((select application_id from registration_test), 'approve');

set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000001';
update registration_test set project_id = public.create_project(company_id, 'Fictional Access Project', 'Chatham');

reset role;
insert into public.project_memberships (project_id, user_id, role, status)
select project_id, 'b1100000-0000-4000-8000-000000000003', 'traffic_marshal', 'approved' from registration_test;

set local role authenticated;
set local request.jwt.claim.sub = 'b1100000-0000-4000-8000-000000000003';
do $$ begin
  if not public.can_read_project((select project_id from registration_test)) or exists (
    select 1 from public.company_registration_details where company_id = (select company_id from registration_test)
  ) then
    raise exception 'An operational project member can read the company registration details';
  end if;
end $$;

rollback;
