-- Privileged isolated PostgreSQL test. All fixtures and writes are rolled back.
begin;
create schema bulk_test;
grant usage on schema bulk_test to authenticated;
create function bulk_test.assert(p_name text, p_success boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if p_success is distinct from true then raise exception 'Bulk routing regression: %', p_name; end if;
  raise notice 'PASS: %', p_name;
end;
$$;
create function bulk_test.identity(p_actor uuid)
returns void language sql set search_path = '' as $$
  select set_config('request.jwt.claim.sub',p_actor::text,true);
$$;
create function bulk_test.plan(p_load uuid,p_quantity numeric,p_location text,p_mode text default 'flexible',p_priority integer default null)
returns jsonb language sql set search_path = '' as $$
  select jsonb_build_object('load_id',p_load,'quantity',p_quantity,'gate','Gate 1','location',p_location,
    'instructions','Direct the vehicle to ' || p_location,'mode',p_mode,'priority',p_priority);
$$;
create table bulk_test.records (id text primary key,val uuid not null);
grant select,insert on bulk_test.records to authenticated;

insert into auth.users(id,email,email_confirmed_at,is_anonymous,aud,role) values
('bd100000-0000-4000-8000-000000000001','manager-bulk@example.test',now(),false,'authenticated','authenticated'),
('bd100000-0000-4000-8000-000000000002','marshal-bulk@example.test',now(),false,'authenticated','authenticated'),
('bd100000-0000-4000-8000-000000000003','outside-bulk@example.test',now(),false,'authenticated','authenticated');
insert into public.companies(id,name,registration_number,contact_name,contact_email,status,created_by,approved_by,approved_at)
values ('bd200000-0000-4000-8000-000000000001','Bulk test company','BD100001','Test contact','manager-bulk@example.test','approved',
  'bd100000-0000-4000-8000-000000000001','bd100000-0000-4000-8000-000000000001',now());
insert into public.projects(id,company_id,name,location,status,created_by)
values ('bd300000-0000-4000-8000-000000000001','bd200000-0000-4000-8000-000000000001','Bulk Project','Test location','active',
  'bd100000-0000-4000-8000-000000000001');
insert into public.subscriptions(company_id,project_id,status,provider,provider_customer_id,provider_subscription_id,current_period_start,current_period_end,amount_minor,currency)
values ('bd200000-0000-4000-8000-000000000001','bd300000-0000-4000-8000-000000000001','active','stripe','bulk_customer','bulk_subscription',
  now()-interval '1 day',now()+interval '30 days',5000,'gbp');
insert into public.project_memberships(project_id,user_id,role,status,approved_by,approved_at)
values
('bd300000-0000-4000-8000-000000000001','bd100000-0000-4000-8000-000000000001','site_manager','approved','bd100000-0000-4000-8000-000000000001',now()),
('bd300000-0000-4000-8000-000000000001','bd100000-0000-4000-8000-000000000002','traffic_marshal','approved','bd100000-0000-4000-8000-000000000001',now());
insert into public.op_suppliers(id,project_id,name)
values ('bd400000-0000-4000-8000-000000000001','bd300000-0000-4000-8000-000000000001','Bulk supplier');
insert into public.op_orders(id,project_id,supplier_id,reference)
values ('bd500000-0000-4000-8000-000000000001','bd300000-0000-4000-8000-000000000001','bd400000-0000-4000-8000-000000000001','BD-001');
insert into public.op_order_items(id,project_id,order_id,material,specification,quantity,unit,unit_rate_pence)
values
('bd600000-0000-4000-8000-000000000001','bd300000-0000-4000-8000-000000000001','bd500000-0000-4000-8000-000000000001','6F5','Clause 613',50,'t',880),
('bd600000-0000-4000-8000-000000000002','bd300000-0000-4000-8000-000000000001','bd500000-0000-4000-8000-000000000001','6F5','Delivery count',2,'loads',2500);
insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,
  scheduled_date,gate,unloading_location,marshal_instructions)
select id,'bd300000-0000-4000-8000-000000000001','bd500000-0000-4000-8000-000000000001',item,reference,
  'BD-001','Bulk supplier','6F5',unit,quantity,current_date+1,'Legacy draft gate','Legacy draft location','Legacy draft instructions'
from (values
('bd700000-0000-4000-8000-000000000001'::uuid,'bd600000-0000-4000-8000-000000000001'::uuid,'BD-L01','t',25.5),
('bd700000-0000-4000-8000-000000000002','bd600000-0000-4000-8000-000000000002','BD-L02','loads',1),
('bd700000-0000-4000-8000-000000000003','bd600000-0000-4000-8000-000000000002','BD-L03','loads',1)
) load(id,item,reference,unit,quantity);

