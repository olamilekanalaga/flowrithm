-- Run after the migrations using a privileged local test connection.
-- psql -X -v ON_ERROR_STOP=1 -f scripts/test-access-control.sql
-- Fixtures, test helpers and application changes are rolled back together.
begin;

create schema siteflow_access_test;
create table siteflow_access_test.results (test_case text primary key);
create table siteflow_access_test.operation_records (kind text primary key, record_id uuid not null);
create table siteflow_access_test.invitation_fixtures (kind text primary key, invitation_id uuid not null, token text not null);
grant usage on schema siteflow_access_test to authenticated, anon;
grant insert on siteflow_access_test.results to authenticated, anon;
grant select, insert on siteflow_access_test.operation_records to authenticated;
grant select, insert on siteflow_access_test.invitation_fixtures to authenticated;
grant select on siteflow_access_test.invitation_fixtures to anon;

create function siteflow_access_test.check_access(test_case text, passed boolean)
returns void language plpgsql set search_path = '' as $$
begin
  if passed is distinct from true then
    raise exception 'Access regression failed: %', test_case;
  end if;
  insert into siteflow_access_test.results values (test_case);
  raise notice 'PASS: %', test_case;
end
$$;

create function siteflow_access_test.expect_denied(test_case text, test_statement text)
returns void language plpgsql set search_path = '' as $$
begin
  begin
    execute test_statement;
  exception when insufficient_privilege then
    perform siteflow_access_test.check_access(test_case, true);
    return;
  end;
  perform siteflow_access_test.check_access(test_case, false);
end
$$;

-- Simulate the authenticated database session that PostgREST establishes.
create function siteflow_access_test.set_identity(actor uuid, email text default null)
returns void language plpgsql set search_path = '' as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(actor::text, ''), true);
  perform set_config('request.jwt.claim.role', current_user, true);
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object(
    'sub', actor, 'role', current_user, 'email', email, 'is_anonymous', false
  ))::text, true);
end
$$;

grant execute on function siteflow_access_test.check_access(text, boolean),
  siteflow_access_test.expect_denied(text, text), siteflow_access_test.set_identity(uuid, text)
  to authenticated, anon;

insert into auth.users (id, email, email_confirmed_at, is_anonymous, aud, role)
select id, email, now(), false, 'authenticated', 'authenticated'
from (values
  ('ac100000-0000-4000-8000-000000000001'::uuid, 'acl-manager@example.test'),
  ('ac100000-0000-4000-8000-000000000002'::uuid, 'acl-procurement@example.test'),
  ('ac100000-0000-4000-8000-000000000003'::uuid, 'acl-foreign@example.test'),
  ('ac100000-0000-4000-8000-000000000004'::uuid, 'acl-pending@example.test'),
  ('ac100000-0000-4000-8000-000000000005'::uuid, 'acl-revoked@example.test'),
  ('ac100000-0000-4000-8000-000000000006'::uuid, 'acl-owner@example.test'),
  ('ac100000-0000-4000-8000-000000000007'::uuid, 'acl-site-manager@example.test'),
  ('ac100000-0000-4000-8000-000000000008'::uuid, 'acl-applicant@example.test'),
  ('ac100000-0000-4000-8000-000000000009'::uuid, 'acl-rejected@example.test'),
  ('ac100000-0000-4000-8000-000000000010'::uuid, 'acl-marshal@example.test'),
  ('ac100000-0000-4000-8000-000000000011'::uuid, 'acl-supervisor@example.test'),
  ('ac100000-0000-4000-8000-000000000012'::uuid, 'acl-finance@example.test'),
  ('ac100000-0000-4000-8000-000000000013'::uuid, 'acl-registrant@example.test')
) as fixtures(id, email);

insert into private.platform_role_assignments (user_id, role)
values ('ac100000-0000-4000-8000-000000000006', 'platform_owner');

insert into public.companies (id, name, registration_number, contact_name, contact_email, status, created_by, approved_by, approved_at)
values
  ('ac200000-0000-4000-8000-000000000001', 'ACL Fictional North Ltd', 'AC900001', 'Fictional North Manager', 'acl-manager@example.test', 'approved', 'ac100000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000006', now()),
  ('ac200000-0000-4000-8000-000000000002', 'ACL Fictional West Ltd', 'AC900002', 'Fictional West Manager', 'acl-foreign@example.test', 'approved', 'ac100000-0000-4000-8000-000000000003', 'ac100000-0000-4000-8000-000000000006', now());

