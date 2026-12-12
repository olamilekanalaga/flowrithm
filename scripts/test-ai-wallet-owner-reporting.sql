-- Run against migrated, isolated PostgreSQL. Fixture data is rolled back.
begin;

insert into auth.users (id, email, email_confirmed_at) values
  ('2b010000-0000-4000-8000-000000000001', 'owner-wallet@example.test', now()),
  ('2b010000-0000-4000-8000-000000000002', 'tenant-wallet@example.test', now());
insert into private.platform_role_assignments (user_id, role)
values ('2b010000-0000-4000-8000-000000000001', 'platform_owner');

insert into public.companies (id, name, registration_number, contact_name, contact_email, status) values
  ('2b020000-0000-4000-8000-000000000001', 'Owner reporting paid fixture', 'AIOWNER0001', 'Fixture', 'paid@example.test', 'approved'),
  ('2b020000-0000-4000-8000-000000000002', 'Owner reporting promotional fixture', 'AIOWNER0002', 'Fixture', 'promo@example.test', 'approved');
insert into public.company_memberships (company_id, user_id, role, status) values
  ('2b020000-0000-4000-8000-000000000001', '2b010000-0000-4000-8000-000000000002', 'company_admin', 'approved');

select private.credit_ai_wallet_purchase(
 '2b020000-0000-4000-8000-000000000001', '2b010000-0000-4000-8000-000000000002',
 (private.ai_wallet_rate(statement_timestamp())).id, 2500, 'fixture-owner-reporting-paid'
);
set local role authenticated;
set local request.jwt.claim.sub = '2b010000-0000-4000-8000-000000000001';
select public.grant_ai_wallet_promotion(
  '2b020000-0000-4000-8000-000000000002', 5000000,
  '2b030000-0000-4000-8000-000000000001', 'Test promotion'
);
reset role;

insert into private.ai_usage_messages (
  id, company_id, actor_role, pool_id, idempotency_key, started_at, completed_at, intent_category, outcome,
  wallet_rate_id, wallet_models, wallet_max_provider_gbp_micros, wallet_reserved_gbp_micros,
  wallet_reserved_credit_micros, wallet_provider_gbp_micros, wallet_charged_gbp_micros,
  wallet_charged_credit_micros, wallet_reconciliation_gbp_micros, wallet_ending_available_credit_micros, wallet_expires_at
)
select x.message_id, p.company_id, 'company_admin', p.id, gen_random_uuid(), now() - interval '1 minute', now(), 'example_usage', 'answered',
  (private.ai_wallet_rate(statement_timestamp())).id, array['fictional-model'], 100000, 200000, 20000000,
  x.cost, x.charge, x.charge * 100, x.delta, (select b.balance from private.ai_wallet_balance(p.id) b) - x.charge * 100, now() + interval '5 minutes'
from (values
  ('2b020000-0000-4000-8000-000000000001'::uuid, '2b040000-0000-4000-8000-000000000001'::uuid, 10000, 20000, 0),
  ('2b020000-0000-4000-8000-000000000002'::uuid, '2b040000-0000-4000-8000-000000000002'::uuid, 20000, 40000, 1000)
) x(company_id, message_id, cost, charge, delta)
join private.ai_usage_pools p on p.company_id = x.company_id and p.billing_scheme = 'wallet';

insert into private.ai_wallet_entries (
  pool_id, company_id, message_id, rate_id, entry_type, balance_credit_micros, amount_gbp_micros
)
select m.pool_id, m.company_id, m.id, m.wallet_rate_id, 'consumption', -m.wallet_charged_credit_micros, m.wallet_charged_gbp_micros
from private.ai_usage_messages m where m.id in (
  '2b040000-0000-4000-8000-000000000001', '2b040000-0000-4000-8000-000000000002'
);

insert into private.ai_provider_requests (
  message_id, idempotency_key, provider, model, purpose, started_at, completed_at, outcome, provider_request_id,
  actual_cost_micros, actual_currency, reconciled_at
) values (
  '2b040000-0000-4000-8000-000000000001', '2b050000-0000-4000-8000-000000000001',
  'fictional', 'fictional-model', 'response', now() - interval '1 minute', now(), 'success',
  'never-return-this-provider-reference', 9000, 'gbp', now()
), (
  '2b040000-0000-4000-8000-000000000002', '2b050000-0000-4000-8000-000000000002',
  'fictional', 'fictional-model', 'response', now() - interval '1 minute', now(), 'success',
  'foreign-currency-unconverted', 19000, 'usd', now()
);

set local role authenticated;
set local request.jwt.claim.sub = '2b010000-0000-4000-8000-000000000001';
do $$
declare
  total jsonb := public.platform_ai_wallet_summary();
  paid jsonb := public.platform_ai_wallet_summary('2b020000-0000-4000-8000-000000000001');
  yesterday date := (now() at time zone 'UTC')::date - 1;
begin
  assert total->>'top_up_cash_gbp_micros' = '25000000', 'Top-ups must remain cash funding';
  assert total->>'promotional_credit_micros' = '5000000', 'Promotional credits must have a separate total';
  assert total->>'customer_charge_gbp_micros' = '60000', 'Usage value must come from settlements';
  assert total->>'list_contribution_gbp_micros' = '30000', 'List contribution must use the standard cost of settled usage';
  assert total->>'reconciled_provider_cost_gbp_micros' = '9000' and total->>'reconciled_requests' = '1',
    'Foreign actual amounts cannot be silently combined with GBP reconciliation';
  assert total->>'gross_margin_bps' is null, 'Mixed funding does not prove an attributable gross margin';
  assert paid->>'gross_margin_bps' = '5000' and paid->>'gross_contribution_gbp_micros' = '10000',
    'A paid 2p charge and 1p standard cost imply a 50 percent contribution margin';
  assert jsonb_array_length(paid->'companies') = 1
    and paid->'companies'->0->>'company_id' = '2b020000-0000-4000-8000-000000000001',
    'Company selection must constrain the report';
  assert total::text not like '%never-return-this-provider-reference%', 'Provider identifiers are private';
  assert public.platform_ai_wallet_summary(null, yesterday, yesterday)->>'settled_requests' = '0',
    'Reporting dates must bound the settlements';
  assert not exists (
    select 1 from jsonb_array_elements(paid->'forecast_history') f where (f->>'complete')::boolean
  ), 'A new wallet does not have established forecast history';
end
$$;

set local request.jwt.claim.sub = '2b010000-0000-4000-8000-000000000002';
do $$
begin
  begin
    perform public.platform_ai_wallet_summary();
    raise exception 'Tenant administrator could inspect platform wallet reporting';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.platform_ai_wallet_summary('2b020000-0000-4000-8000-000000000002');
    raise exception 'Tenant administrator could inspect another wallet';
  exception when insufficient_privilege then null;
  end;
end
$$;
rollback;
