begin;
create schema gate_lifecycle_qa;
create table gate_lifecycle_qa.records (kind text primary key, id uuid not null);
grant usage on schema gate_lifecycle_qa to authenticated;
grant select, insert on gate_lifecycle_qa.records to authenticated;
create function gate_lifecycle_qa.assert_true(label text, passed boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if passed is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end
$$;
grant execute on function gate_lifecycle_qa.assert_true(text, boolean) to authenticated;

insert into auth.users (id,email,email_confirmed_at,is_anonymous,aud,role)
select ('ee710000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'eq-' || n || '@example.test', now(), false, 'authenticated','authenticated'
from generate_series(1,4) n;
insert into public.companies(id,name,registration_number,contact_name,contact_email,status,created_by,approved_by,approved_at)
values('ee720000-0000-4000-8000-000000000001','Equipment Fixture Ltd','EQ710001','Fixture Manager','eq-1@example.test','approved',
  'ee710000-0000-4000-8000-000000000001','ee710000-0000-4000-8000-000000000001',now());
insert into public.company_memberships(company_id,user_id,role,status,approved_by,approved_at)
values ('ee720000-0000-4000-8000-000000000001','ee710000-0000-4000-8000-000000000001','company_admin','approved','ee710000-0000-4000-8000-000000000001',now());
insert into public.projects(id,company_id,name,location,status,created_by)
values ('ee730000-0000-4000-8000-000000000001','ee720000-0000-4000-8000-000000000001','Equipment QA','Fictional North','active','ee710000-0000-4000-8000-000000000001');
insert into public.project_memberships(project_id,user_id,role,status,approved_by,approved_at)
values
('ee730000-0000-4000-8000-000000000001','ee710000-0000-4000-8000-000000000002','procurement','approved','ee710000-0000-4000-8000-000000000001',now()),
('ee730000-0000-4000-8000-000000000001','ee710000-0000-4000-8000-000000000003','traffic_marshal','approved','ee710000-0000-4000-8000-000000000001',now()),
('ee730000-0000-4000-8000-000000000001','ee710000-0000-4000-8000-000000000004','finance','approved','ee710000-0000-4000-8000-000000000001',now());
insert into public.subscriptions(company_id,project_id,status,provider,provider_customer_id,provider_subscription_id,current_period_start,current_period_end,amount_minor,currency)
values ('ee720000-0000-4000-8000-000000000001','ee730000-0000-4000-8000-000000000001','active','stripe','test_eq_customer','test_eq_subscription',now()-interval '30 days',now()+interval '30 days',5000,'gbp');

insert into public.op_suppliers(id,project_id,name) values ('ee740000-0000-4000-8000-000000000001','ee730000-0000-4000-8000-000000000001','Test Plant Supply');
insert into public.op_orders(id,project_id,supplier_id,reference,activity_type)
select ('ee750000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,'ee730000-0000-4000-8000-000000000001','ee740000-0000-4000-8000-000000000001','EQPO-'||n,t::public.order_activity_type
from (values(1,'equipment_delivery'),(2,'equipment_delivery'),(3,'equipment_collection'),(4,'equipment_collection'),(5,'materials')) v(n,t);
insert into public.op_order_items(id, project_id, order_id, material, specification, quantity, unit, unit_rate_pence)
select ('ee760000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,'ee730000-0000-4000-8000-000000000001',
  ('ee750000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,'Test equipment or material','',10,'unit',100
from generate_series(1,5) n;
insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,scheduled_date,gate,unloading_location,marshal_instructions,approved_at,activity_type,driver_name)
select ('ee770000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,orders.project_id,orders.id,items.id,'LOAD-'||n,
  orders.reference,'Test Plant Supply','Test load','unit',5,(current_date-5),'Gate 1','Bay 7','Direct the vehicle to Bay 7.',
  now(),orders.activity_type,'Planned Driver'
from generate_series(1,5) n
join public.op_orders orders on orders.id=('ee750000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
join public.op_order_items items on items.order_id=orders.id;

set local role authenticated;
select set_config('request.jwt.claim.sub','ee710000-0000-4000-8000-000000000002',true);
insert into gate_lifecycle_qa.records
select 'asset' || n, public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','register_equipment',
  jsonb_build_object('reference','EQA-'||n,'equipment_name','Test unit '||n,'hired',true,'fleet_number','FLEET-'||n,'hire_reference','HIRE-'||n))
from generate_series(1,5) n;
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','save_hire_terms',
  jsonb_build_object('asset_id',id,'rate_period',v.period,'rate_pence',v.rate,'minimum_periods',0,
    'agreed_start_at',now()-interval '8 days','billing_ends_on','off_hire','usage_units',v.usage,'usage_unit',case when v.period='usage' then 'hours' else '' end))
from gate_lifecycle_qa.records
join (values('asset1','day',100, null::numeric),('asset2','week',200,null),('asset3','month',300,null),('asset4','fixed',400,null),('asset5','usage',500,3.5)) v(kind,period,rate,usage)
using(kind);
select gate_lifecycle_qa.assert_true('procurement can read five hire term estimates', count(*)=5)
from public.op_equipment_hire_estimates where project_id='ee730000-0000-4000-8000-000000000001';

select set_config('request.jwt.claim.sub','ee710000-0000-4000-8000-000000000003',true);
insert into gate_lifecycle_qa.records values ('delivery',public.write_gate_equipment(
  'ee730000-0000-4000-8000-000000000001','record_gate_arrival',jsonb_build_object(
    'load_id','ee770000-0000-4000-8000-000000000001','load_ids',jsonb_build_array('ee770000-0000-4000-8000-000000000002'),
    'vehicle_plate','ZZ26 QAA','gate','Gate 2','arrived_at',now()-interval '10 days',
    'asset_ids',(select jsonb_agg(id) from gate_lifecycle_qa.records where kind like 'asset%'),
    'evidence_exception_reason','Equipment lifecycle fixture has no photo upload')));
select gate_lifecycle_qa.assert_true('one actual arrival links two approved loads and five assets',
  (select count(*)=2 from public.op_visit_loads where visit_id=(select id from gate_lifecycle_qa.records where kind='delivery'))
  and (select count(*)=5 from public.op_equipment_movements where visit_id=(select id from gate_lifecycle_qa.records where kind='delivery')));
select gate_lifecycle_qa.assert_true('schedule remains separate from actual driver and entry gate',
  (select purpose='plant-delivery' and driver_name='' and loaded_supplier='' and gate='Gate 2'
    and destination='Bay 7' and routing_approved_at is not null
    from public.op_visits where id=(select id from gate_lifecycle_qa.records where kind='delivery')));
select gate_lifecycle_qa.assert_true('marshal cannot read hire terms, estimates, order pricing, or invoices',
  not exists(select 1 from public.op_equipment_hires where project_id='ee730000-0000-4000-8000-000000000001')
  and not exists(select 1 from public.op_equipment_hire_estimates where project_id='ee730000-0000-4000-8000-000000000001')
  and not exists(select 1 from public.op_order_items where project_id='ee730000-0000-4000-8000-000000000001')
  and not exists(select 1 from public.op_invoices where project_id='ee730000-0000-4000-8000-000000000001'));
do $$
begin
  begin
    perform public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','save_hire_terms',jsonb_build_object('asset_id',(select id from gate_lifecycle_qa.records where kind='asset1')));
    raise exception 'Marshal changed terms.';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub','ee710000-0000-4000-8000-000000000002',true);
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','off_hire_equipment',
  jsonb_build_object('asset_id',id,'occurred_at',now()-interval '7 days')) from gate_lifecycle_qa.records where kind in ('asset1','asset2','asset3');
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','confirm_off_hire_effective',
  jsonb_build_object('asset_id',id,'occurred_at',now()-interval '6 days')) from gate_lifecycle_qa.records where kind in ('asset1','asset2','asset3');
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','schedule_equipment_collection',
  jsonb_build_object('asset_id',id,'expected_collection_load_id','ee770000-0000-4000-8000-000000000003'))
  from gate_lifecycle_qa.records where kind in ('asset1','asset2','asset3');
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','schedule_equipment_collection',
  jsonb_build_object('asset_id',id,'expected_collection_load_id','ee770000-0000-4000-8000-000000000004'))
  from gate_lifecycle_qa.records where kind='asset4';