set local role authenticated;
select bulk_test.identity('bd100000-0000-4000-8000-000000000001');
do $$
declare project uuid := 'bd300000-0000-4000-8000-000000000001';
declare first_load uuid := 'bd700000-0000-4000-8000-000000000001';
declare plans jsonb := jsonb_build_array(
  bulk_test.plan(first_load,10.25,'Zone A','sequential',1),
  bulk_test.plan(first_load,14,'Zone B','sequential',2),
  bulk_test.plan('bd700000-0000-4000-8000-000000000002',1,'Zone A'),
  bulk_test.plan('bd700000-0000-4000-8000-000000000003',1,'Zone C'));
begin
  begin
    perform public.publish_bulk_routing_batch(project,0,false,plans);
    raise exception 'Unconfirmed batch accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.publish_bulk_routing_batch(project,0,true,
      jsonb_build_array(bulk_test.plan(first_load,30,'Zone A')));
    raise exception 'Overallocated batch accepted';
  exception when invalid_parameter_value then null;
  end;
  perform bulk_test.assert('Failed publish did not change the version', public.bulk_routing_workspace(project)->>'version' = '0');
  perform bulk_test.assert('Mixed units published as independent groups', public.publish_bulk_routing_batch(project,0,true,plans)->>'version' = '1');
  perform bulk_test.assert('Decimal remainder and partial reminder', public.bulk_routing_workspace(project)->'reminders'->>'partial' = '1');
  perform bulk_test.assert('Fully allocated lines leave the missing-routing reminder', (select total = 1 from public.project_reminder_counts(project)
    where kind='routing_tomorrow'));
  perform bulk_test.assert('Unit-specific schedule contexts', (select count(distinct schedule->>'context_key') from
    jsonb_array_elements(public.bulk_routing_workspace(project)->'schedules') schedule) = 2);
  begin
    perform public.publish_bulk_routing_batch(project,0,true,plans);
    raise exception 'Stale publication accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.record_project_operation(project,'approve_load',
      jsonb_build_object('load_id',first_load,'confirmed',true,'expected_routing_version',0,'gate','Gate 1',
        'unloading_location','Zone C','marshal_instructions','Direct to Zone C'));
    raise exception 'Parallel individual instructions accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

insert into bulk_test.records
select location,id from public.op_bulk_routing_portions
where load_id = 'bd700000-0000-4000-8000-000000000001';
select bulk_test.identity('bd100000-0000-4000-8000-000000000003');
select bulk_test.assert('Unassigned user can see neither workspace nor gate schedule',
  public.bulk_routing_workspace('bd300000-0000-4000-8000-000000000001') is null
  and not exists (select 1 from public.op_gate_schedulable_loads));

select bulk_test.identity('bd100000-0000-4000-8000-000000000002');
select bulk_test.assert('Gate projection publishes three loads and masks the legacy draft',
  (select count(*) from public.op_gate_schedulable_loads where gate is null and unloading_location is null and marshal_instructions is null) = 3
  and not exists(select 1 from public.op_loads));
select bulk_test.assert('Gate cannot read raw manager allocations', not exists(select 1 from public.op_bulk_routing_portions));
insert into bulk_test.records
values ('tonne_visit',public.write_gate_equipment('bd300000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"load_id":"bd700000-0000-4000-8000-000000000001","vehicle_plate":"AB26 BUL","gate":"Gate 1","evidence_exception_reason":"Fictional bulk fixture without a camera"}'::jsonb)),
('count_visit',public.write_gate_equipment('bd300000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"load_id":"bd700000-0000-4000-8000-000000000002","vehicle_plate":"AB26 CNT","gate":"Gate 1","evidence_exception_reason":"Fictional bulk fixture without a camera"}'::jsonb)),
('historical_visit',public.write_gate_equipment('bd300000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"load_id":"bd700000-0000-4000-8000-000000000003","vehicle_plate":"AB26 HST","gate":"Gate 1","evidence_exception_reason":"Fictional bulk fixture without a camera"}'::jsonb));

