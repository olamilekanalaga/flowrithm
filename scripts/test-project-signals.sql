\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email, email_confirmed_at, is_anonymous, raw_user_meta_data)
values
 ('aa000000-0000-4000-8000-000000000001','alpha-admin@example.test',now(),false,'{"full_name":"Alpha Admin"}'),
 ('aa000000-0000-4000-8000-000000000002','alpha-worker@example.test',now(),false,'{"full_name":"Alpha Worker"}'),
 ('aa000000-0000-4000-8000-000000000003','alpha-finance@example.test',now(),false,'{"full_name":"Alpha Finance"}'),
 ('aa000000-0000-4000-8000-000000000004','owner@example.test',now(),false,'{"full_name":"Platform Owner"}'),
 ('aa000000-0000-4000-8000-000000000005','unconfirmed@example.test',null,false,'{"full_name":"Pending Account"}'),
 ('aa000000-0000-4000-8000-000000000006','anonymous@example.test',now(),true,'{"full_name":"Anonymous Account"}'),
 ('aa000000-0000-4000-8000-000000000007','alpha-applicant@example.test',now(),false,'{"full_name":"Scope Applicant"}');

insert into public.companies(id, name, registration_number, contact_name, contact_email, status, created_by)
values
 ('bb000000-0000-4000-8000-000000000001','Alpha Test Ltd','TES00001','Alpha Admin','alpha-admin@example.test','approved','aa000000-0000-4000-8000-000000000001'),
 ('bb000000-0000-4000-8000-000000000002','Beta Test Ltd','TES00002','Beta Admin','beta-admin@example.test','approved','aa000000-0000-4000-8000-000000000004');

insert into public.company_memberships(company_id,user_id,role,status)
values (
 'bb000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000001','company_admin','approved'
);

insert into public.projects(id, company_id, name, location)
values
 ('cc000000-0000-4000-8000-000000000001','bb000000-0000-4000-8000-000000000001','Alpha Active','Alpha'),
 ('cc000000-0000-4000-8000-000000000002','bb000000-0000-4000-8000-000000000001','Alpha Expired','Alpha'),
 ('cc000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000002','Beta Active','Beta');

insert into public.project_memberships(project_id,user_id,role,status)
values
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000002','traffic_marshal','approved'),
 ('cc000000-0000-4000-8000-000000000002','aa000000-0000-4000-8000-000000000002','traffic_marshal','approved'),
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000003','finance','approved'),
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000004','site_manager','approved'),
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000005','site_manager','approved'),
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000006','site_manager','approved');

insert into private.platform_role_assignments(user_id,role)
values ('aa000000-0000-4000-8000-000000000004','platform_owner');

insert into public.subscriptions(company_id,project_id,status,current_period_start,current_period_end)
values
 ('bb000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','cancelling',now()-interval '1 day',now()+interval '28 days'),
 ('bb000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000002','active',now()-interval '31 days',now()-interval '1 second'),
 ('bb000000-0000-4000-8000-000000000002','cc000000-0000-4000-8000-000000000003','active',now()-interval '1 day',now()+interval '28 days');

insert into auth.users (id,email,email_confirmed_at,is_anonymous,raw_user_meta_data) values
 ('aa000000-0000-4000-8000-000000000008','alpha-supervisor@example.test',now(),false,'{"full_name":"Alpha Supervisor"}');
insert into public.project_memberships(project_id,user_id,role,status) values
 ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000008','supervisor','approved');

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
insert into public.op_suppliers(id,project_id,name) values
 ('dd000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','Signal supplier'),
 ('dd000000-0000-4000-8000-000000000002','cc000000-0000-4000-8000-000000000003','Other project supplier');
insert into public.op_orders(id,project_id,supplier_id,reference) values
 ('ee000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','dd000000-0000-4000-8000-000000000001','PO-SIG'),
 ('ee000000-0000-4000-8000-000000000002','cc000000-0000-4000-8000-000000000003','dd000000-0000-4000-8000-000000000002','PO-OTHER');
insert into public.op_order_items(id,project_id,order_id,material,quantity,unit,unit_rate_pence) values
 ('ff000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','ee000000-0000-4000-8000-000000000001','6F5',100,'tonnes',2300),
 ('ff000000-0000-4000-8000-000000000002','cc000000-0000-4000-8000-000000000003','ee000000-0000-4000-8000-000000000002','6F5',100,'tonnes',4300);

insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,scheduled_date) values
 ('de000000-0000-4000-8000-000000000001','cc000000-0000-4000-8000-000000000001','ee000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-000000000001',
 'LOAD-SIG','PO-SIG','Signal supplier','6F5','tonnes',20,(now() at time zone 'UTC')::date - 1),
 ('de000000-0000-4000-8000-000000000002','cc000000-0000-4000-8000-000000000003','ee000000-0000-4000-8000-000000000002','ff000000-0000-4000-8000-000000000002',
 'LOAD-OTHER','PO-OTHER','Other supplier','6F5','tonnes',20,(now() at time zone 'UTC')::date - 1);

set local role authenticated;
do $$
begin
  assert (select count(*) from public.project_operational_notices where kind = 'routing_missing') = 1, 'administrator sees one draft alert for a missing route in their project';
end;
$$;
select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select count(*) from public.project_revisions) = 0, 'marshal has no draft or other project pulse';
  assert (select count(*) from public.project_operational_notices) = 0, 'marshal cannot see draft schedule notices';
  assert (select count(*) from public.project_overdue_deliveries('cc000000-0000-4000-8000-000000000001')) = 0, 'draft not overdue at gate';
  assert not has_table_privilege(current_user,'public.project_revisions','INSERT'), 'direct revision injection denied';
  assert not has_table_privilege(current_user,'public.project_visitor_visits','UPDATE'), 'direct visitor changes denied';
end;
$$;
select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','approve_load',
  '{"load_id":"de000000-0000-4000-8000-000000000001","gate":"Gate 1","unloading_location":"Zone B","marshal_instructions":"Call supervisor","expected_routing_version":0,"confirmed":true}');
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','revise_load_routing',
  '{"load_id":"de000000-0000-4000-8000-000000000001","gate":"Gate 1","unloading_location":"Zone C","marshal_instructions":"Call supervisor","expected_routing_version":1,"confirmed":true}');

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select revision from public.project_revisions where audience = 'gate') = 2, 'published and changed routing increment the same revision';
  assert (select count(*) from public.project_operational_notices where kind in ('delivery_published','routing_changed')) = 2, 'marshal sees approved instructions changes';
  assert (select count(*) from public.project_operational_notices where kind in ('delivery_scheduled','routing_missing')) = 0, 'draft alerts remain scoped after publication';
  assert (select count(*) from public.project_overdue_deliveries('cc000000-0000-4000-8000-000000000001')) = 1, 'past approved date-only load without actual is overdue';
  assert (select count(*) from public.project_overdue_deliveries('cc000000-0000-4000-8000-000000000003')) = 0, 'cross-project overdue denied';
  assert (
    select total from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'overdue_delivery'
  ) = 1, 'approved overdue reminder count';
  assert not has_table_privilege(current_user,'public.project_operational_notices','INSERT'), 'direct notice injection denied';
end;
$$;

-- Link the approved load and record two unexpected visit directions.
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"load_id":"de000000-0000-4000-8000-000000000001","vehicle_plate":"AB26 CDE", "evidence_exception_reason":"Fictional reminder fixture without a camera"}');
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"vehicle_plate":"AB26 CDF", "evidence_exception_reason":"Fictional reminder fixture without a camera","direction":"inbound","gate":"Gate 1"}');
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_arrival',
  '{"vehicle_plate":"AB26 CDG", "evidence_exception_reason":"Fictional reminder fixture without a camera","direction":"outbound","gate":"Gate 1"}');
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_departure',
  jsonb_build_object('visit_id',(select id from public.op_visits where vehicle_plate='AB26 CDF')));

do $$
begin
  assert (select count(*) from public.project_overdue_deliveries('cc000000-0000-4000-8000-000000000001')) = 0, 'actual arrival clears current overdue list';
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'overdue_delivery'
  ), 'actual arrival clears overdue reminder';
  assert (select count(*) from public.project_operational_notices where kind = 'unexpected_in') = 1, 'independent unexpected inbound';
  assert (select count(*) from public.project_operational_notices where kind = 'unexpected_out') = 1, 'ordinary departure never creates a second unexpected outbound notice';
end;
$$;

