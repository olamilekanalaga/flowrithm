begin;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
values
 ('fa000000-0000-4000-8000-000000000001','ledger-finance@example.test',now(),'{"full_name":"Ledger Finance"}'),
 ('fa000000-0000-4000-8000-000000000002','ledger-gate@example.test',now(),'{"full_name":"Ledger Gate"}'),
 ('fa000000-0000-4000-8000-000000000003','ledger-commercial@example.test',now(),'{"full_name":"Ledger Commercial"}'),
 ('fa000000-0000-4000-8000-000000000004','ledger-owner@example.test',now(),'{"full_name":"Ledger Owner"}');

insert into public.companies(id,name,registration_number,contact_name,contact_email,status)
values ('fb000000-0000-4000-8000-000000000001','Ledger Civils','LDG00401','Ledger Contact','ledger-finance@example.test','approved');
insert into public.projects(id,company_id,name,location)
values
 ('fc000000-0000-4000-8000-000000000001','fb000000-0000-4000-8000-000000000001','Ledger Works','Ledger'),
 ('fc000000-0000-4000-8000-000000000002','fb000000-0000-4000-8000-000000000001','Other Works','Ledger');
insert into public.project_memberships(project_id,user_id,role,status)
values
 ('fc000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000001','finance','approved'),
 ('fc000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000002','traffic_marshal','approved'),
 ('fc000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000003','commercial','approved'),
 ('fc000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000004','finance','approved');
insert into private.platform_role_assignments(user_id,role)
values ('fa000000-0000-4000-8000-000000000004','platform_owner');
insert into public.subscriptions(company_id,project_id,status,provider,current_period_start,current_period_end)
select company_id,id,'active','demo',now()-interval '10 days',now()+interval '20 days' from public.projects
where id in ('fc000000-0000-4000-8000-000000000001','fc000000-0000-4000-8000-000000000002');

insert into public.op_suppliers(id,project_id,name)
values ('fd000000-0000-4000-8000-000000000001','fc000000-0000-4000-8000-000000000001','Fenwick Aggregates');
insert into public.op_orders(id,project_id,supplier_id,reference)
values ('fd000000-0000-4000-8000-000000000002','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000001','PO-1042');
insert into public.op_order_items(id,project_id,order_id,material,quantity,unit,unit_rate_pence)
values ('fd000000-0000-4000-8000-000000000003','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','6F5',100,'t',2500);
insert into public.op_loads(id,project_id,order_id,item_id,reference,order_reference,supplier_name,material,
 unit,quantity,scheduled_date,gate,unloading_location,marshal_instructions,approved_at)
values
 ('fd000000-0000-4000-8000-000000000004','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','L-01','PO-1042','Fenwick Aggregates','6F5','t',20,current_date,'Gate 1','Zone B','Direct to Zone B',now()),
 ('fd000000-0000-4000-8000-000000000005','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','L-02','PO-1042','Fenwick Aggregates','6F5','t',5,current_date,'Gate 1','Zone B','Direct to Zone B',now());
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000002',true);
select set_config('flowgrithm.gate_evidence_reason','Fictional finance source without a camera',true);
insert into public.op_visits(id,project_id,load_id,vehicle_plate,purpose,gate)
values
 ('fd000000-0000-4000-8000-000000000006','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000004','AB26 CDE','material-delivery','Gate 1'),
 ('fd000000-0000-4000-8000-000000000007','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000005','AB26 CDF','material-delivery','Gate 1');
select set_config('request.jwt.claim.sub','',true);
select set_config('flowgrithm.gate_evidence_reason','',true);
insert into public.op_receipts(id,project_id,order_id,item_id,load_id,visit_id,reference,scheduled_quantity,delivered_quantity,
 accepted_quantity,rejected_quantity,exception_note)
values
 ('fd000000-0000-4000-8000-000000000008','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','fd000000-0000-4000-8000-000000000004','fd000000-0000-4000-8000-000000000006','GR-0291',20,18,18,0,'Two tonnes short'),
 ('fd000000-0000-4000-8000-000000000009','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','fd000000-0000-4000-8000-000000000005','fd000000-0000-4000-8000-000000000007','GR-0292',5,5,5,0,'');
insert into public.op_invoices(id,project_id,order_id,item_id,receipt_id,reference,invoice_date,quantity,
 unit_rate_pence,accepted_quantity,ordered_unit_rate_pence)
values ('fd000000-0000-4000-8000-000000000010','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','fd000000-0000-4000-8000-000000000008','INV-2081',current_date-2,20,2500,18,2500);

set local role authenticated;
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000001',true);
do $$
declare
  target uuid := 'fc000000-0000-4000-8000-000000000001';
  invoice uuid := 'fd000000-0000-4000-8000-000000000010';
  figures record;