insert into public.company_memberships (company_id, user_id, role, status, approved_by, approved_at)
values
  ('ac200000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000001', 'company_admin', 'approved', 'ac100000-0000-4000-8000-000000000006', now()),
  ('ac200000-0000-4000-8000-000000000002', 'ac100000-0000-4000-8000-000000000003', 'company_admin', 'approved', 'ac100000-0000-4000-8000-000000000006', now());

insert into public.projects (id, company_id, name, location, status, created_by)
values
  ('ac300000-0000-4000-8000-000000000001', 'ac200000-0000-4000-8000-000000000001', 'ACL Assigned', 'Fictional North', 'active', 'ac100000-0000-4000-8000-000000000001'),
  ('ac300000-0000-4000-8000-000000000002', 'ac200000-0000-4000-8000-000000000001', 'ACL Unassigned', 'Fictional North', 'active', 'ac100000-0000-4000-8000-000000000001'),
  ('ac300000-0000-4000-8000-000000000003', 'ac200000-0000-4000-8000-000000000002', 'ACL Foreign', 'Fictional West', 'active', 'ac100000-0000-4000-8000-000000000003'),
  ('ac300000-0000-4000-8000-000000000004', 'ac200000-0000-4000-8000-000000000001', 'ACL Expired', 'Fictional North', 'active', 'ac100000-0000-4000-8000-000000000001');

insert into public.project_memberships (project_id, user_id, role, status, approved_by, approved_at)
values
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000002', 'procurement', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000004', 'ac100000-0000-4000-8000-000000000002', 'procurement', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000004', 'procurement', 'pending', null, null),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000005', 'procurement', 'revoked', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000006', 'procurement', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000007', 'site_manager', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000010', 'traffic_marshal', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000011', 'supervisor', 'approved', 'ac100000-0000-4000-8000-000000000001', now()),
  ('ac300000-0000-4000-8000-000000000001', 'ac100000-0000-4000-8000-000000000012', 'finance', 'approved', 'ac100000-0000-4000-8000-000000000001', now());

insert into public.subscriptions (company_id, project_id, status, provider, provider_customer_id, provider_subscription_id, current_period_start, current_period_end, amount_minor, currency)
select company_id, id, 'active'::public.subscription_status, 'stripe', 'test_acl_' || company_id::text, 'test_acl_' || id::text,
       case when id = 'ac300000-0000-4000-8000-000000000004' then now() - interval '32 days' else now() - interval '1 day' end,
       case when id = 'ac300000-0000-4000-8000-000000000004' then now() - interval '2 days' else now() + interval '29 days' end,
       5000, 'gbp'
from public.projects
where id in (
  'ac300000-0000-4000-8000-000000000001', 'ac300000-0000-4000-8000-000000000002',
  'ac300000-0000-4000-8000-000000000003', 'ac300000-0000-4000-8000-000000000004'
);

insert into public.notifications (id, recipient_user_id, company_id, project_id, scope, type, title, body)
values
  ('ac600000-0000-4000-8000-000000000001', null, null, null, 'platform', 'acl_test', 'Fictional platform notification', 'Fictional platform message.'),
  ('ac600000-0000-4000-8000-000000000002', 'ac100000-0000-4000-8000-000000000002', 'ac200000-0000-4000-8000-000000000001',
    'ac300000-0000-4000-8000-000000000001', 'personal', 'acl_test', 'Fictional employee notification', 'Fictional employee message.');

insert into public.op_suppliers (id, project_id, name)
values
  ('ac400000-0000-4000-8000-000000000001', 'ac300000-0000-4000-8000-000000000001', 'ACL Assigned Supplier'),
  ('ac400000-0000-4000-8000-000000000002', 'ac300000-0000-4000-8000-000000000002', 'ACL Unassigned Supplier'),
  ('ac400000-0000-4000-8000-000000000003', 'ac300000-0000-4000-8000-000000000003', 'ACL Foreign Supplier'),
  ('ac400000-0000-4000-8000-000000000004', 'ac300000-0000-4000-8000-000000000004', 'ACL Historic Supplier');

