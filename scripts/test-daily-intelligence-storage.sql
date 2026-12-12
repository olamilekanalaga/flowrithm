-- Local rollback fixture for report/cache/alert integration on migrations 30015, 30018 and 30019.
begin;
create schema daily_version_qa;
create table daily_version_qa.saved (name text primary key,payload jsonb not null);
grant usage on schema daily_version_qa to authenticated;
grant select,insert on daily_version_qa.saved to authenticated;
create function daily_version_qa.assert_true(p_label text,p_passed boolean)
returns void language plpgsql set search_path='' as $$
begin
  if p_passed is distinct from true then raise exception 'FAIL: %',p_label; end if;
  raise notice 'PASS: %',p_label;
end
$$;
create function daily_version_qa.session(p_actor uuid)
returns void language sql set search_path='' as $$
  select set_config('request.jwt.claim.sub',coalesce(p_actor::text,''),true);
$$;
create function daily_version_qa.today()
returns date language sql stable set search_path='' as $$ select (now() at time zone 'Europe/London')::date; $$;

insert into auth.users(id,email,email_confirmed_at,is_anonymous,aud,role)
select ('dc190000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'daily-version-'||n||'@example.test',now(),false,'authenticated','authenticated'
from generate_series(1,3) n;
insert into public.companies(id,name,registration_number,contact_name,contact_email,status)
values
 ('dc191000-0000-4000-8000-000000000001','Daily North QA','DQ190001','Fixture Contact','daily-version-1@example.test','approved'),
 ('dc191000-0000-4000-8000-000000000002','Daily South QA','DQ190002','Fixture Contact','daily-version-3@example.test','approved');
insert into public.projects(id,company_id,name,location,status)
values
 ('dc192000-0000-4000-8000-000000000001','dc191000-0000-4000-8000-000000000001','North Project','Fixture North','active'),
 ('dc192000-0000-4000-8000-000000000002','dc191000-0000-4000-8000-000000000002','South Project','Fixture South','active');
insert into public.project_memberships(project_id,user_id,role,status)
values
 ('dc192000-0000-4000-8000-000000000001','dc190000-0000-4000-8000-000000000001','traffic_marshal','approved'),
 ('dc192000-0000-4000-8000-000000000001','dc190000-0000-4000-8000-000000000002','traffic_marshal','approved'),
 ('dc192000-0000-4000-8000-000000000002','dc190000-0000-4000-8000-000000000003','traffic_marshal','approved');
insert into public.subscriptions(company_id,project_id,status,current_period_start,current_period_end)
select company_id,id,'active',now()-interval '2 days',now()+interval '29 days' from public.projects
where id in ('dc192000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000002');
insert into private.ai_usage_pools(id,company_id,project_id,label)
values ('dc193000-0000-4000-8000-000000000001','dc191000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000001','QA fixture');
insert into private.ai_entitlements(company_id,project_id,pool_id,funded_from,funded_until,enabled)
values ('dc191000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000001','dc193000-0000-4000-8000-000000000001',now()-interval '2 days',now()+interval '29 days',true);
insert into public.op_visits(id,project_id,vehicle_plate,purpose,gate,arrived_at)
values ('dc194000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000001','ZZ19 QA1','service','North Gate',now()-interval '1 day');

select daily_version_qa.assert_true('day 31 schedule uses the last day of a short month',
 private.next_daily_intelligence_due('monthly',time '18:30','Europe/London',null,31,'2027-02-20 00:00Z')='2027-02-28 18:30Z');
select daily_version_qa.assert_true('local end-of-shift is correctly converted after a daylight saving transition',
 private.next_daily_intelligence_due('end_of_shift',time '18:30','Europe/London',null,null,'2027-03-28 00:00Z')='2027-03-28 17:30Z');

set local role authenticated;
select daily_version_qa.session('dc190000-0000-4000-8000-000000000001');
insert into daily_version_qa.saved values ('v1',public.daily_intelligence_version('project',daily_version_qa.today(),
 'dc191000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000001'));
insert into daily_version_qa.saved values ('v1draft',public.daily_intelligence_version('project',daily_version_qa.today(),
 'dc191000-0000-4000-8000-000000000001','dc192000-0000-4000-8000-000000000001',true));
insert into daily_version_qa.saved values ('v1again',public.daily_intelligence_version('project',daily_version_qa.today(),
 null,'dc192000-0000-4000-8000-000000000001',true));
select daily_version_qa.assert_true('unchanged current authorised report reuses its version and one labelled zero-cost draft',
 (select a.payload->>'version_id'=b.payload->>'version_id' and b.payload->>'version_id'=c.payload->>'version_id'
   and a.payload->'interpretation'='null'::jsonb and b.payload->'interpretation' = c.payload->'interpretation'
   and b.payload#>>'{interpretation,status}'='draft' and b.payload#>>'{interpretation,cost_micros}'='0'
   from daily_version_qa.saved a,daily_version_qa.saved b,daily_version_qa.saved c
   where a.name='v1' and b.name='v1draft' and c.name='v1again'));
select daily_version_qa.assert_true('report snapshots have no direct employee table access',
 not has_table_privilege('private.daily_intelligence_versions','SELECT'));

select daily_version_qa.assert_true('personal timing preferences save and report a next due time',
 (public.save_daily_intelligence_schedule('personal',null,'dc192000-0000-4000-8000-000000000001',
    'end_of_shift',time '18:30','Europe/London',null,null,true)->>'next_due_at')::timestamptz > now());
select daily_version_qa.assert_true('a personal timing preference is retrieved in its authorised scope',
 (public.daily_intelligence_schedule('personal',null,'dc192000-0000-4000-8000-000000000001')->>'local_time')='18:30:00');
insert into daily_version_qa.saved values ('alerts1',public.sync_my_daily_intelligence_alerts(null,'dc192000-0000-4000-8000-000000000001'));
insert into daily_version_qa.saved values ('alerts2',public.sync_my_daily_intelligence_alerts(null,'dc192000-0000-4000-8000-000000000001'));
select daily_version_qa.assert_true('repeated detection emits the same overdue-source alert only once',
 (select jsonb_array_length(a.payload)=1 and a.payload=b.payload and a.payload->0->>'rule'='overdue_departures'
  from daily_version_qa.saved a,daily_version_qa.saved b where a.name='alerts1' and b.name='alerts2'));
select daily_version_qa.assert_true('alert acknowledgment is idempotent and retains current alert evidence',
 public.acknowledge_daily_intelligence_alert((select (payload->0->>'id')::uuid from daily_version_qa.saved where name='alerts1')));
select daily_version_qa.assert_true('acknowledgment is reflected on subsequent authorised reads',
 public.sync_my_daily_intelligence_alerts(null,'dc192000-0000-4000-8000-000000000001')->0->>'acknowledged_at' is not null);
select daily_version_qa.assert_true('disabling rule alerts suppresses the recipient feed',
 (public.save_daily_intelligence_schedule('project',null,'dc192000-0000-4000-8000-000000000001',
    'off',null,'Europe/London',null,null,false)->>'rule_alerts')='false');
select daily_version_qa.assert_true('alert preference does not suppress the numeric report',
 public.sync_my_daily_intelligence_alerts(null,'dc192000-0000-4000-8000-000000000001')='[]'::jsonb
 and public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001')->>'version'='1');
select public.save_daily_intelligence_schedule('project',null,'dc192000-0000-4000-8000-000000000001',
 'off',null,'Europe/London',null,null,true);

select daily_version_qa.session('dc190000-0000-4000-8000-000000000002');
insert into daily_version_qa.saved values ('other_actor',public.daily_intelligence_version('project',daily_version_qa.today(),
 null,'dc192000-0000-4000-8000-000000000001'));
select daily_version_qa.assert_true('same-project employee cannot share a cached draft, alert, or schedule',
 (select a.payload->>'version_id'<>b.payload->>'version_id' and b.payload->'interpretation'='null'::jsonb
  from daily_version_qa.saved a,daily_version_qa.saved b where a.name='v1' and b.name='other_actor')
 and public.daily_intelligence_schedule('personal',null,'dc192000-0000-4000-8000-000000000001')->>'configured'='false'
 and not public.acknowledge_daily_intelligence_alert((select (payload->0->>'id')::uuid from daily_version_qa.saved where name='alerts1')));

select daily_version_qa.session('dc190000-0000-4000-8000-000000000003');
select daily_version_qa.assert_true('Core-only customer still gets a numerical version without an interpretation',
 public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000002',true)->>'ai_available'='false');
do $$ begin
  begin
    perform public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001');
    raise exception 'Cross-company report cache access should fail';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
update private.ai_entitlements set enabled=false where project_id='dc192000-0000-4000-8000-000000000001';
set local role authenticated;
select daily_version_qa.session('dc190000-0000-4000-8000-000000000001');
select daily_version_qa.assert_true('existing draft is immediately hidden when the AI entitlement is disabled',
 public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001',true)->'interpretation'='null'::jsonb);
reset role;
select daily_version_qa.session(null);
update private.ai_entitlements set enabled=true where project_id='dc192000-0000-4000-8000-000000000001';
update public.op_visits set departed_at=now() where id='dc194000-0000-4000-8000-000000000001';
set local role authenticated;
select daily_version_qa.session('dc190000-0000-4000-8000-000000000001');
insert into daily_version_qa.saved values ('v2',public.daily_intelligence_version('project',daily_version_qa.today(),
 null,'dc192000-0000-4000-8000-000000000001'));
select daily_version_qa.assert_true('changed source facts create a new report version without inheriting the old draft',
 (select a.payload->>'version_id'<>b.payload->>'version_id' and b.payload->>'version'='2'
   and b.payload->'interpretation'='null'::jsonb
   from daily_version_qa.saved a,daily_version_qa.saved b where a.name='v1' and b.name='v2'));
select daily_version_qa.assert_true('a resolved source is removed from the current recipient feed',
 public.sync_my_daily_intelligence_alerts(null,'dc192000-0000-4000-8000-000000000001')='[]'::jsonb);
do $$
declare original jsonb := (select payload->'report' from daily_version_qa.saved where name='v2');
  recent jsonb;
begin
  begin
    perform private.persist_daily_intelligence_version(jsonb_set(original,'{role}','"finance"'),true,0);
    raise exception 'Direct storage helper may not cross the current role';
  exception when insufficient_privilege then null; end;
  perform private.persist_daily_intelligence_version(jsonb_set(original,'{title}','"TAMPERED"'),true,0);
  recent := public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001');
  perform daily_version_qa.assert_true('a direct same-actor storage write cannot override live report content or attach stale drafts',
    recent->'report'->>'title' = original->>'title' and recent->'interpretation'='null'::jsonb);
end
$$;
reset role;
select daily_version_qa.session(null);
update public.project_memberships set role='finance' where user_id='dc190000-0000-4000-8000-000000000001';
set local role authenticated;
select daily_version_qa.session('dc190000-0000-4000-8000-000000000001');
select daily_version_qa.assert_true('changed role cannot inherit the previous cache or interpretation',
 (public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001')->'report'->>'role')='finance');
reset role;
select daily_version_qa.session(null);
update public.project_memberships set status='revoked' where user_id='dc190000-0000-4000-8000-000000000001';
set local role authenticated;
select daily_version_qa.session('dc190000-0000-4000-8000-000000000001');
do $$ begin
  begin
    perform public.daily_intelligence_version('project',daily_version_qa.today(),null,'dc192000-0000-4000-8000-000000000001');
    raise exception 'Revoked actors cannot read stored reports';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