do $$
declare project uuid := 'bd300000-0000-4000-8000-000000000001';
declare tonne_visit uuid := (select val from bulk_test.records where id='tonne_visit');
declare count_visit uuid := (select val from bulk_test.records where id='count_visit');
declare route_a uuid := (select val from bulk_test.records where id='Zone A');
declare route_b uuid := (select val from bulk_test.records where id='Zone B');
declare route_loads uuid := (select portion_id from public.gate_bulk_allocation_options(project,count_visit));
declare request_id uuid := gen_random_uuid();
begin
  perform bulk_test.assert('Gate shows only matched confirmed choices',
    (select count(*) from public.gate_bulk_allocation_options(project,tonne_visit)) = 2);
  perform bulk_test.assert('Wrong sequence does not debit',
    public.record_gate_bulk_allocation_use(project,tonne_visit,gen_random_uuid(),route_b,5,'t','Zone B')->>'result'='sequence_pending');
  perform bulk_test.assert('Wrong unit does not debit',
    public.record_gate_bulk_allocation_use(project,tonne_visit,gen_random_uuid(),route_a,1,'kg','Zone A')->>'result'='incompatible_unit');
  perform bulk_test.assert('Wrong physical unloading location is recorded without a debit',
    public.record_gate_bulk_allocation_use(project,tonne_visit,gen_random_uuid(),route_a,1,'t','Zone Z')->>'result'='location_differs');
  perform bulk_test.assert('Missing quantity is recorded without inventing a load',
    public.record_gate_bulk_allocation_use(project,tonne_visit,gen_random_uuid(),route_a,null,null,'Zone A')->>'result'='unmeasured');
  perform bulk_test.assert('Excess is limited to selected portion',
    (public.record_gate_bulk_allocation_use(project,tonne_visit,request_id,route_a,11,'t','Zone A')->>'consumed')::numeric=10.25);
  perform bulk_test.assert('Identical retry returns the original debit',
    (public.record_gate_bulk_allocation_use(project,tonne_visit,request_id,route_a,11,'t','Zone A')->>'consumed')::numeric=10.25);
  perform bulk_test.assert('Resubmission does not duplicate recorded quantity',
    public.record_gate_bulk_allocation_use(project,tonne_visit,gen_random_uuid(),route_a,6,'t','Zone A')->>'result'='measurement_already_recorded');
  perform bulk_test.assert('Second confirmed allocation available after first is used',
    (select sequence_ready and remaining_quantity=14 from public.gate_bulk_allocation_options(project,tonne_visit) where portion_id=route_b));
  perform bulk_test.assert('Wrong-visit route never debits that allocation',
    public.record_gate_bulk_allocation_use(project,count_visit,gen_random_uuid(),route_b,1,'loads','Zone B')->>'result'='no_confirmed_allocation');
  perform bulk_test.assert('One explicitly counted vehicle debits one scheduled load',
    (public.record_gate_bulk_allocation_use(project,count_visit,gen_random_uuid(),route_loads,null,null,'Zone A',true)->>'consumed')::numeric=1);
  perform bulk_test.assert('One vehicle can only be counted once',
    public.record_gate_bulk_allocation_use(project,count_visit,gen_random_uuid(),route_loads,null,null,'Zone A',true)->>'result'='vehicle_count_already_recorded');
end;
$$;

select bulk_test.identity('bd100000-0000-4000-8000-000000000001');
do $$
declare project uuid := 'bd300000-0000-4000-8000-000000000001';
declare replaced uuid := (select val from bulk_test.records where id='Zone A');
declare unused_replaced uuid := (select id from public.op_bulk_routing_portions where location='Zone C');
begin
  perform bulk_test.assert('Excess and unexpected allocation reminders are part of the scoped workspace',
    public.bulk_routing_workspace(project)->'reminders'->>'excess'='1'
    and public.bulk_routing_workspace(project)->'reminders'->>'unallocated_actuals'='1');
  perform bulk_test.assert('Closing a used portion creates a new version',
    public.publish_bulk_routing_batch(project,1,true,'[]',array[replaced,unused_replaced])->>'version'='2');
  perform bulk_test.assert('Historical authorization and actual remain',
    exists (select 1 from public.op_bulk_routing_portions where id=replaced and replaced_in_batch_id is not null)
    and (select sum(consumed_quantity) from public.op_bulk_routing_uses where portion_id=replaced)=10.25);
  perform bulk_test.assert('Spent quantity remains reserved after revision',
    (select (schedule->>'available')::numeric=1.25
      from jsonb_array_elements(public.bulk_routing_workspace(project)->'schedules') schedule
      where schedule->>'reference'='BD-L01'));
end;
$$;

reset role;
update public.project_memberships set role='supervisor' where user_id='bd100000-0000-4000-8000-000000000001';
set local role authenticated;
select bulk_test.assert('A later close of an unused route cannot invalidate a matched source visit for receiving',
  public.record_project_operation('bd300000-0000-4000-8000-000000000001','record_receipt',jsonb_build_object(
    'visit_id',(select val from bulk_test.records where id='historical_visit'),
    'load_id','bd700000-0000-4000-8000-000000000003','reference','BULK-RECEIPT',
    'delivered_quantity',1,'accepted_quantity',1,'rejected_quantity',0)) is not null);
rollback;