insert into public.op_orders (id, project_id, supplier_id, reference)
values
  ('ac500000-0000-4000-8000-000000000001', 'ac300000-0000-4000-8000-000000000001', 'ac400000-0000-4000-8000-000000000001', 'ACL-ASSIGNED'),
  ('ac500000-0000-4000-8000-000000000002', 'ac300000-0000-4000-8000-000000000002', 'ac400000-0000-4000-8000-000000000002', 'ACL-UNASSIGNED'),
  ('ac500000-0000-4000-8000-000000000003', 'ac300000-0000-4000-8000-000000000003', 'ac400000-0000-4000-8000-000000000003', 'ACL-FOREIGN'),
  ('ac500000-0000-4000-8000-000000000004', 'ac300000-0000-4000-8000-000000000004', 'ac400000-0000-4000-8000-000000000004', 'ACL-HISTORIC');

set local role anon;
select siteflow_access_test.set_identity(null);
select siteflow_access_test.expect_denied('Anonymous users cannot select operational orders', $$
  select id from public.op_orders where id = 'ac500000-0000-4000-8000-000000000001'
$$);

reset role;
set local role authenticated;
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000002', 'acl-procurement@example.test');
select siteflow_access_test.check_access('Approved procurement can read an assigned project order', exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000001'
));
select siteflow_access_test.check_access('Same-company project without an assignment is hidden', not exists (
  select 1 from public.projects where id = 'ac300000-0000-4000-8000-000000000002'
) and not exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000002'
));
select siteflow_access_test.check_access('Foreign company project and orders are hidden', not exists (
  select 1 from public.projects where id = 'ac300000-0000-4000-8000-000000000003'
) and not exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000003'
));
select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'create_supplier', '{"name":"ACL Authorized Supplier"}');
select siteflow_access_test.check_access('Approved procurement can write through the project operation RPC', exists (
  select 1 from public.op_suppliers where project_id = 'ac300000-0000-4000-8000-000000000001' and name = 'ACL Authorized Supplier'
));
select siteflow_access_test.expect_denied('Authenticated users cannot write directly to operational tables', $$
  insert into public.op_suppliers (project_id, name) values ('ac300000-0000-4000-8000-000000000001', 'ACL Direct Supplier')
$$);
select siteflow_access_test.expect_denied('Approved procurement cannot write an unassigned same-company project', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000002', 'create_supplier', '{"name":"ACL Same Company Denied"}')
$$);
select siteflow_access_test.expect_denied('Approved procurement cannot write a foreign company project', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000003', 'create_supplier', '{"name":"ACL Foreign Company Denied"}')
$$);
select siteflow_access_test.check_access('Expired subscription preserves assigned project order history', exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000004'
));
select siteflow_access_test.expect_denied('Ended subscription period blocks operational writes even with active status', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000004', 'create_supplier', '{"name":"ACL Expired Period Denied"}')
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000004', 'acl-pending@example.test');
select siteflow_access_test.check_access('Pending project membership cannot read operational records', not exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000001'
));
select siteflow_access_test.expect_denied('Pending project membership cannot write operational records', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'create_supplier', '{"name":"ACL Pending Denied"}')
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000005', 'acl-revoked@example.test');
select siteflow_access_test.check_access('Revoked project membership cannot read operational records', not exists (
  select 1 from public.op_orders where id = 'ac500000-0000-4000-8000-000000000001'
));
select siteflow_access_test.expect_denied('Revoked project membership cannot write operational records', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'create_supplier', '{"name":"ACL Revoked Denied"}')
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000006', 'acl-owner@example.test');
select siteflow_access_test.check_access('Platform owner can read company and subscription metadata across tenants', (
  select count(*) from public.companies where id in ('ac200000-0000-4000-8000-000000000001', 'ac200000-0000-4000-8000-000000000002')
) = 2 and (
  select count(*) from public.subscriptions where project_id in (
    'ac300000-0000-4000-8000-000000000001', 'ac300000-0000-4000-8000-000000000002',
    'ac300000-0000-4000-8000-000000000003', 'ac300000-0000-4000-8000-000000000004'
  )
) = 4);
select siteflow_access_test.check_access('Platform owner reads project directory names through the metadata projection only', exists (
  select 1 from public.platform_project_directory() where id = 'ac300000-0000-4000-8000-000000000001' and name = 'ACL Assigned'
) and not exists (
  select 1 from public.projects where id = 'ac300000-0000-4000-8000-000000000001'
));
select siteflow_access_test.check_access('Platform owner identity cannot read operations even with an assigned project role', not exists (
  select 1 from public.op_orders where id in (
    'ac500000-0000-4000-8000-000000000001', 'ac500000-0000-4000-8000-000000000002',
    'ac500000-0000-4000-8000-000000000003', 'ac500000-0000-4000-8000-000000000004'
  )
));
select siteflow_access_test.expect_denied('Platform owner identity cannot write a customer operation', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'create_supplier', '{"name":"ACL Owner Denied"}')
$$);
select siteflow_access_test.check_access('Platform owner sees platform notifications but not a customer personal notification', exists (
  select 1 from public.notifications where id = 'ac600000-0000-4000-8000-000000000001'
) and not exists (
  select 1 from public.notifications where id = 'ac600000-0000-4000-8000-000000000002'
));
select siteflow_access_test.expect_denied('Platform owner cannot update notification rows directly', $$
  update public.notifications set read_at = now() where id = 'ac600000-0000-4000-8000-000000000001'
$$);
select siteflow_access_test.expect_denied('Notification action cannot mark another recipient notification read', $$
  select public.mark_notification_read('ac600000-0000-4000-8000-000000000002')
$$);
select public.mark_notification_read('ac600000-0000-4000-8000-000000000001');
select siteflow_access_test.check_access('Platform owner can mark an authorised platform notification read through the checked RPC', exists (
  select 1 from public.notifications where id = 'ac600000-0000-4000-8000-000000000001' and read_at is not null
));

