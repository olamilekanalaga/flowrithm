-- Isolated facts and policy regression. Never seed or exercise hosted data.
begin;
create schema daily_reports_qa;
create function daily_reports_qa.assert_true(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %',label; end if;
  raise notice 'PASS: %',label;
end
$$;
create function daily_reports_qa.actor(id uuid) returns text language sql as $$
  select set_config('request.jwt.claim.sub',id::text,true)
$$;
create function daily_reports_qa.report(p_scope text default 'project',p_date date default '2026-07-01')
returns jsonb language sql stable as $$
  select public.get_daily_intelligence(p_scope,p_date,
    case when p_scope='company' then 'da181000-0000-4000-8000-000000000001'::uuid end,
    case when p_scope in ('personal','project') then 'da182000-0000-4000-8000-000000000001'::uuid end)
$$;
create function daily_reports_qa.metric(doc jsonb,k text) returns jsonb language sql immutable as $$
  select m->'value' from jsonb_array_elements(doc->'sections') s,
    lateral jsonb_array_elements(s->'metrics') m where m->>'key'=k limit 1
$$;
create function daily_reports_qa.finding(doc jsonb,k text) returns jsonb language sql immutable as $$
  select f from jsonb_array_elements(doc->'sections') s,
    lateral jsonb_array_elements(s->'findings') f where f->>'key'=k limit 1
$$;
grant usage on schema daily_reports_qa to authenticated;

insert into auth.users(id,email,email_confirmed_at,is_anonymous,aud,role)
select ('da180000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'daily-reports-'||n||'@example.test',now(),false,'authenticated','authenticated'
from generate_series(1,7) n;
insert into public.companies(id,name,registration_number,contact_name,contact_email,status,created_at)
values
 ('da181000-0000-4000-8000-000000000001','Daily Alpha QA','DQ180001','Fixture Admin','daily-reports-5@example.test','approved','2026-06-01'),
 ('da181000-0000-4000-8000-000000000002','Daily Beta QA','DQ180002','Fixture Other','daily-reports-6@example.test','approved','2026-06-01');
insert into public.projects(id,company_id,name,location,status,created_at)
values
 ('da182000-0000-4000-8000-000000000001','da181000-0000-4000-8000-000000000001','Alpha Schedule','Fixture North','active','2026-06-01'),
 ('da182000-0000-4000-8000-000000000002','da181000-0000-4000-8000-000000000001','Alpha Wharf','Fixture East','active','2026-06-01'),
 ('da182000-0000-4000-8000-000000000003','da181000-0000-4000-8000-000000000002','Beta Private Site','Fixture South','active','2026-06-01');
insert into public.company_memberships(company_id,user_id,role,status)
values ('da181000-0000-4000-8000-000000000001','da180000-0000-4000-8000-000000000005','company_admin','approved');
insert into public.project_memberships(project_id,user_id,role,status)
select 'da182000-0000-4000-8000-000000000001',
  ('da180000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,r::public.siteflow_role,'approved'
from (values (1,'traffic_marshal'),(2,'site_manager'),(3,'procurement'),(4,'finance'),(7,'traffic_marshal')) fixtures(n,r);
insert into private.platform_role_assignments(user_id,role)
values ('da180000-0000-4000-8000-000000000006','platform_owner');
insert into public.op_suppliers(id,project_id,name) values
 ('da183000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','Fixture Private Supplier');
insert into public.op_orders (id,project_id,supplier_id,reference,created_at,created_by) values
 ('da184000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','da183000-0000-4000-8000-000000000001',
  'PO-QA', '2026-07-01 08:00+01','da180000-0000-4000-8000-000000000003');
insert into public.op_order_items(id,project_id,order_id,material,quantity,unit,unit_rate_pence)
values
 ('da185000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
  'MOT Type 1',20,'tonnes',2500),
 ('da185000-0000-4000-8000-000000000002','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
  'Barriers',4,'units',1000);
insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,
  scheduled_date,scheduled_for,gate,unloading_location,marshal_instructions,created_at,approved_at)
values
 ('da186000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
 'da185000-0000-4000-8000-000000000001','LOAD-PUBLISHED','PO-QA','Fixture Private Supplier','MOT Type 1','tonnes',20,
 '2026-07-01','2026-07-01 10:00+01','North','Zone A','Direct the vehicle to Zone A.','2026-07-01 08:02+01','2026-07-01 08:30+01'),
 ('da186000-0000-4000-8000-000000000002','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
 'da185000-0000-4000-8000-000000000002','LOAD-UNPUBLISHED','PO-QA','Fixture Private Supplier','Barriers','units',4,
 '2026-07-01',null,null,null,null,'2026-07-01 08:02+01',null);
insert into public.op_visits(id,project_id,load_id,vehicle_plate,purpose,gate,arrived_at,departed_at,recorded_by)
values
 ('da187000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001',null,
 'QA18 ZA1','material-delivery','North','2026-07-01 10:01+01','2026-07-02 08:01+01','da180000-0000-4000-8000-000000000001'),
 ('da187000-0000-4000-8000-000000000002','da182000-0000-4000-8000-000000000001',null,
 'QA18 ZA2','service','North','2026-06-30 23:59+01',null,'da180000-0000-4000-8000-000000000007'),
 ('da187000-0000-4000-8000-000000000003','da182000-0000-4000-8000-000000000001',null,
 'QA18 ZA3','service','North','2026-07-01 00:01+01','2026-07-01 00:31+01','da180000-0000-4000-8000-000000000007'),
 ('da187000-0000-4000-8000-000000000004','da182000-0000-4000-8000-000000000003',null,
 'QA18 QB1','service','South','2026-07-01 09:11+01',null,null);
insert into public.op_visit_loads(project_id,visit_id,load_id,linked_at)
values ('da182000-0000-4000-8000-000000000001','da187000-0000-4000-8000-000000000001',
 'da186000-0000-4000-8000-000000000001','2026-07-01 10:01+01');
insert into public.project_visitor_visits(id,project_id,full_name,purpose,arrived_at,arrived_by)
values ('da188000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001',
 'Must Never Appear','Fixture visitor','2026-07-01 09:30+01','da180000-0000-4000-8000-000000000001');
insert into public.op_receipts(id,project_id,order_id,item_id,load_id,visit_id,reference,scheduled_quantity,delivered_quantity,
 accepted_quantity,rejected_quantity,exception_note,approved_by,approved_at)
values ('da189000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
 'da185000-0000-4000-8000-000000000001','da186000-0000-4000-8000-000000000001','da187000-0000-4000-8000-000000000001',
 'GR-QA',20,18,18,0,'Two tonnes short','da180000-0000-4000-8000-000000000002','2026-07-01 10:10+01');
insert into public.op_invoices(id,project_id,order_id,item_id,receipt_id,reference,invoice_date,quantity,unit_rate_pence,
 accepted_quantity,ordered_unit_rate_pence,recorded_by,created_at)
values ('da18a000-0000-4000-8000-000000000001','da182000-0000-4000-8000-000000000001','da184000-0000-4000-8000-000000000001',
 'da185000-0000-4000-8000-000000000001','da189000-0000-4000-8000-000000000001','INV-QA','2026-07-01',20,2500,
 18,2500,'da180000-0000-4000-8000-000000000004','2026-07-01 13:00+01');

set local role authenticated;
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000001');
select daily_reports_qa.assert_true('Gate report uses UK dates and cutoff for arrivals, departures and open vehicles',
 daily_reports_qa.metric(daily_reports_qa.report(),'vehicle_arrivals')='2' and
 daily_reports_qa.metric(daily_reports_qa.report(),'vehicle_departures')='1' and
 daily_reports_qa.metric(daily_reports_qa.report(),'vehicles_on_site')='2');
select daily_reports_qa.assert_true('Core report without a subscription shows authorized publication and no private/financial fields',
 daily_reports_qa.metric(daily_reports_qa.report(),'scheduled_activities')='1' and
 daily_reports_qa.metric(daily_reports_qa.report(),'visitor_registrations')='1' and
 daily_reports_qa.report()::text not similar to '%(Must Never Appear|LOAD-UNPUBLISHED|Fixture Private Supplier|invoice|unit_rate_pence)%');
select daily_reports_qa.assert_true('personal actions include own arrival/visitor registration, exclude other actor and visitor PII',
 daily_reports_qa.metric(daily_reports_qa.report('personal'),'recorded_actions')='2' and
 daily_reports_qa.metric(daily_reports_qa.report('personal'),'arrivals')='1' and
 daily_reports_qa.metric(daily_reports_qa.report('personal'),'own_open_vehicle_visits')='1' and
 daily_reports_qa.report('personal')::text not like '%Must Never Appear%');
select daily_reports_qa.assert_true('contextual questions include observed counts and scoped supporting visits',
 exists(select 1 from jsonb_array_elements(daily_reports_qa.report()->'suggestions') s
  where s->>'key'='open_vehicle_visits' and s->>'context' like '2 recorded.%'
    and jsonb_array_length(s->'references')=2));
do $$ begin
  begin perform public.get_daily_intelligence('project','2026-07-01',null,'da182000-0000-4000-8000-000000000003');
    raise exception 'Cross-tenant report succeeded'; exception when insufficient_privilege then null; end;
  begin perform public.get_daily_intelligence('company','2026-07-01','da181000-0000-4000-8000-000000000001',null);
    raise exception 'Employee company report succeeded'; exception when insufficient_privilege then null; end;
  begin perform public.get_daily_intelligence('platform','2026-07-01');
    raise exception 'Employee platform report succeeded'; exception when insufficient_privilege then null; end;
  begin perform public.get_daily_intelligence('project',(now() at time zone 'Europe/London')::date+1,null,
    'da182000-0000-4000-8000-000000000001');
    raise exception 'Future report succeeded'; exception when invalid_parameter_value then null; end;
end $$;
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000002');
select daily_reports_qa.assert_true('site management finds missing routing and material discrepancy with distinct source IDs',
 daily_reports_qa.finding(daily_reports_qa.report(),'missing_routing')#>>'{references,0,id}'='da186000-0000-4000-8000-000000000002' and
 daily_reports_qa.finding(daily_reports_qa.report(),'receipt_shortages')#>>'{references,0,id}'='da189000-0000-4000-8000-000000000001' and
 daily_reports_qa.metric(daily_reports_qa.report(),'invoice_value') is null);
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000003');
select daily_reports_qa.assert_true('procurement quantities preserve units and references without visitors or invoice controls',
 daily_reports_qa.metric(daily_reports_qa.report(),'ordered_quantity:tonnes')='20' and
 daily_reports_qa.metric(daily_reports_qa.report(),'accepted_quantity:tonnes')='18' and
 daily_reports_qa.metric(daily_reports_qa.report(),'ordered_quantity:units')='4' and
 daily_reports_qa.metric(daily_reports_qa.report(),'outstanding_quantity:tonnes')='2' and
 daily_reports_qa.report()::text not similar to '%(Must Never Appear|visitor_registrations|INV-QA)%');
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000004');
select daily_reports_qa.assert_true('finance traces accepted value and £50 variance while missing payments stay unavailable',
 daily_reports_qa.metric(daily_reports_qa.report(),'accepted_value')='450' and
 daily_reports_qa.metric(daily_reports_qa.report(),'invoice_value')='500' and
 daily_reports_qa.metric(daily_reports_qa.report(),'unresolved_overbilling')='50' and
 daily_reports_qa.metric(daily_reports_qa.report(),'recorded_payments')='null'::jsonb and
 daily_reports_qa.finding(daily_reports_qa.report(),'invoice_discrepancies')#>>'{references,0,id}'='da18a000-0000-4000-8000-000000000001' and
 daily_reports_qa.report()::text not similar to '%(Must Never Appear|visitor_registrations)%');
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000005');
select daily_reports_qa.assert_true('company administration sees comparable sections from own registered projects only',
 daily_reports_qa.metric(daily_reports_qa.report('company'),'registered_projects')='2' and
 daily_reports_qa.report('company')::text like '%Alpha Schedule%Alpha Wharf%' and
 daily_reports_qa.report('company')::text not like '%Beta Private Site%');
select daily_reports_qa.actor('da180000-0000-4000-8000-000000000006');
select daily_reports_qa.assert_true('owner can view registry totals without operational records or historical active-subscription guess',
 daily_reports_qa.metric(daily_reports_qa.report('platform'),'registered_companies')>= '2' and
 daily_reports_qa.metric(daily_reports_qa.report('platform'),'active_project_subscriptions')='null'::jsonb and
 daily_reports_qa.report('platform')::text not similar to '%(Alpha Schedule|Must Never Appear|INV-QA|PO-QA)%');
do $$ begin
  begin perform daily_reports_qa.report('project');
    raise exception 'Platform owner acquired customer operations'; exception when insufficient_privilege then null; end;
end $$;
rollback;
