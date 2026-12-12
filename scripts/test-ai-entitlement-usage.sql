\set ON_ERROR_STOP on
begin;

create temporary table ai_fixture_keys (name text primary key, id uuid not null);
grant all on ai_fixture_keys to authenticated, service_role;

insert into auth.users (id,email,email_confirmed_at) values
  ('e0100000-0000-4000-8000-000000000001','ai-admin@example.test',now()),
  ('e0100000-0000-4000-8000-000000000002','ai-marshal@example.test',now()),
  ('e0100000-0000-4000-8000-000000000003','ai-other@example.test',now()),
  ('e0100000-0000-4000-8000-000000000004','ai-owner@example.test',now()),
  ('e0100000-0000-4000-8000-000000000005','ai-unverified@example.test',null);

insert into private.platform_role_assignments (user_id,role)
values ('e0100000-0000-4000-8000-000000000004','platform_owner');
insert into public.companies (id,name,registration_number,contact_name,contact_email,status) values
  ('e0200000-0000-4000-8000-000000000001','Fictional AI North','AIT10001','AI Test Admin','ai-admin@example.test','approved'),
  ('e0200000-0000-4000-8000-000000000002','Fictional AI South','AIT10002','AI Test Other','ai-other@example.test','approved');
insert into public.company_memberships (company_id,user_id,role,status) values
  ('e0200000-0000-4000-8000-000000000001','e0100000-0000-4000-8000-000000000001','company_admin','approved'),
  ('e0200000-0000-4000-8000-000000000002','e0100000-0000-4000-8000-000000000003','company_admin','approved');
insert into public.projects (id,company_id,name,location) values
  ('e0300000-0000-4000-8000-000000000001','e0200000-0000-4000-8000-000000000001','Fictional Funded Project','Kent'),
  ('e0300000-0000-4000-8000-000000000002','e0200000-0000-4000-8000-000000000001','Fictional Core Project','Kent'),
  ('e0300000-0000-4000-8000-000000000003','e0200000-0000-4000-8000-000000000002','Fictional Foreign Project','London');
insert into public.project_memberships (project_id,user_id,role,status) values
  ('e0300000-0000-4000-8000-000000000001','e0100000-0000-4000-8000-000000000002','traffic_marshal','approved'),
  ('e0300000-0000-4000-8000-000000000001','e0100000-0000-4000-8000-000000000005','traffic_marshal','approved');
insert into public.subscriptions (company_id,project_id,provider,status,current_period_start,current_period_end)
select company_id,id,'manual','active',now() - interval '1 day',now() + interval '30 days'
from public.projects where id in (
  'e0300000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000002','e0300000-0000-4000-8000-000000000003'
);

set local role service_role;
insert into ai_fixture_keys values ('pool', public.create_ai_usage_pool('e0200000-0000-4000-8000-000000000001',null,'Shared test pool'));
insert into ai_fixture_keys values ('window',public.open_ai_allowance_window(
  (select id from ai_fixture_keys where name = 'pool'),now() - interval '1 day',now() + interval '30 days',115
));
select public.provision_ai_entitlement(
  'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
  (select id from ai_fixture_keys where name = 'pool'),now()-interval '1 day',now()+interval '30 days',112
);
do $$ begin
  if public.reserve_ai_message(
    'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',gen_random_uuid()
  )->>'reason' is distinct from 'scope_unavailable' then
    raise exception 'Funded project enabled itself without the company admin setting';
  end if;
  begin
    perform public.open_ai_allowance_window((select id from ai_fixture_keys where name = 'pool'),
      now(), now() + interval '1 day', 50);
    raise exception 'A shared pool accepted overlapping allowance windows';
  exception when invalid_parameter_value then null;
  end;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000002';
do $$ begin
  if not public.can_write_project('e0300000-0000-4000-8000-000000000001',array['traffic_marshal'::public.siteflow_role])
    or public.ai_has_scope_access('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001') then
    raise exception 'AI settings interfered with manual Core access';
  end if;
  begin
    perform public.reserve_ai_message(
      'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
      'e0100000-0000-4000-8000-000000000002',gen_random_uuid()
    );
    raise exception 'An authenticated browser can directly reserve AI budgets';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.company_ai_usage('e0200000-0000-4000-8000-000000000001');
    raise exception 'A project employee can read company analytics';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000001';
select public.update_ai_scope_access('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',true);
do $$ begin
  if public.ai_has_scope_access('e0200000-0000-4000-8000-000000000001',null)
    or public.ai_can_include_project('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001') then
    raise exception 'Project funding granted company-wide AI context';
  end if;
