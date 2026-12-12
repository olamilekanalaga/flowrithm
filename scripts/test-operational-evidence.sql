-- Requires local Storage schema. Fixtures and inserts roll back in the test transaction.
begin;

insert into auth.users (id, email, email_confirmed_at, is_anonymous, aud, role)
values
  ('ee100000-0000-4000-8000-000000000001', 'evidence-marshal@example.test', now(), false, 'authenticated', 'authenticated'),
  ('ee100000-0000-4000-8000-000000000002', 'evidence-supervisor@example.test', now(), false, 'authenticated', 'authenticated'),
  ('ee100000-0000-4000-8000-000000000003', 'evidence-admin@example.test', now(), false, 'authenticated', 'authenticated'),
  ('ee100000-0000-4000-8000-000000000004', 'evidence-unassigned@example.test', now(), false, 'authenticated', 'authenticated');

insert into public.companies (id, name, registration_number, contact_name, contact_email, status)
values ('ee200000-0000-4000-8000-000000000001', 'Evidence QA Example', 'EE000001', 'Test Admin', 'evidence-admin@example.test', 'approved');
insert into public.projects (id, company_id, name, location)
values
  ('ee300000-0000-4000-8000-000000000001', 'ee200000-0000-4000-8000-000000000001', 'Evidence QA', 'Chatham'),
  ('ee300000-0000-4000-8000-000000000002', 'ee200000-0000-4000-8000-000000000001', 'Unassigned QA', 'Rochester');
insert into public.company_memberships (company_id, user_id, role, status)
values ('ee200000-0000-4000-8000-000000000001', 'ee100000-0000-4000-8000-000000000003', 'company_admin', 'approved');
insert into public.project_memberships (id, project_id, user_id, role, status)
values
  ('ee400000-0000-4000-8000-000000000001', 'ee300000-0000-4000-8000-000000000001',
    'ee100000-0000-4000-8000-000000000001', 'traffic_marshal', 'approved'),
  ('ee400000-0000-4000-8000-000000000002', 'ee300000-0000-4000-8000-000000000001',
    'ee100000-0000-4000-8000-000000000002', 'supervisor', 'approved');
insert into public.subscriptions (company_id, project_id, status, current_period_start, current_period_end)
select company_id, id, 'active', now() - interval '1 day', now() + interval '29 days'
from public.projects where id in ('ee300000-0000-4000-8000-000000000001', 'ee300000-0000-4000-8000-000000000002');
insert into public.op_visits (id, project_id, vehicle_plate, purpose, gate)
values ('ee500000-0000-4000-8000-000000000001', 'ee300000-0000-4000-8000-000000000001',
  'AB12 CDE', 'material-delivery', 'Gate 1');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ee100000-0000-4000-8000-000000000001', true);
insert into storage.objects (bucket_id, name, owner_id)
values ('flowgrithm-operational-evidence',
  'ee300000-0000-4000-8000-000000000001/visit/ee500000-0000-4000-8000-000000000001/ee600000-0000-4000-8000-000000000001.jpg',
  'ee100000-0000-4000-8000-000000000001');

do $$
begin
  if not exists (select 1 from public.project_record_evidence(
    'ee300000-0000-4000-8000-000000000001', 'visit', 'ee500000-0000-4000-8000-000000000001')) then
    raise exception 'An assigned marshal should see the attached photo';
  end if;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('flowgrithm-operational-evidence',
      'ee300000-0000-4000-8000-000000000002/visit/ee500000-0000-4000-8000-000000000001/ee600000-0000-4000-8000-000000000002.jpg',
      'ee100000-0000-4000-8000-000000000001');
    raise exception 'An assignment cannot attach evidence to another project';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('flowgrithm-operational-evidence',
      'ee300000-0000-4000-8000-000000000001/visit/ee500000-0000-4000-8000-000000000001/ee600000-0000-4000-8000-000000000002.jpg',
      'ee100000-0000-4000-8000-000000000002');
    raise exception 'A marshal cannot create evidence under another individual';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', 'ee100000-0000-4000-8000-000000000004', true);
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'flowgrithm-operational-evidence') or
    exists (select 1 from public.project_record_evidence(
      'ee300000-0000-4000-8000-000000000001', 'visit', 'ee500000-0000-4000-8000-000000000001')) then
    raise exception 'An unassigned user must not see evidence';
  end if;
end
$$;

select set_config('request.jwt.claim.sub', 'ee100000-0000-4000-8000-000000000003', true);
select public.set_site_management_permissions(
  'ee300000-0000-4000-8000-000000000001', 'ee400000-0000-4000-8000-000000000002', true, false);
select set_config('request.jwt.claim.sub', 'ee100000-0000-4000-8000-000000000002', true);
do $$
begin
  if not exists (select 1 from public.my_site_management_permissions() where publish_instructions and not approve_receipts) then
    raise exception 'Configured capabilities must take effect in the same session';
  end if;
end
$$;

reset role;
update public.subscriptions set status = 'expired' where project_id = 'ee300000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'ee100000-0000-4000-8000-000000000001', true);
do $$
begin
  if not exists (select 1 from public.project_record_evidence(
    'ee300000-0000-4000-8000-000000000001', 'visit', 'ee500000-0000-4000-8000-000000000001')) then
    raise exception 'An expired subscription must preserve historical photo access';
  end if;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('flowgrithm-operational-evidence',
      'ee300000-0000-4000-8000-000000000001/visit/ee500000-0000-4000-8000-000000000001/ee600000-0000-4000-8000-000000000002.jpg',
      'ee100000-0000-4000-8000-000000000001');
    raise exception 'An expired subscription cannot attach photos';
  exception when insufficient_privilege then null;
  end;
end
$$;

reset role;
update public.project_memberships set status = 'revoked' where id = 'ee400000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'flowgrithm-operational-evidence') then
    raise exception 'A revoked user must immediately lose evidence access';
  end if;
  raise notice 'PASS: project-scoped evidence, identity attribution, revocation, expired access, and configured Site Management permissions';
end
$$;
rollback;