select set_config('request.jwt.claim.sub','ee710000-0000-4000-8000-000000000003',true);
insert into gate_lifecycle_qa.records values ('collection',public.write_gate_equipment(
  'ee730000-0000-4000-8000-000000000001','record_gate_arrival',jsonb_build_object(
    'load_id','ee770000-0000-4000-8000-000000000003','vehicle_plate','ZZ26 QBB','gate','Gate 2','arrived_at',now()-interval '3 days',
    'asset_ids',(select jsonb_agg(id) from gate_lifecycle_qa.records where kind in ('asset1','asset2','asset3')),
    'evidence_exception_reason','Equipment lifecycle fixture has no photo upload')));
select gate_lifecycle_qa.assert_true('equipment remains on site while its collection vehicle remains on site',
  count(*)=3 and count(collected_at)=0)
from public.op_equipment_lifecycle where collection_visit_id=(select id from gate_lifecycle_qa.records where kind='collection');

select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','record_gate_departure',
  jsonb_build_object('visit_id',(select id from gate_lifecycle_qa.records where kind='collection'),'departed_at',now()-interval '2 days','departure_gate','Gate 3',
    'evidence_exception_reason','Equipment lifecycle fixture has no photo upload'));
select gate_lifecycle_qa.assert_true('three collected, two stay active and each collected asset has eight physical days',
  count(*)=5 and count(collected_at)=3 and count(off_hired_at)=3 and count(off_hire_effective_at)=3
  and count(*) filter (where collected_at is not null and physical_days=8)=3
  and count(*) filter (where collected_at is null and off_hired_at is null)=2)
