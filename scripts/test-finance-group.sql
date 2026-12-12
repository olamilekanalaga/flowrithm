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
 accepted_quantity,rejected_quantity,exception_note,evidence_reference)
values
 ('fd000000-0000-4000-8000-000000000008','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','fd000000-0000-4000-8000-000000000004','fd000000-0000-4000-8000-000000000006','GR-0291',20,18,18,0,'Two tonnes short','DN-4826'),
 ('fd000000-0000-4000-8000-000000000009','fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000002','fd000000-0000-4000-8000-000000000003','fd000000-0000-4000-8000-000000000005','fd000000-0000-4000-8000-000000000007','GR-0292',5,5,5,0,'','DN-4827');

insert into public.op_equipment_assets(id,project_id,reference,equipment_name,hired,order_id)
values ('fd000000-0000-4000-8000-000000000011','fc000000-0000-4000-8000-000000000001','PL-002','Roller',true,'fd000000-0000-4000-8000-000000000002');
insert into public.op_equipment_hires(project_id,asset_id,rate_period,rate_pence,billing_ends_on,agreed_start_at,usage_unit)
values ('fc000000-0000-4000-8000-000000000001','fd000000-0000-4000-8000-000000000011','usage',2500,'collection',now()-interval '2 days','hours');

set local role authenticated;
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000001',true);
do $$
declare
  target uuid := 'fc000000-0000-4000-8000-000000000001';
  key uuid := gen_random_uuid();
  payment_key uuid := gen_random_uuid();
  doc uuid;
  mismatch uuid;
  figures record;
  lines jsonb := '[
    {"receipt_id":"fd000000-0000-4000-8000-000000000008","quantity":"20","unit_rate_pence":2500},
    {"receipt_id":"fd000000-0000-4000-8000-000000000009","quantity":"5","unit_rate_pence":2500,"asset_id":"fd000000-0000-4000-8000-000000000011"}
  ]';
begin
  assert (select estimate_open and estimated_pence is null from public.op_equipment_hire_estimates), 'usage terms do not invent an amount';
  assert (select count(*) from public.finance_invoice_source_receipts(target)) = 2, 'two approved uninvoiced source records';
  doc := public.record_invoice_document(target,key,'Combined-100',current_date-2,lines);
  assert doc = public.record_invoice_document(target,key,'Combined-100',current_date-2,lines), 'document retry idempotency';
  assert (select count(*) from public.finance_document_lines(target,doc)) = 2, 'both receipt lines grouped';
  assert (
    select supplier_invoice.reference='COMBINED-100' and invoice.reference<>supplier_invoice.reference
      and receipt.evidence_reference='DN-4826' and purchase_order.reference='PO-1042'
    from public.op_invoice_document_lines line
    join public.op_invoice_documents supplier_invoice on (supplier_invoice.project_id,supplier_invoice.id)=(line.project_id,line.document_id)
    join public.op_invoices invoice on (invoice.project_id,invoice.id)=(line.project_id,line.invoice_id)
    join public.op_receipts receipt on (receipt.project_id,receipt.id)=(invoice.project_id,invoice.receipt_id)
    join public.op_orders purchase_order on (purchase_order.project_id,purchase_order.id)=(receipt.project_id,receipt.order_id)
    where line.project_id=target and line.document_id=doc and line.line_number=1
  ), 'the supplier invoice, supplier delivery note and purchase order are distinct source references';
  assert (select count(*) from public.finance_legacy_invoice_balances(target)) = 0, 'document lines not duplicated in legacy balance list';
  assert (select count(*) from public.finance_invoice_source_receipts(target)) = 0, 'invoiced receipts removed from source queue';
  assert (select asset_reference from public.finance_document_lines(target,doc) where line_number = 2) = 'PL-002', 'asset source trace';
  select invoice_id into mismatch from public.finance_document_lines(target,doc) where has_discrepancy;
  assert mismatch is not null, 'distinct line retains mismatch';
  begin
    perform public.record_invoice_document_payment(target,doc,gen_random_uuid(),10000,current_date-1,'hold');
    raise exception 'document payment accepted unresolved line';
  exception when invalid_parameter_value then null; end;
  perform public.record_project_operation(target,'resolve_invoice',
    jsonb_build_object('invoice_id',mismatch,'decision','supplier_credit','credit_pence',5000,'details','Credit confirmed'));
  begin
    perform public.record_invoice_document_payment(target,doc,gen_random_uuid(),57501,current_date-1,'overage');
    raise exception 'document payment accepted overpayment';
  exception when invalid_parameter_value then null; end;
  assert (select count(*) from public.op_invoice_payments) = 0, 'overpayment rolls all payment entries back';
  perform public.record_invoice_document_payment(target,doc,payment_key,50000,current_date-1,'bank-100');
  perform public.record_invoice_document_payment(target,doc,payment_key,50000,current_date-1,'bank-100');
  assert (select count(*) from public.op_invoice_payments) = 2, 'one document payment spans two ledger entries and retry is idempotent';
  assert (select paid_pence from public.finance_document_lines(target,doc) where line_number=1) = '45000', 'first line credited and paid';
  assert (select paid_pence from public.finance_document_lines(target,doc) where line_number=2) = '5000', 'remaining payment allocated to second line';
  select * into strict figures from public.finance_cost_breakdown(target);
  assert figures.ordered_pence = '250000' and figures.received_pence = '57500' and figures.invoiced_pence = '62500', 'gross project figures agree';
  assert figures.paid_pence = '50000' and figures.outstanding_pence = '7500' and figures.open_discrepancies = 0, 'project totals exclude double counted document payments';
  assert (select outstanding_quantity from public.finance_order_balances(target)) = '77000', '77 tonnes outstanding';
  assert (select outstanding_pence from public.finance_order_balances(target)) = '192500', 'remaining order value distinct from invoice balance';
end;
$$;

select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000002',true);
do $$
begin
  assert (select count(*) from public.op_equipment_assets) = 1, 'Gate can see the operational asset';
  assert (select count(*) from public.op_equipment_hire_estimates) = 0, 'Gate cannot see hire terms';
  assert (select count(*) from public.op_invoice_documents) = 0, 'Gate cannot see invoice documents';
  assert (select count(*) from public.op_invoice_document_lines) = 0, 'Gate cannot see invoice lines';
  assert (select count(*) from public.op_invoice_payments) = 0, 'Gate cannot see payment history';
  assert (select count(*) from public.op_supplier_collection_performance) = 0, 'Gate cannot see supplier collection reporting';
end;
$$;
rollback;