-- Exercise the ordinary order-to-credit workflow as each approved project role.
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000002', 'acl-procurement@example.test');
insert into siteflow_access_test.operation_records values ('order', public.record_project_operation(
  'ac300000-0000-4000-8000-000000000001', 'create_order',
  '{"supplier_id":"ac400000-0000-4000-8000-000000000001","reference":"ACL-PO-1042","material":"Aggregate","quantity":100,"unit":"t","unit_rate_pence":2500}'
));
insert into siteflow_access_test.operation_records
select 'load', public.record_project_operation(
  'ac300000-0000-4000-8000-000000000001', 'schedule_load', jsonb_build_object(
    'item_id', item.id, 'reference', 'ACL-L-01', 'quantity', 20, 'scheduled_for', now(),
    'gate', 'Fictional Gate A', 'unloading_location', 'Fictional Bay 2',
    'marshal_instructions', 'Direct the vehicle to Fictional Bay 2.'
  )
)
from public.op_order_items as item
where item.order_id = (select record_id from siteflow_access_test.operation_records where kind = 'order');
select siteflow_access_test.check_access('Procurement can schedule a load on the assigned project', exists (
  select 1 from public.op_loads where id = (select record_id from siteflow_access_test.operation_records where kind = 'load') and quantity = 20
));
select siteflow_access_test.expect_denied('Procurement cannot approve its own delivery routing', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'approve_load', jsonb_build_object(
    'load_id', (select record_id from siteflow_access_test.operation_records where kind = 'load')
  ))
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000010', 'acl-marshal@example.test');
select siteflow_access_test.check_access('Traffic marshal cannot read an unapproved delivery load', not exists (
  select 1 from public.op_loads where id = (select record_id from siteflow_access_test.operation_records where kind = 'load')
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000007', 'acl-site-manager@example.test');
select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'approve_load', jsonb_build_object(
  'load_id', (select record_id from siteflow_access_test.operation_records where kind = 'load')
));
select siteflow_access_test.check_access('Site manager can approve routing for the assigned project', exists (
  select 1 from public.op_loads where id = (select record_id from siteflow_access_test.operation_records where kind = 'load')
    and approved_by = 'ac100000-0000-4000-8000-000000000007'
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000010', 'acl-marshal@example.test');
select siteflow_access_test.check_access('Traffic marshal can read the approved load destination', exists (
  select 1 from public.op_loads where id = (select record_id from siteflow_access_test.operation_records where kind = 'load')
    and unloading_location = 'Fictional Bay 2'
));
insert into siteflow_access_test.operation_records values ('visit', public.record_project_operation(
  'ac300000-0000-4000-8000-000000000001', 'record_arrival', jsonb_build_object(
    'load_id', (select record_id from siteflow_access_test.operation_records where kind = 'load'), 'vehicle_plate', 'ZZ26 ACL'
  )
));
select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'record_departure', jsonb_build_object(
  'visit_id', (select record_id from siteflow_access_test.operation_records where kind = 'visit')
));
select siteflow_access_test.check_access('Traffic marshal can record arrival and departure', exists (
  select 1 from public.op_visits where id = (select record_id from siteflow_access_test.operation_records where kind = 'visit')
    and departed_at >= arrived_at and departure_recorded_by = 'ac100000-0000-4000-8000-000000000010'
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000011', 'acl-supervisor@example.test');
insert into siteflow_access_test.operation_records values ('receipt', public.record_project_operation(
  'ac300000-0000-4000-8000-000000000001', 'record_receipt', jsonb_build_object(
    'visit_id', (select record_id from siteflow_access_test.operation_records where kind = 'visit'),
    'reference', 'ACL-GR-0291', 'delivered_quantity', 18, 'accepted_quantity', 18, 'rejected_quantity', 0,
    'exception_note', 'Fictional delivery was two tonnes short.'
  )
));
select siteflow_access_test.check_access('Supervisor can record an accepted receipt and its shortage', exists (
  select 1 from public.op_receipts where id = (select record_id from siteflow_access_test.operation_records where kind = 'receipt')
    and accepted_quantity = 18 and shortage_quantity = 2
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000012', 'acl-finance@example.test');
insert into siteflow_access_test.operation_records values ('invoice', public.record_project_operation(
  'ac300000-0000-4000-8000-000000000001', 'record_invoice', jsonb_build_object(
    'receipt_id', (select record_id from siteflow_access_test.operation_records where kind = 'receipt'),
    'reference', 'ACL-INV-2081', 'invoice_date', current_date, 'quantity', 20, 'unit_rate_pence', 2500
  )
));
select siteflow_access_test.check_access('Finance can record an invoice with the calculated fifty-pound discrepancy', exists (
  select 1 from public.op_invoices where id = (select record_id from siteflow_access_test.operation_records where kind = 'invoice')
    and subtotal_pence = 50000 and accepted_value_pence = 45000 and variance_pence = 5000 and not matched
));
select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'resolve_invoice', jsonb_build_object(
  'invoice_id', (select record_id from siteflow_access_test.operation_records where kind = 'invoice'),
  'decision', 'supplier_credit', 'credit_pence', 5000, 'details', 'Fictional supplier credit confirmed.'
));
select siteflow_access_test.check_access('Finance can resolve the discrepancy with a linked fifty-pound credit', exists (
  select 1 from public.op_invoice_resolutions where invoice_id = (select record_id from siteflow_access_test.operation_records where kind = 'invoice')
    and decision = 'supplier_credit' and credit_pence = 5000 and resolved_by = 'ac100000-0000-4000-8000-000000000012'
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000011', 'acl-supervisor@example.test');
select siteflow_access_test.check_access('Supervisor can read receipts but cannot read finance invoices', exists (
  select 1 from public.op_receipts where id = (select record_id from siteflow_access_test.operation_records where kind = 'receipt')
) and not exists (
  select 1 from public.op_invoices where id = (select record_id from siteflow_access_test.operation_records where kind = 'invoice')
));

-- Invitation codes are generated by the local application and used only inside
-- this transaction. Do not print them as test output.
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000001', 'acl-manager@example.test');
insert into siteflow_access_test.invitation_fixtures
select 'approved', invitation_id, invite_token
from public.create_project_invitation('ac300000-0000-4000-8000-000000000001', 'acl-applicant@example.test', 'procurement');
insert into siteflow_access_test.invitation_fixtures
select 'rejected', invitation_id, invite_token
from public.create_project_invitation('ac300000-0000-4000-8000-000000000001', 'acl-rejected@example.test', 'procurement');
select siteflow_access_test.check_access('Company manager can issue scoped project invitations', (
  select count(*) from public.project_invitations where id in (select invitation_id from siteflow_access_test.invitation_fixtures)
    and project_id = 'ac300000-0000-4000-8000-000000000001'
) = 2);
select siteflow_access_test.expect_denied('Project invitation token hashes are unavailable to reviewers', $$
  select token_hash from public.project_invitations where id in (select invitation_id from siteflow_access_test.invitation_fixtures)
$$);

reset role;
set local role anon;
select siteflow_access_test.set_identity(null);
select siteflow_access_test.check_access('Invitation holder can read the intended project and company names before signing in', exists (
  select 1 from public.resolve_project_invitation((select token from siteflow_access_test.invitation_fixtures where kind = 'approved'))
  where project_name = 'ACL Assigned' and company_name = 'ACL Fictional North Ltd'
));

reset role;
set local role authenticated;
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000008', 'acl-applicant@example.test');
insert into siteflow_access_test.operation_records values ('employee_applicant', public.submit_employee_application(
  (select token from siteflow_access_test.invitation_fixtures where kind = 'approved'), 'procurement'
));
select siteflow_access_test.check_access('Invite application records the requested role without granting access', exists (
  select 1 from public.employee_applications where id = (select record_id from siteflow_access_test.operation_records where kind = 'employee_applicant')
    and requested_role = 'procurement' and status = 'pending'
) and not public.can_read_project('ac300000-0000-4000-8000-000000000001'));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000009', 'acl-rejected@example.test');
insert into siteflow_access_test.operation_records values ('employee_declined', public.submit_employee_application(
  (select token from siteflow_access_test.invitation_fixtures where kind = 'rejected'), 'procurement'
));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000003', 'acl-foreign@example.test');
select siteflow_access_test.expect_denied('A foreign company manager cannot approve a project application', $$
  select public.decide_employee_application((select record_id from siteflow_access_test.operation_records where kind = 'employee_applicant'), 'approve', 'supervisor', null)
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000007', 'acl-site-manager@example.test');
select siteflow_access_test.expect_denied('A site manager cannot issue invitations for an unassigned project', $$
  select public.create_project_invitation('ac300000-0000-4000-8000-000000000002', 'acl-applicant@example.test', 'procurement')
$$);
select siteflow_access_test.expect_denied('A site manager cannot grant site manager authority', $$
  select public.decide_employee_application((select record_id from siteflow_access_test.operation_records where kind = 'employee_applicant'), 'approve', 'site_manager', null)
$$);
select public.decide_employee_application((select record_id from siteflow_access_test.operation_records where kind = 'employee_applicant'), 'approve', 'supervisor', null);
select public.decide_employee_application((select record_id from siteflow_access_test.operation_records where kind = 'employee_declined'), 'reject', null, 'Fictional project assignment not confirmed.');

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000008', 'acl-applicant@example.test');
select siteflow_access_test.check_access('A scoped reviewer can approve a corrected role for the applicant', exists (
  select 1 from public.employee_applications where id = (select record_id from siteflow_access_test.operation_records where kind = 'employee_applicant')
    and status = 'approved' and requested_role = 'procurement' and assigned_role = 'supervisor'
) and public.can_write_project('ac300000-0000-4000-8000-000000000001', array['supervisor']::public.siteflow_role[]));
select siteflow_access_test.expect_denied('An approved applicant cannot act as the requested but unassigned role', $$
  select public.record_project_operation('ac300000-0000-4000-8000-000000000001', 'create_supplier', '{"name":"ACL Wrong Assigned Role"}')
$$);

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000009', 'acl-rejected@example.test');
select siteflow_access_test.check_access('Rejected applicant sees their decision without operational access', exists (
  select 1 from public.employee_applications where id = (select record_id from siteflow_access_test.operation_records where kind = 'employee_declined')
    and status = 'rejected'
) and not public.can_read_project('ac300000-0000-4000-8000-000000000001'));

select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000013', 'acl-registrant@example.test');
insert into siteflow_access_test.operation_records values ('company_application', public.submit_company_registration(
  'ACL Fictional Registration Ltd', 'AC900003', 'Fictional Applicant'
));
select siteflow_access_test.expect_denied('A company applicant cannot approve their own registration', $$
  select public.decide_company_registration((select record_id from siteflow_access_test.operation_records where kind = 'company_application'), 'approve', null)
$$);
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000006', 'acl-owner@example.test');
select public.decide_company_registration((select record_id from siteflow_access_test.operation_records where kind = 'company_application'), 'approve', null);
select siteflow_access_test.set_identity('ac100000-0000-4000-8000-000000000013', 'acl-registrant@example.test');
select siteflow_access_test.check_access('Platform approval grants the applicant company administration only for the registered company', exists (
  select 1 from public.company_memberships as membership
  join public.company_applications as application on application.company_id = membership.company_id
  where application.id = (select record_id from siteflow_access_test.operation_records where kind = 'company_application')
    and application.status = 'approved' and membership.role = 'company_admin' and membership.status = 'approved'
) and not public.can_read_project('ac300000-0000-4000-8000-000000000001'));

reset role;
select count(*) as access_checks_passed from siteflow_access_test.results;
rollback;