from public.op_equipment_lifecycle where project_id='ee730000-0000-4000-8000-000000000001';

do $$
declare wrong_visit uuid;
begin
  begin
    wrong_visit := public.write_gate_equipment(
      'ee730000-0000-4000-8000-000000000001','record_gate_arrival',jsonb_build_object(
        'load_id','ee770000-0000-4000-8000-000000000004','vehicle_plate','ZZ26 QCC','gate','Gate 2',
        'asset_ids',jsonb_build_array((select id from gate_lifecycle_qa.records where kind='asset5')),
        'evidence_exception_reason','Equipment lifecycle fixture has no photo upload'));
    perform public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','record_gate_departure',jsonb_build_object('visit_id',wrong_visit,'evidence_exception_reason','Equipment lifecycle fixture has no photo upload'));
    perform gate_lifecycle_qa.assert_true('different actual asset is flagged and scheduled asset stays on site',
      (select collection_mismatch and collected_at is not null from public.op_equipment_lifecycle where reference='EQA-5')
      and (select collection_visit_id is null and collected_at is null from public.op_equipment_lifecycle where reference='EQA-4'));
    raise sqlstate 'P0009';
  exception when sqlstate 'P0009' then null;
  end;
end
$$;

insert into gate_lifecycle_qa.records values ('unexpected',public.write_gate_equipment(
  'ee730000-0000-4000-8000-000000000001','record_gate_arrival',
  jsonb_build_object('purpose','material-delivery','vehicle_plate','ZZ26 QDD','gate','Gate 2','notes','Original unexpected visit','evidence_exception_reason','Equipment lifecycle fixture has no photo upload')));
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','record_gate_departure',
  jsonb_build_object('visit_id',(select id from gate_lifecycle_qa.records where kind='unexpected')));
select public.write_gate_equipment('ee730000-0000-4000-8000-000000000001','match_visit_loads',
  jsonb_build_object('visit_id',(select id from gate_lifecycle_qa.records where kind='unexpected'),'load_ids',jsonb_build_array('ee770000-0000-4000-8000-000000000005')));
select gate_lifecycle_qa.assert_true('historical post-entry match keeps original unexpected visit and notes',
  (select load_id is null and notes='Original unexpected visit' and departed_at is not null and
    exists(select 1 from public.op_visit_loads link where link.project_id=visit.project_id and link.visit_id=visit.id)
    from public.op_visits visit where id=(select id from gate_lifecycle_qa.records where kind='unexpected')));

select set_config('request.jwt.claim.sub','ee710000-0000-4000-8000-000000000004',true);
select gate_lifecycle_qa.assert_true('five rate modes use contract terms and only remaining two estimates are active',
  count(*)=5 and count(*) filter (where estimate_open)=2
  and sum(estimated_pence) filter (where not estimate_open)=700
  and sum(estimated_pence) filter (where estimate_open)=2150)
from public.op_equipment_hire_estimates where project_id='ee730000-0000-4000-8000-000000000001';

reset role;
select gate_lifecycle_qa.assert_true('writes are audited with their project and actor',
  count(*)=26 and count(actor_user_id)=26)
from public.audit_logs where project_id='ee730000-0000-4000-8000-000000000001'
  and action in ('register_equipment','save_hire_terms','record_gate_arrival','record_gate_departure','off_hire_equipment',
    'confirm_off_hire_effective','schedule_equipment_collection','match_visit_loads');
rollback;
