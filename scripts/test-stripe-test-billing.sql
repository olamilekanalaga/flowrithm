-- Isolated database only. All fixtures and settings in this test roll back.
begin;

create schema flowgrithm_stripe_test;
grant usage on schema flowgrithm_stripe_test to authenticated, service_role;
create function flowgrithm_stripe_test.require(p_ok boolean, p_check text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'Stripe test billing check failed: %', p_check; end if;
end;
$$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values
  ('bc000000-0000-4000-8000-000000000001', 'stripe-admin@example.test', now(), '{"full_name":"Test Admin"}'),
  ('bc000000-0000-4000-8000-000000000002', 'stripe-worker@example.test', now(), '{"full_name":"Test Worker"}');

insert into public.companies (id, name, registration_number, contact_name, contact_email, status)
values ('bc100000-0000-4000-8000-000000000001', 'Isolated Billing Test Ltd', 'STRP0001', 'Test Admin', 'stripe-admin@example.test', 'approved');
insert into public.company_memberships (company_id, user_id, role, status)
values ('bc100000-0000-4000-8000-000000000001', 'bc000000-0000-4000-8000-000000000001', 'company_admin', 'approved');
insert into public.projects (id, company_id, name, location)
values ('bc200000-0000-4000-8000-000000000001', 'bc100000-0000-4000-8000-000000000001', 'Stripe Test Site', 'Isolated');

set local role authenticated;
set local request.jwt.claim.sub = 'bc000000-0000-4000-8000-000000000001';
do $$
begin
  begin
    perform public.prepare_stripe_test_checkout('bc100000-0000-4000-8000-000000000001', null,
      'ai_package', 'bc300000-0000-4000-8000-000000000001', 'price_testPackage');
    raise exception 'Stripe must be disabled by default.';
  exception when sqlstate '55000' then null;
  end;
end;
$$;
reset role;
update private.siteflow_settings set stripe_test_billing_enabled = true where id;

set local role authenticated;
set local request.jwt.claim.sub = 'bc000000-0000-4000-8000-000000000002';
do $$
begin
  begin
    perform public.prepare_stripe_test_checkout('bc100000-0000-4000-8000-000000000001', null,
      'ai_package', 'bc300000-0000-4000-8000-000000000001', 'price_testPackage');
    raise exception 'A worker cannot create a checkout.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.apply_stripe_test_billing_event('{}');
    raise exception 'A worker cannot apply a payment.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local request.jwt.claim.sub = 'bc000000-0000-4000-8000-000000000001';
select set_config('flowgrithm.stripe_test.package', public.prepare_stripe_test_checkout(
  'bc100000-0000-4000-8000-000000000001', null, 'ai_package',
  'bc300000-0000-4000-8000-000000000001', 'price_testPackage'
)->>'id', true);
select set_config('flowgrithm.stripe_test.core', public.prepare_stripe_test_checkout(
  'bc100000-0000-4000-8000-000000000001', 'bc200000-0000-4000-8000-000000000001', 'core',
  'bc300000-0000-4000-8000-000000000002', 'price_testCore'
)->>'id', true);
select flowgrithm_stripe_test.require(
  current_setting('flowgrithm.stripe_test.core') = (public.prepare_stripe_test_checkout(
    'bc100000-0000-4000-8000-000000000001', 'bc200000-0000-4000-8000-000000000001', 'core',
    'bc300000-0000-4000-8000-000000000003', 'price_testCore'
  )->>'id'), 'same site cannot open two pending Core checkouts'
);
reset role;
select flowgrithm_stripe_test.require(
  not exists (select 1 from public.subscriptions where project_id = 'bc200000-0000-4000-8000-000000000001'),
  'preparing checkout does not activate Core'
);

set local role service_role;
select flowgrithm_stripe_test.require(public.bind_stripe_test_checkout(
  current_setting('flowgrithm.stripe_test.package')::uuid, 'cs_test_Package'
), 'binds package Checkout');
select flowgrithm_stripe_test.require(public.bind_stripe_test_checkout(
  current_setting('flowgrithm.stripe_test.core')::uuid, 'cs_test_CoreSite'
), 'binds Core Checkout');
select flowgrithm_stripe_test.require(not public.bind_stripe_test_checkout(
  current_setting('flowgrithm.stripe_test.core')::uuid, 'cs_test_Other'
), 'cannot reassign a bound checkout');

do $$
declare
  package jsonb := jsonb_build_object('kind', 'package_paid', 'event_id', 'evt_packagePaid',
    'occurred_at', now(), 'intent_id', current_setting('flowgrithm.stripe_test.package'),
    'session_id', 'cs_test_Package', 'payment_id', 'pi_paidPackage', 'amount_minor', 2500, 'currency', 'gbp');
  paid jsonb := jsonb_build_object('kind', 'core_paid', 'event_id', 'evt_corePaid',
    'occurred_at', now(), 'intent_id', current_setting('flowgrithm.stripe_test.core'),
    'subscription_id', 'sub_paidCore', 'customer_id', 'cus_paidCore', 'invoice_id', 'in_paidCore',
    'price_id', 'price_testCore', 'amount_minor', 2500, 'currency', 'gbp',
    'period_start', now() - interval '1 day', 'period_end', now() + interval '29 days');
begin
  begin
    perform public.apply_stripe_test_billing_event(package || '{"amount_minor":1}');
    raise exception 'Invalid amount must not credit wallet.';
  exception when invalid_parameter_value then null;
  end;
  perform flowgrithm_stripe_test.require(public.apply_stripe_test_billing_event(paid), 'paid Core invoice recorded');
  perform flowgrithm_stripe_test.require(not public.apply_stripe_test_billing_event(paid), 'Core event replay ignored');
  perform flowgrithm_stripe_test.require(public.apply_stripe_test_billing_event(paid || '{
    "kind":"core_failed","event_id":"evt_lateCoreFailure"
  }'), 'late failed attempt retained without regressing the paid invoice');
  perform flowgrithm_stripe_test.require(public.apply_stripe_test_billing_event(package), 'paid one-time package recorded');
  perform flowgrithm_stripe_test.require(not public.apply_stripe_test_billing_event(package), 'package event replay ignored');
  perform flowgrithm_stripe_test.require(not public.apply_stripe_test_billing_event(package || '{"event_id":"evt_repeatedPackage"}'),
    'distinct event for same package credits only once');
end;
$$;
reset role;

select flowgrithm_stripe_test.require(
  (select count(*) = 1 and sum(balance_credit_micros) = 2500000000
    from private.ai_wallet_entries where company_id = 'bc100000-0000-4000-8000-000000000001' and entry_type = 'purchase'),
  'one verified GBP 25 purchase adds exactly 2,500 credits'
);
select flowgrithm_stripe_test.require(
  (select provider = 'stripe_test' and status = 'active' and amount_minor = 2500 from public.subscriptions
    where project_id = 'bc200000-0000-4000-8000-000000000001'), 'Core is active independently of the AI package and late failures'
);
select flowgrithm_stripe_test.require(
  (select count(*) = 4 from public.subscription_billing_records
    where company_id = 'bc100000-0000-4000-8000-000000000001' and provider = 'stripe_test'),
  'invoice, successful payments and failed attempt are auditable'
);

set local role service_role;
select set_config('flowgrithm.stripe_test.renewal', jsonb_build_object(
  'kind', 'core_failed', 'event_id', 'evt_renewalFailed', 'occurred_at', now() + interval '1 minute',
  'intent_id', current_setting('flowgrithm.stripe_test.core'), 'subscription_id', 'sub_paidCore',
  'customer_id', 'cus_paidCore', 'invoice_id', 'in_renewCore', 'price_id', 'price_testCore',
  'amount_minor', 2500, 'currency', 'gbp', 'period_start', now() + interval '29 days',
  'period_end', now() + interval '59 days'
)::text, true);
select flowgrithm_stripe_test.require(
  public.apply_stripe_test_billing_event(current_setting('flowgrithm.stripe_test.renewal')::jsonb),
  'verified renewal failure applies'
);
reset role;
select flowgrithm_stripe_test.require(
  (select status = 'past_due' from public.subscriptions where project_id = 'bc200000-0000-4000-8000-000000000001'),
  'a failed renewal marks Core past due'
);
set local role service_role;
select flowgrithm_stripe_test.require(public.apply_stripe_test_billing_event(
  current_setting('flowgrithm.stripe_test.renewal')::jsonb
    || jsonb_build_object('kind', 'core_paid', 'event_id', 'evt_renewalPaid', 'occurred_at', now() + interval '2 minutes')
), 'verified payment recovers the renewal');
reset role;
select flowgrithm_stripe_test.require(
  (select status = 'active' and current_period_end = now() + interval '59 days' from public.subscriptions
     where project_id = 'bc200000-0000-4000-8000-000000000001'), 'renewal extends the active Core period'
);

set local role service_role;
select flowgrithm_stripe_test.require(public.apply_stripe_test_billing_event(jsonb_build_object(
  'kind', 'core_cancelled', 'event_id', 'evt_testCoreCancelled', 'occurred_at', now(),
  'intent_id', current_setting('flowgrithm.stripe_test.core'), 'subscription_id', 'sub_paidCore', 'customer_id', 'cus_paidCore'
)), 'verified Core cancellation applies');
reset role;

select flowgrithm_stripe_test.require(
  (select status = 'cancelled' from public.subscriptions
    where project_id = 'bc200000-0000-4000-8000-000000000001'), 'Core cancellation updates only the site subscription'
);
select flowgrithm_stripe_test.require(
  (select count(*) = 1 from private.ai_wallet_entries
    where company_id = 'bc100000-0000-4000-8000-000000000001' and entry_type = 'purchase'),
  'Core cancellation never changes the financial wallet ledger'
);
select flowgrithm_stripe_test.require(
  not exists (select 1 from private.website_email_outbox as email
    where email.payload->>'company_id' = 'bc100000-0000-4000-8000-000000000001'),
  'Stripe test events never stage a real subscription email'
);
rollback;