end $$;
select public.update_ai_employee_access('e0200000-0000-4000-8000-000000000001',null,'e0100000-0000-4000-8000-000000000002',false);
select public.update_ai_employee_access('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001','e0100000-0000-4000-8000-000000000002',true,110);

set local role service_role;
do $$ begin
  if public.reserve_ai_message(
    'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',gen_random_uuid()
  )->>'reason' is distinct from 'scope_unavailable' then raise exception 'A project override bypassed the company denial'; end if;
  if public.reserve_ai_message(
    'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000005',gen_random_uuid()
  )->>'reason' is distinct from 'scope_unavailable' then raise exception 'An unverified employee could reserve messages'; end if;
  if public.reserve_ai_message(
    'e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000003',gen_random_uuid()
  )->>'reason' is distinct from 'scope_unavailable' then raise exception 'A foreign company admin could reserve messages'; end if;
end $$;

set local role authenticated;
select public.update_ai_employee_access('e0200000-0000-4000-8000-000000000001',null,'e0100000-0000-4000-8000-000000000002',true);

set local role service_role;
insert into ai_fixture_keys values ('message_key',gen_random_uuid());
insert into ai_fixture_keys values ('message',(
  public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',(select id from ai_fixture_keys where name='message_key'),'gate_arrival')->>'message_id'
)::uuid);
do $$ declare reservation jsonb; begin
  reservation := public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',(select id from ai_fixture_keys where name='message_key'),'gate_arrival');
  if reservation->>'created' is distinct from 'false'
    or reservation->>'message_id' is distinct from (select id::text from ai_fixture_keys where name='message') then
    raise exception 'A duplicate message did not reuse the first reservation';
  end if;

  for i in 1..109 loop
    reservation := public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
      'e0100000-0000-4000-8000-000000000002',gen_random_uuid(),'gate_arrival');
    if reservation->>'created' is distinct from 'true' then raise exception 'High-frequency message was not admitted'; end if;
  end loop;

  if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',gen_random_uuid())->>'reason' is distinct from 'employee_limit_reached' then
    raise exception 'An employee exceeded the optional calendar-month limit';
  end if;
end $$;

insert into ai_fixture_keys values ('call_key',gen_random_uuid());
insert into ai_fixture_keys values ('first_call',(
  public.start_ai_provider_call((select id from ai_fixture_keys where name='message'),
    (select id from ai_fixture_keys where name='call_key'),'fictional','routine-v1','extraction')->>'call_id'
)::uuid);
do $$ begin
  if public.start_ai_provider_call((select id from ai_fixture_keys where name='message'),
    (select id from ai_fixture_keys where name='call_key'),'fictional','routine-v1','extraction')->>'claimed' is distinct from 'false' then
    raise exception 'A duplicate provider call allowed a second dispatch';
  end if;
  if not public.finish_ai_provider_call((select id from ai_fixture_keys where name='first_call'),'success',
      'fictional_extraction_1',120,30,10,1,550,125,'gbp') then raise exception 'First provider completion failed'; end if;
  if public.finish_ai_provider_call((select id from ai_fixture_keys where name='first_call'),'success',
      'fictional_extraction_1',120,30,10,1,550,125,'gbp') then raise exception 'Provider completion duplicate changed usage'; end if;
end $$;
insert into ai_fixture_keys values ('second_call',(
  public.start_ai_provider_call((select id from ai_fixture_keys where name='message'),
    gen_random_uuid(),'fictional','routine-v1','response')->>'call_id'
)::uuid);
select public.finish_ai_provider_call((select id from ai_fixture_keys where name='second_call'),'timeout');
select public.finish_ai_message((select id from ai_fixture_keys where name='message'),'action_completed',1,0);

set local role authenticated;
set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000002';
do $$ declare snapshot jsonb; begin
  snapshot := public.my_ai_usage('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001');
  if snapshot->>'messages_today' is distinct from '110' or snapshot->>'actions_completed_month' is distinct from '1'
    or snapshot->>'employee_messages_remaining' is distinct from '0'
    or snapshot->'allowance'->>'warning_threshold' is distinct from '95'
    or snapshot ? 'costs' or snapshot ? 'provider_requests' then raise exception 'Own usage privacy or accounting failure'; end if;
end $$;

set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000001';
select public.update_ai_employee_access('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001','e0100000-0000-4000-8000-000000000002',true);
set local role service_role;
do $$ begin
  for i in 1..2 loop
    if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
      'e0100000-0000-4000-8000-000000000002',gen_random_uuid())->>'created' is distinct from 'true' then
      raise exception 'Scope cap rejected a remaining approved message';
    end if;
  end loop;
  if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',gen_random_uuid())->>'reason' is distinct from 'scope_limit_reached' then
    raise exception 'A project exceeded its own limit within the shared pool';
  end if;