select public.record_project_visitor('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000001','arrival','Visitor Example','Example organisation','Site visit','Authorised host','AB26 cdz');
select public.record_project_visitor('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000001','arrival','Visitor Example','Example organisation','Site visit','Authorised host','AB26 cdz');
select public.record_project_visitor('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000001','departure');
select public.record_project_visitor('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000001','departure');
do $$
begin
  assert (select count(*) from public.project_visitor_visits where departed_at is not null
    and person_visiting = 'Authorised host' and vehicle_registration = 'AB26 CDZ') = 1,
    'visitor check in / out idempotent with normalised optional details';
  assert (select count(*) from public.op_visits) = 3, 'visitor register never mixes into the vehicle register';
  assert (select revision from public.project_revisions where audience='visitors') = 2, 'exactly one signal per visitor arrival or departure';
  assert (select revision from public.project_revisions where audience='gate') = 6, 'visitor events never change gate revision';
  begin
    perform public.record_project_visitor('cc000000-0000-4000-8000-000000000002','ac000000-0000-4000-8000-000000000002','arrival','Visitor Example',null,'Site visit');
    assert false, 'readable expired project should reject visitor writes';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000008',true);
do $$
begin
  assert (select count(*) from public.project_visitor_visits) = 1, 'supervisor can read project register';
  begin
    perform public.record_project_visitor('cc000000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000003','arrival','Visitor Example',null,'Site visit');
    assert false, 'supervisor visitor writes denied';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000003',true);
do $$
begin
  assert (select count(*) from public.project_visitor_visits) = 0, 'finance cannot view visitor details';
  assert (select count(*) from public.project_revisions where audience = 'visitors') = 0, 'finance cannot view visitor pulse';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
do $$
begin
  assert (select count(*) from public.audit_logs where action in ('visitor_arrival','visitor_departure') and details = '{}'::jsonb
    and actor_user_id = 'aa000000-0000-4000-8000-000000000002') = 2, 'exact audit events without visitor fields';
end;
$$;
select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000004',true);
do $$
begin
  assert (select count(*) from public.project_visitor_visits) = 0, 'platform owner cannot read visitor details';
  assert (select count(*) from public.project_revisions) = 0, 'platform owner cannot see customer revision feed';
end;
$$;
select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','register_equipment',
  '{"reference":"E-SIGNALS","equipment_name":"Test roller","hired":true}');

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_arrival',
  jsonb_build_object('vehicle_plate','AB26 CDH', 'evidence_exception_reason','Fictional hire fixture without a camera','purpose','plant-delivery','gate','Gate 1',
    'asset_ids',jsonb_build_array((select id from public.op_equipment_assets where reference='E-SIGNALS'))));
do $$
begin
  assert (select revision from public.project_revisions where audience='equipment') = 2, 'registration and delivery increment equipment revision';
  assert (select count(*) from public.op_equipment_hires) = 0, 'marshal cannot read hire terms';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000003',true);
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','save_hire_terms',
  jsonb_build_object('asset_id',(select id from public.op_equipment_assets where reference='E-SIGNALS'),
    'rate_period','day','rate_pence',25000,'billing_ends_on','off_hire'));
do $$
begin
  assert (select revision from public.project_revisions where audience='equipment') = 2, 'commercial hire terms do not enter nonfinancial feed';
  assert (select count(*) from public.op_equipment_hires where rate_pence=25000) = 1, 'financial action recorded legitimately';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','off_hire_equipment',
  jsonb_build_object('asset_id',(select id from public.op_equipment_assets where reference='E-SIGNALS')));
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_effective_off_hire' and total = 1
  ), 'requested off-hire waits for confirmation';
end;
$$;
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','confirm_off_hire_effective',
  jsonb_build_object('asset_id',(select id from public.op_equipment_assets where reference='E-SIGNALS')));
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_collection' and total = 1
  ), 'confirmed off-hire waits for collection';
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_effective_off_hire'
  ), 'equipment does not receive the same reminder twice';
end;
$$;