begin
  assert (select count(*) from public.finance_project_directory()) = 1, 'only assigned project in directory';
  assert (select can_record_payment from public.finance_project_directory()), 'writable for Finance';
  assert (select count(*) from public.finance_invoice_balances('fc000000-0000-4000-8000-000000000002',invoice)) = 0, 'invoice scope';
  select * into strict figures from public.finance_cost_breakdown(target);
  assert figures.ordered_pence = '250000', 'one order counted once across two receipts';
  assert figures.received_pence = '57500', 'sum both accepted receipts at order rate';
  assert figures.invoiced_pence = '50000' and figures.outstanding_pence = '50000', 'gross open invoice';
  assert figures.discrepancy_pence = '5000' and figures.open_discrepancies = 1, '£50 overcharge';
  begin
    perform public.record_invoice_payment(target,invoice,gen_random_uuid(),100,current_date-1,'unresolved');
    raise exception 'unresolved invoice accepted payment';
  exception when invalid_parameter_value then null; end;
  perform public.record_project_operation(target,'resolve_invoice',
    jsonb_build_object('invoice_id',invoice,'decision','supplier_credit','credit_pence',5000,'details','Credit confirmed'));
end;
$$;

do $$
declare
  target uuid := 'fc000000-0000-4000-8000-000000000001';
  invoice uuid := 'fd000000-0000-4000-8000-000000000010';
  token uuid := gen_random_uuid();
  payment uuid;
  figures record;
begin
  payment := public.record_invoice_payment(target,invoice,token,10000,current_date-1,'bank-001');
  assert payment = public.record_invoice_payment(target,invoice,token,10000,current_date-1,'bank-001'), 'identical retry returns same payment';
  begin
    perform public.record_invoice_payment(target,invoice,token,10001,current_date-1,'bank-001');
    raise exception 'retry silently overwrote existing payment';
  exception when unique_violation then null; end;
  assert (select count(*) from public.op_invoice_payments where invoice_id = invoice) = 1, 'one append';
  begin
    perform public.record_invoice_payment(target,invoice,gen_random_uuid(),35001,current_date-1,'overpaid');
    raise exception 'overpayment was accepted';
  exception when invalid_parameter_value then null; end;
  select * into strict figures from public.finance_cost_breakdown(target);
  assert figures.paid_pence = '10000' and figures.outstanding_pence = '35000'
    and figures.discrepancy_pence = '0' and figures.open_discrepancies = 0, 'credit and partial payment reflected; discrepancy closed';
  assert (select outstanding_pence from public.finance_invoice_balances(target,invoice)) = '35000', 'invoice balance agrees with project total';
  assert not has_table_privilege(current_user,'public.op_invoice_payments','INSERT,UPDATE,DELETE'), 'append only by authorised RPC';
end;
$$;

select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select count(*) from public.finance_project_directory()) = 0, 'Gate cannot view finance projects';
  assert (select count(*) from public.finance_cost_breakdown()) = 0, 'Gate cannot view finance figures';
  assert (select count(*) from public.op_invoice_payments) = 0, 'Gate cannot view invoice payments';
  begin
    perform public.record_invoice_payment('fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000010',
      gen_random_uuid(),100,current_date-1,'Gate');
    raise exception 'Gate user recorded payment';
  exception when insufficient_privilege then null; end;
end;
$$;

select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000003',true);
do $$
begin
  assert (select count(*) from public.op_invoice_payments) = 1, 'commercial can view payments';
  assert not (select can_record_payment from public.finance_project_directory()), 'commercial payment access read-only';
end;
$$;

select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000004',true);
do $$
begin
  assert (select count(*) from public.finance_cost_breakdown()) = 0, 'platform owner excluded even with project membership';
  assert (select count(*) from public.op_invoice_payments) = 0, 'platform owner cannot see vendor payments';
end;
$$;

reset role;
select set_config('request.jwt.claim.sub','',true);
do $$
begin
  assert (select count(*) from public.audit_logs where action = 'invoice_payment_recorded'
    and actor_user_id = 'fa000000-0000-4000-8000-000000000001') = 1, 'payment created one actor-attributed audit event';
end;
$$;
update public.subscriptions set current_period_end=now()-interval '1 second'
where project_id='fc000000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000001',true);
do $$
begin
  assert (select count(*) from public.op_invoice_payments) = 1, 'expired access retains ledger history';
  assert not (select can_record_payment from public.finance_project_directory()), 'expired access does not permit recording';
  begin
    perform public.record_invoice_payment('fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000010',
      gen_random_uuid(),100,current_date-1,'Expired');
    raise exception 'expired project accepted payment';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
