-- Owner-only read model. Wallet funding, usage value, and reconciled spend
-- remain different measures. Financial integers leave PostgREST as text.
create index ai_wallet_owner_entries_date on private.ai_wallet_entries(created_at, company_id)
  where entry_type in ('purchase', 'promotion', 'consumption', 'refund', 'adjustment');

create function private.platform_ai_wallet_summary(p_company_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (statement_timestamp() at time zone 'UTC')::date;
  from_day date := coalesce(p_from, date_trunc('month', today::timestamp)::date);
  through_day date := coalesce(p_to, today);
  period_start timestamptz;
  period_end timestamptz;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform wallet reporting is unavailable.' using errcode = '42501';
  end if;
  if not isfinite(from_day) or not isfinite(through_day) or from_day > through_day or through_day > today then
    raise exception 'Enter a valid wallet reporting date range.' using errcode = '22023';
  end if;
  if p_company_id is not null and not exists (select 1 from public.companies c where c.id = p_company_id) then
    raise exception 'Company not found.' using errcode = '22023';
  end if;
  period_start := from_day::timestamp at time zone 'UTC';
  period_end := (through_day + 1)::timestamp at time zone 'UTC';

  return (
    with wallets as materialized (
      select p.id as pool_id, p.company_id, p.created_at, c.name
      from private.ai_usage_pools p join public.companies c on c.id = p.company_id
      where p.billing_scheme = 'wallet' and (p_company_id is null or p.company_id = p_company_id)
    ), ledger as materialized (
      select l.id, l.company_id, l.message_id, l.entry_type, l.amount_gbp_micros,
        l.balance_credit_micros, l.payg_charged_gbp_micros, l.created_at
      from private.ai_wallet_entries l join wallets w on w.pool_id = l.pool_id
      where l.created_at >= period_start and l.created_at < period_end
        and l.entry_type in ('purchase', 'promotion', 'consumption', 'refund', 'adjustment')
    ), settled as materialized (
      select
        l.id, l.company_id, l.created_at, m.id as message_id, m.intent_category,
        m.wallet_charged_gbp_micros as charge,
        case when m.wallet_payg_period_id is null then m.wallet_charged_gbp_micros else 0 end as prepaid_charge,
        l.payg_charged_gbp_micros as metered_charge,
        m.wallet_provider_gbp_micros as provider_cost,
        m.wallet_reconciliation_gbp_micros as pending_reconciliation,
        case when pc.calls > 0 and pc.calls = pc.reconciled_calls then pc.reconciled_cost
          when pc.calls = 0 and m.wallet_provider_gbp_micros = 0 then 0 end as reconciled_cost,
        exists (
          select 1 from private.ai_wallet_entries prior
          where prior.company_id = l.company_id and prior.created_at <= l.created_at and prior.entry_type = 'purchase'
        ) and not exists (
          select 1 from private.ai_wallet_entries prior
          join private.ai_wallet_rates prior_rate on prior_rate.id = prior.rate_id
          where prior.company_id = l.company_id and prior.created_at <= l.created_at
            and (prior.entry_type in ('promotion', 'refund', 'adjustment')
              or (prior.entry_type = 'purchase' and prior_rate.credits_per_gbp <> settled_rate.credits_per_gbp))
        ) as attributable
      from ledger l
      join private.ai_usage_messages m on (m.id, m.company_id) = (l.message_id, l.company_id)
      join private.ai_wallet_rates settled_rate on settled_rate.id = m.wallet_rate_id
      cross join lateral (
        select count(*) as calls,
          count(*) filter (where pr.actual_currency = 'gbp' and pr.actual_cost_micros is not null
            and pr.reconciled_at is not null) as reconciled_calls,
          sum(pr.actual_cost_micros) filter (where pr.actual_currency = 'gbp' and pr.reconciled_at is not null)
            as reconciled_cost
        from private.ai_provider_requests pr where pr.message_id = m.id
      ) pc
      where l.entry_type = 'consumption'
    ), funding as (
      select coalesce(sum(l.amount_gbp_micros) filter (where l.entry_type = 'purchase'), 0) as top_up_cash,
        coalesce(sum(l.balance_credit_micros) filter (where l.entry_type = 'purchase'), 0) as purchased_credits,
        coalesce(sum(l.balance_credit_micros) filter (where l.entry_type = 'promotion'), 0) as promotional_credits,
        coalesce(sum(l.amount_gbp_micros) filter (where l.entry_type = 'refund'), 0) as refund_amount,
        count(*) filter (where l.entry_type = 'refund') as refund_events
      from ledger l
    ), usage as (
      select count(*) as requests,
        coalesce(sum(s.charge), 0) as charges, max(s.charge) as maximum_charge, round(avg(s.charge)) as mean_charge,
        coalesce(sum(s.prepaid_charge), 0) as prepaid,
        coalesce(sum(s.metered_charge), 0) as metered,
        coalesce(sum(s.provider_cost), 0) as cost,
        sum(s.reconciled_cost) as reconciled,
        count(s.reconciled_cost) as reconciled_requests,
        count(*) filter (where s.prepaid_charge > 0 and not s.attributable) as uncertain_funding,
        count(*) filter (where s.provider_cost is null or s.charge is null) as missing_amounts,
        count(*) filter (where s.pending_reconciliation > 0) as needs_reconciliation,
        coalesce(sum(s.pending_reconciliation) filter (where s.pending_reconciliation > 0), 0) as pending_provider_cost
      from settled s
    ), companies as (
      select w.company_id, w.name,
        coalesce(cash.amount_gbp_micros, 0) as top_up_cash_gbp_micros,
        coalesce(gifts.credit_micros, 0) as promotional_credit_micros,
        coalesce(costs.requests, 0) as settled_requests, coalesce(costs.charged, 0) as customer_charge_gbp_micros,
        costs.provider as standard_provider_cost_gbp_micros, costs.reconciled as reconciled_provider_cost_gbp_micros,
        coalesce(costs.metered, 0) as accrued_payg_gbp_micros
      from wallets w
      left join lateral (
        select sum(l.amount_gbp_micros) as amount_gbp_micros
        from ledger l where l.company_id = w.company_id and l.entry_type = 'purchase'
      ) cash on true
      left join lateral (
        select sum(l.balance_credit_micros) as credit_micros
        from ledger l where l.company_id = w.company_id and l.entry_type = 'promotion'
      ) gifts on true
      left join lateral (
        select count(*) as requests, sum(s.charge) as charged, case when count(*) = count(s.provider_cost) then sum(s.provider_cost) end as provider,
          sum(s.reconciled_cost) as reconciled, sum(s.metered_charge) as metered
        from settled s where s.company_id = w.company_id
      ) costs on true
    ), categories as (
      select coalesce(s.intent_category, 'uncategorised') as category,
        count(*) as requests, sum(s.charge) as charge
      from settled s group by coalesce(s.intent_category, 'uncategorised')
      order by requests desc, category
      limit 20
    ), models as (
      select pr.provider, pr.model, count(*) as calls, sum(pr.input_tokens) as input_tokens,
        sum(pr.wallet_cached_input_tokens) as cached_tokens, sum(pr.output_tokens) as output_tokens,
        sum(pr.reasoning_tokens) as reasoning_tokens,
        case when count(*) = count(pr.wallet_provider_gbp_zeptos)
          then round(sum(pr.wallet_provider_gbp_zeptos) / 1000000000000000) end as provider_cost
      from settled s join private.ai_provider_requests pr on pr.message_id = s.message_id
      group by pr.provider, pr.model
    ), daily as (
      select (s.created_at at time zone 'UTC')::date as day, count(*) as requests,
        sum(s.charge) as charge,
        case when count(*) = count(s.provider_cost) then sum(s.provider_cost) end as provider_cost
      from settled s group by (s.created_at at time zone 'UTC')::date
    ), recent as (
      select l.id, l.entry_type, l.created_at, l.amount_gbp_micros, l.balance_credit_micros, w.name
      from ledger l join wallets w on w.company_id = l.company_id
      order by l.created_at desc, l.id desc limit 50
    ), selected_wallet as (
      select w.pool_id, w.company_id, w.created_at, b.balance,
        case when exists (
          select 1 from private.ai_wallet_payg_periods p where p.company_id = w.company_id
            and p.starts_at <= statement_timestamp() and p.ends_at > statement_timestamp()
            and (p.closed_at is null or p.closed_at > statement_timestamp())
        ) then 'payg' else 'prepaid' end as mode
      from wallets w cross join lateral private.ai_wallet_balance(w.pool_id) b
      where p_company_id is not null
    ), forecast_days as (
      select today + d.n as day, w.company_id, w.pool_id, w.created_at
      from selected_wallet w cross join generate_series(-14, -1) as d(n)
    ), forecast_history as (
      select d.day, coalesce(s.charge, 0) as charge, coalesce(s.credits, 0) as credits,
        d.created_at <= (d.day::timestamp at time zone 'UTC') and not exists (
          select 1 from private.ai_usage_messages m
          where m.company_id = d.company_id and m.wallet_rate_id is not null
            and m.started_at < ((d.day + 1)::timestamp at time zone 'UTC')
            and (m.completed_at is null or coalesce(m.wallet_reconciliation_gbp_micros, 0) > 0)
        ) as complete
      from forecast_days d left join lateral (
        select sum(l.amount_gbp_micros) as charge, sum(-l.balance_credit_micros) as credits
        from private.ai_wallet_entries l
        where l.pool_id = d.pool_id and l.entry_type = 'consumption'
          and l.created_at >= (d.day::timestamp at time zone 'UTC')
          and l.created_at < ((d.day + 1)::timestamp at time zone 'UTC')
      ) s on true
    )
    select jsonb_build_object(
      'company_id', p_company_id, 'from', from_day, 'to', through_day,
      'as_of', statement_timestamp(), 'wallets', (select count(*)::text from wallets),
      'settled_requests', u.requests::text,
      'customer_charge_gbp_micros', case when u.missing_amounts = 0 then u.charges::text end,
      'prepaid_charge_gbp_micros', case when u.missing_amounts = 0 then u.prepaid::text end, 'payg_accrued_gbp_micros', u.metered::text,
      'maximum_charge_gbp_micros', case when u.missing_amounts = 0 then u.maximum_charge::text end,
      'mean_charge_gbp_micros', case when u.missing_amounts = 0 then u.mean_charge::text end,
      'top_up_cash_gbp_micros', f.top_up_cash::text, 'purchased_credit_micros', f.purchased_credits::text,
      'promotional_credit_micros', f.promotional_credits::text, 'refund_gbp_micros', f.refund_amount::text,
      'refund_events', f.refund_events::text,
      'standard_provider_cost_gbp_micros', case when u.missing_amounts = 0 then u.cost::text end,
      'reconciled_provider_cost_gbp_micros', u.reconciled::text,
      'reconciled_requests', u.reconciled_requests::text, 'missing_amount_requests', u.missing_amounts::text,
      'reconciliation_requests', u.needs_reconciliation::text,
      'pending_reconciliation_gbp_micros', u.pending_provider_cost::text,
      'unattributed_prepaid_requests', u.uncertain_funding::text,
      'list_contribution_gbp_micros', case when u.missing_amounts = 0 then (u.charges - u.cost)::text end,
      'attributable_usage_gbp_micros',
        case when u.uncertain_funding = 0 and u.missing_amounts = 0 then u.charges::text end,
      'gross_contribution_gbp_micros',
        case when u.uncertain_funding = 0 and u.missing_amounts = 0 then (u.charges - u.cost)::text end,
      'gross_margin_bps', case when u.uncertain_funding = 0 and u.missing_amounts = 0 and u.charges > 0
        then round((u.charges - u.cost) * 10000 / u.charges)::text end,
      'companies', coalesce((select jsonb_agg(jsonb_build_object(
        'company_id', c.company_id, 'name', c.name, 'top_up_cash_gbp_micros', c.top_up_cash_gbp_micros::text,
        'promotional_credit_micros', c.promotional_credit_micros::text, 'settled_requests', c.settled_requests::text,
        'customer_charge_gbp_micros', c.customer_charge_gbp_micros::text,
        'payg_accrued_gbp_micros', c.accrued_payg_gbp_micros::text,
        'standard_provider_cost_gbp_micros', c.standard_provider_cost_gbp_micros::text,
        'reconciled_provider_cost_gbp_micros', c.reconciled_provider_cost_gbp_micros::text
      ) order by c.name, c.company_id) from companies c), '[]'::jsonb),
      'categories', coalesce((select jsonb_agg(jsonb_build_object(
        'category', c.category, 'requests', c.requests::text, 'charge_gbp_micros', c.charge::text
      ) order by c.requests desc, c.category) from categories c), '[]'::jsonb),
      'models', coalesce((select jsonb_agg(jsonb_build_object(
        'provider', m.provider, 'model', m.model, 'calls', m.calls::text, 'input_tokens', m.input_tokens::text,
        'cached_tokens', m.cached_tokens::text, 'output_tokens', m.output_tokens::text,
        'reasoning_tokens', m.reasoning_tokens::text,
        'standard_provider_cost_gbp_micros', m.provider_cost::text
      ) order by m.calls desc, m.provider, m.model) from models m), '[]'::jsonb),
      'daily', coalesce((select jsonb_agg(jsonb_build_object(
        'day', d.day, 'requests', d.requests::text, 'charge_gbp_micros', d.charge::text,
        'standard_provider_cost_gbp_micros', d.provider_cost::text
      ) order by d.day desc) from daily d), '[]'::jsonb),
      'recent_events', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'company', r.name, 'created_at', r.created_at, 'kind', r.entry_type,
        'amount_gbp_micros', r.amount_gbp_micros::text, 'balance_credit_micros', r.balance_credit_micros::text
      ) order by r.created_at desc, r.id desc) from recent r), '[]'::jsonb),
      'selected_wallet', (select jsonb_build_object(
        'balance_credit_micros', w.balance::text, 'mode', w.mode
      ) from selected_wallet w),
      'forecast_history', coalesce((select jsonb_agg(jsonb_build_object(
        'day', f.day, 'customer_charge_micros', f.charge::text,
        'prepaid_credit_micros', f.credits::text, 'complete', f.complete
      ) order by f.day) from forecast_history f), '[]'::jsonb)
    )
    from funding f cross join usage u
  );
end
$$;

create function public.platform_ai_wallet_summary(
  p_company_id uuid default null,
  p_from date default null,
  p_to date default null
)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.platform_ai_wallet_summary(p_company_id, p_from, p_to); $$;

revoke all on function public.platform_ai_wallet_summary(uuid, date, date),
  private.platform_ai_wallet_summary(uuid, date, date) from public, anon, authenticated, service_role;
grant execute on function public.platform_ai_wallet_summary(uuid, date, date),
  private.platform_ai_wallet_summary(uuid, date, date) to authenticated;
