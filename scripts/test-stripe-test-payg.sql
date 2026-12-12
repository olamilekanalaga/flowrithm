-- Isolated database only. All fixtures and settings in this test roll back.
begin;
create schema flowgrithm_stripe_payg_test;
grant usage on schema flowgrithm_stripe_payg_test to authenticated, service_role;
create function flowgrithm_stripe_payg_test.require(p_ok boolean, p_check text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'Stripe test PAYG check failed: %', p_check; end if;
end;
$$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values
  ('bd000000-0000-4000-8000-000000000001', 'payg-test-admin@example.test', now(), '{"full_name":"Test Admin"}'),
  ('bd000000-0000-4000-8000-000000000002', 'payg-test-staff@example.test', now(), '{"full_name":"Test Staff"}');
insert into public.companies (id, name, registration_number, contact_name, contact_email, status)
values ('bd100000-0000-4000-8000-000000000001', 'Isolated Test PAYG Company', 'PAYG0001', 'Test Admin', 'payg-test-admin@example.test', 'approved');
insert into public.company_memberships (company_id, user_id, role, status)
values ('bd100000-0000-4000-8000-000000000001', 'bd000000-0000-4000-8000-000000000001', 'company_admin', 'approved');
update private.siteflow_settings set stripe_test_billing_enabled = true where id;

set local role authenticated;
set local request.jwt.claim.sub = 'bd000000-0000-4000-8000-000000000002';
do $$
begin
  begin
    perform public.prepare_stripe_test_payg('bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 2500, 30, true);
    raise exception 'A staff account cannot approve test billing.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.apply_stripe_test_payg_setup('{}');
    raise exception 'A staff account cannot apply provider events.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claim.sub = 'bd000000-0000-4000-8000-000000000001';
do $$
begin
  begin
    perform public.prepare_stripe_test_payg('bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 2500, 30, false);
    raise exception 'Explicit consent is required.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.prepare_stripe_test_payg('bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 0, 30, true);
    raise exception 'A positive bounded limit is required.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.prepare_stripe_test_payg('bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 2500, 31, true);
    raise exception 'The approved period must match the quoted period.';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
select set_config('flowgrithm.payg_test.first', public.prepare_stripe_test_payg(
  'bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 2500, 30, true
)->>'id', true);
reset role;
select flowgrithm_stripe_payg_test.require(
  (select count(*) = 0 from private.ai_wallet_payg_periods where company_id = 'bd100000-0000-4000-8000-000000000001'),
  'recording consent does not activate billing'
);

set local role service_role;
select flowgrithm_stripe_payg_test.require(public.bind_stripe_test_payg_setup(
  current_setting('flowgrithm.payg_test.first')::uuid, 'cus_testCompany', 'cs_test_PaygFirst'
), 'issued setup is bound to a company customer and Checkout session');
select flowgrithm_stripe_payg_test.require(public.apply_stripe_test_payg_setup(jsonb_build_object(
  'kind', 'expired', 'event_id', 'evt_expiredPayg', 'occurred_at', now(), 'id', current_setting('flowgrithm.payg_test.first'),
  'session_id', 'cs_test_PaygFirst', 'customer_id', 'cus_testCompany'
)), 'an expired checkout permits a fresh setup');
reset role;

set local role authenticated;
select set_config('flowgrithm.payg_test.fresh', public.prepare_stripe_test_payg(
  'bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 5000, 30, true
)->>'id', true);
reset role;

set local role service_role;
select flowgrithm_stripe_payg_test.require(
  public.stripe_test_payg_customer(current_setting('flowgrithm.payg_test.fresh')::uuid) = 'cus_testCompany',
  'setup retry uses the established company Stripe customer'
);
do $$
begin
  begin
    perform public.bind_stripe_test_payg_setup(current_setting('flowgrithm.payg_test.fresh')::uuid, 'cus_wrongCompany', 'cs_test_PaygOther');
    raise exception 'The company customer binding is immutable.';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
select flowgrithm_stripe_payg_test.require(public.bind_stripe_test_payg_setup(
  current_setting('flowgrithm.payg_test.fresh')::uuid, 'cus_testCompany', 'cs_test_PaygFresh'
), 'replacement setup binds successfully');

do $$
declare
  v_event jsonb := jsonb_build_object('kind', 'completed', 'event_id', 'evt_completedPayg',
    'occurred_at', now(), 'id', current_setting('flowgrithm.payg_test.fresh'), 'session_id', 'cs_test_PaygFresh',
    'customer_id', 'cus_testCompany', 'setup_intent_id', 'seti_testCompany', 'payment_method_id', 'pm_testCompany');
begin
  begin
    perform public.apply_stripe_test_payg_setup(v_event || '{"customer_id":"cus_wrongCompany"}');
    raise exception 'An unrelated customer must not activate this wallet.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.apply_stripe_test_payg_setup(v_event - 'payment_method_id');
    raise exception 'A verified payment method is required.';
  exception when invalid_parameter_value then null;
  end;
  perform flowgrithm_stripe_payg_test.require(public.apply_stripe_test_payg_setup(v_event), 'verified setup activates the approved period');
  perform flowgrithm_stripe_payg_test.require(not public.apply_stripe_test_payg_setup(v_event), 'replay cannot activate twice');
end;
$$;
reset role;

select flowgrithm_stripe_payg_test.require(
  (select count(*) = 1 and max(limit_gbp_micros) = 50000000 and max(ends_at - starts_at) = interval '720 hours'
    from private.ai_wallet_payg_periods where company_id = 'bd100000-0000-4000-8000-000000000001'),
  'one PAYG period uses the exact £50 limit and approved duration'
);
select flowgrithm_stripe_payg_test.require(not exists (
  select 1 from public.subscription_billing_records where company_id = 'bd100000-0000-4000-8000-000000000001'
), 'test setup creates no invoice or payment');
set local role authenticated;
do $$
begin
  begin
    perform public.prepare_stripe_test_payg('bd100000-0000-4000-8000-000000000001', gen_random_uuid(), 2500, 30, true);
    raise exception 'The current capped period cannot overlap a replacement.';
  exception when sqlstate '55000' then null;
  end;
end;
$$;
rollback;