end $$;

select public.provision_ai_entitlement(
  'e0200000-0000-4000-8000-000000000001',null,(select id from ai_fixture_keys where name = 'pool'),
  now()-interval '1 day',now()+interval '30 days'
);
set local role authenticated;
select public.update_ai_scope_access('e0200000-0000-4000-8000-000000000001',null,true);
do $$ begin
  if not public.ai_can_include_project('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001')
    or public.ai_can_include_project('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000002')
    or public.ai_can_include_project('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000003') then
    raise exception 'Company entitlement did not enforce each project AI context';
  end if;
end $$;

set local role service_role;
do $$ begin
  for i in 1..3 loop
    if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001',null,
      'e0100000-0000-4000-8000-000000000001',gen_random_uuid())->>'created' is distinct from 'true' then
      raise exception 'Company scope could not use the shared allowance';
    end if;
  end loop;
  if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001',null,
    'e0100000-0000-4000-8000-000000000001',gen_random_uuid())->>'reason' is distinct from 'pool_exhausted' then
    raise exception 'A shared allowance exceeded the paid window';
  end if;
end $$;
insert into ai_fixture_keys values ('purchase_key',gen_random_uuid());
select public.record_ai_commercial_entry((select id from ai_fixture_keys where name='purchase_key'),
  'e0200000-0000-4000-8000-000000000001',null,'allowance',2000,'gbp',now(),
  (select id from ai_fixture_keys where name='window'),10);
select public.record_ai_commercial_entry((select id from ai_fixture_keys where name='purchase_key'),
  'e0200000-0000-4000-8000-000000000001',null,'allowance',2000,'gbp',now(),
  (select id from ai_fixture_keys where name='window'),10);
select public.reconcile_ai_provider_cost((select id from ai_fixture_keys where name='first_call'),150,'gbp');

set local role authenticated;
do $$ declare snapshot jsonb; begin
  snapshot := public.company_ai_usage('e0200000-0000-4000-8000-000000000001', null,
    now() - interval '1 day', clock_timestamp() + interval '1 minute');
  if snapshot->>'messages' is distinct from '115'
    or snapshot->'entitlements'->0->'allowance'->>'remaining_messages' is distinct from '10'
    or snapshot->'charges'->0->>'allowance_minor' is distinct from '2000'
    or snapshot ? 'costs' or snapshot ? 'commercial' or snapshot ? 'provider_requests' then
    raise exception 'Company usage did not isolate costs or deduplicate commercial top-ups';
  end if;
end $$;
set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000003';
do $$ begin
  begin
    perform public.company_ai_usage('e0200000-0000-4000-8000-000000000001');
    raise exception 'A foreign company could read company AI analytics';
  exception when insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claim.sub = 'e0100000-0000-4000-8000-000000000004';
do $$ declare snapshot jsonb; begin
  snapshot := public.platform_ai_usage(now()-interval '1 day',clock_timestamp()+interval '1 minute',
    'e0200000-0000-4000-8000-000000000001');
  if snapshot->>'provider_requests' is distinct from '2' or snapshot->>'messages' is distinct from '115'
    or snapshot->>'reasoning_tokens' is distinct from '10'
    or snapshot->>'calls_missing_cost' is distinct from '1'
    or snapshot->'costs'->0->>'actual_cost_micros' is distinct from '150'
    or snapshot->'contribution'->0->>'complete' is distinct from 'false'
    or snapshot ? 'by_employee' or snapshot::text like '%fictional_extraction_1%' then
    raise exception 'Owner usage failed provider breakdown, cost completeness or commercial separation';
  end if;
end $$;

reset role;
update private.ai_allowance_windows set ends_at = now()-interval '1 second'
  where id = (select id from ai_fixture_keys where name = 'window');
set local role service_role;
select public.open_ai_allowance_window((select id from ai_fixture_keys where name='pool'),
  now()-interval '1 second',now()+interval '30 days',120);
do $$ begin
  if public.reserve_ai_message('e0200000-0000-4000-8000-000000000001','e0300000-0000-4000-8000-000000000001',
    'e0100000-0000-4000-8000-000000000002',gen_random_uuid())->'allowance'->>'used_messages' is distinct from '1' then
    raise exception 'A new billing window carried forward old usage';
  end if;
end $$;
rollback;