select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','schedule_equipment_collection',
  jsonb_build_object('asset_id',(select id from public.op_equipment_assets where reference='E-SIGNALS'),
    'expected_collection_date',(now() at time zone 'UTC')::date + 1));
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'collection_tomorrow' and total = 1
  ), 'scheduled collection appears by expected date';
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_collection'
  ), 'dated collection reminder replaces the undated one';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_arrival',
  jsonb_build_object('vehicle_plate','AB26 CDJ', 'evidence_exception_reason','Fictional hire fixture without a camera','purpose','plant-collection','gate','Gate 1',
    'asset_ids',jsonb_build_array((select id from public.op_equipment_assets where reference='E-SIGNALS'))));
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','record_gate_departure',
  jsonb_build_object('visit_id',(select id from public.op_visits where vehicle_plate='AB26 CDJ'),
    'evidence_exception_reason','Fictional collection fixture without a camera'));
do $$
begin
  assert (select count(*) from public.project_operational_notices where kind in
    ('hire_registered','equipment_movement','off_hire_requested','off_hire_effective','equipment_collection_scheduled','equipment_collected')) = 7,
    'operational hire lifecycle notices visible without commercial terms';
  assert (select count(*) from public.op_equipment_hires) = 0, 'marshal cannot see rate after finance records it';
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind like 'awaiting_%off_hire' or kind in ('awaiting_collection','collection_tomorrow')
  ), 'departure of linked collection clears equipment reminders';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000008',true);
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_receipt' and total = 1
  ), 'site team sees arrived material awaiting receipt approval';
end;
$$;
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','record_receipt',
  jsonb_build_object('visit_id',(select id from public.op_visits where vehicle_plate='AB26 CDE'),
    'reference','RECEIPT-SIG','delivered_quantity',20,'accepted_quantity',20,'rejected_quantity',0));

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000003',true);
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'awaiting_invoice' and total = 1
  ), 'finance sees accepted goods awaiting invoice';
end;
$$;
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','record_invoice',
  jsonb_build_object('receipt_id',(select id from public.op_receipts where reference='RECEIPT-SIG'),
    'reference','INVOICE-SIG','invoice_date',current_date,'quantity',22,'unit_rate_pence',2300));
do $$
begin
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind in ('awaiting_invoice','invoice_payment_due')
  ), 'unresolved invoice does not count as missing or payable';
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'invoice_exception' and total = 1
  ), 'invoice exception remains until reviewed';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind in ('awaiting_invoice','invoice_exception','invoice_payment_due','awaiting_receipt')
  ), 'Gate cannot see finance or receipt approval reminders';
end;
$$;

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000003',true);
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','resolve_invoice',
  jsonb_build_object('invoice_id',(select id from public.op_invoices where reference='INVOICE-SIG'),
    'decision','supplier_credit','credit_pence',4600,'details','Quantity corrected'));
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'invoice_payment_due' and total = 1
  ), 'reconciliation moves invoice to payment reminder';
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'invoice_exception'
  ), 'reconciliation clears invoice exception reminder';
end;
$$;

reset role;
select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000001',true);
insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,unit,quantity,scheduled_date) values
 ('de000000-0000-4000-8000-000000000003','cc000000-0000-4000-8000-000000000001','ee000000-0000-4000-8000-000000000001','ff000000-0000-4000-8000-000000000001',
 'LOAD-SIG-2','PO-SIG','Signal supplier','6F5','tonnes',20,(now() at time zone 'UTC')::date + 1);

set local role authenticated;
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'routing_tomorrow' and total = 1
  ), 'site management sees tomorrow’s load awaiting routing';
end;
$$;
select public.record_project_operation('cc000000-0000-4000-8000-000000000001','approve_load',
  '{"load_id":"de000000-0000-4000-8000-000000000003","gate":"Gate 1","unloading_location":"Zone C","marshal_instructions":"Call supervisor","expected_routing_version":0,"confirmed":true}');

select set_config('request.jwt.claim.sub','aa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'expected_tomorrow' and total = 1
  ), 'gate only sees published schedule for tomorrow';
end;
$$;
select public.write_gate_equipment('cc000000-0000-4000-8000-000000000001','match_visit_loads',
  jsonb_build_object('visit_id',(select id from public.op_visits where vehicle_plate='AB26 CDE'),
    'load_ids',jsonb_build_array('de000000-0000-4000-8000-000000000003')));
do $$
begin
  assert not exists (
    select 1 from public.project_reminder_counts('cc000000-0000-4000-8000-000000000001')
    where kind = 'expected_tomorrow'
  ), 'secondary line assigned to a visit clears its reminder';
end;
$$;

rollback;
