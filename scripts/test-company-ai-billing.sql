-- Isolated local rollback fixture. No Stripe credentials, HTTP calls, or production rows.
begin;
create schema company_billing_qa;
create function company_billing_qa.key(p_prefix text,p_number integer)
returns uuid language sql immutable as $$
  select ('cc28'||p_prefix||'-0000-4000-8000-'||lpad(p_number::text,12,'0'))::uuid
$$;
create function company_billing_qa.check_case(label text,ok boolean) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %',label; end if;
  raise notice 'PASS: %',label;
end
$$;
create table company_billing_qa.saved(label text primary key,id uuid);
grant usage on schema company_billing_qa to anon,authenticated;
grant select,insert on company_billing_qa.saved to authenticated;

insert into auth.users(id,email,email_confirmed_at)
select company_billing_qa.key('0001',n),'company-billing-'||n||'@example.test',now() from generate_series(1,5) n;
update public.profiles
set full_name=case
    when id=company_billing_qa.key('0001',2) then 'Fictional Finance Reviewer' else 'Fictional QA Staff' end,
  avatar_url='https://private-avatar-not-to-display.example'
where id in (company_billing_qa.key('0001',1),company_billing_qa.key('0001',2),company_billing_qa.key('0001',4));
insert into public.companies(id,name,registration_number,contact_name,contact_email,status) values
  (company_billing_qa.key('0002',1),'Billing Test Alpha','CB280001','Fictional Admin','company-billing-1@example.test','approved'),
  (company_billing_qa.key('0002',2),'Billing Test Beta','CB280002','Fictional Other Admin','company-billing-3@example.test','approved');
insert into public.company_memberships(company_id,user_id,role,status) values
  (company_billing_qa.key('0002',1),company_billing_qa.key('0001',1),'company_admin','approved'),
  (company_billing_qa.key('0002',2),company_billing_qa.key('0001',3),'company_admin','approved');
insert into private.platform_role_assignments(user_id,role) values(company_billing_qa.key('0001',5),'platform_owner');
insert into public.projects(id,company_id,name,location) values
  (company_billing_qa.key('0003',1),company_billing_qa.key('0002',1),'Fictional North Site','Kent'),
  (company_billing_qa.key('0003',2),company_billing_qa.key('0002',2),'Confidential Beta Site','Kent');
insert into public.project_memberships(project_id,user_id,role,status) values
  (company_billing_qa.key('0003',1),company_billing_qa.key('0001',2),'finance','approved'),
  (company_billing_qa.key('0003',2),company_billing_qa.key('0001',4),'finance','approved');
insert into private.ai_usage_pools(id,company_id,label,billing_scheme)
select company_billing_qa.key('0004',n),company_billing_qa.key('0002',n),'Fictional Company Wallet','wallet'
from generate_series(1,2) n;
insert into private.ai_usage_messages(id,company_id,project_id,actor_id,actor_role,pool_id,idempotency_key,
  started_at,completed_at,outcome,wallet_rate_id,wallet_models,wallet_max_provider_gbp_micros,wallet_reserved_gbp_micros,
  wallet_reserved_credit_micros,wallet_provider_gbp_micros,wallet_charged_gbp_micros,wallet_charged_credit_micros,wallet_ending_available_credit_micros)
select company_billing_qa.key('0005',n),company_billing_qa.key('0002',case when n=3 then 2 else 1 end),
  case when n=2 then null else company_billing_qa.key('0003',case when n=3 then 2 else 1 end) end,
  company_billing_qa.key('0001',case n when 1 then 2 when 2 then 1 else 4 end),
  case when n=2 then 'company_admin'::public.siteflow_role else 'finance'::public.siteflow_role end,
  company_billing_qa.key('0004',case when n=3 then 2 else 1 end),gen_random_uuid(),
  now()-interval '1 hour',now()-interval '59 minutes','answered',r.id,array['private-model-name'],
  100000,200000,20000000,10000,n*20000,n*2000000,20000000
from generate_series(1,3) n cross join lateral private.ai_wallet_rate(statement_timestamp()) r;
insert into private.ai_wallet_entries(
  pool_id,company_id,message_id,rate_id,actor_id,entry_type,balance_credit_micros,amount_gbp_micros,source_reference,operator_note,created_at)
values(company_billing_qa.key('0004',1),company_billing_qa.key('0002',1),null,
  (private.ai_wallet_rate(statement_timestamp())).id,company_billing_qa.key('0001',1),'purchase',
  2500000000,25000000,'external-secret-reference-qa','Operator internal note QA',now()-interval '1 hour');

set local role anon;
select company_billing_qa.check_case('anonymous quote exposes only package price and credits',
  public.get_public_ai_package()->>'currency'='GBP'
  and (public.get_public_ai_package()-'amount_minor'-'currency'-'credit_micros')='{}'::jsonb);

set local role authenticated;
select set_config('request.jwt.claim.sub',company_billing_qa.key('0001',1)::text,true);
select company_billing_qa.check_case('company site filter preserves company denominator and hides provider and external photos',
  (select x.result->>'charge_gbp_micros'='20000'
    and (x.result#>>'{team,0,expenditure_percent}')::numeric=33.33
    and x.result#>>'{team,0,employee_name}'='Fictional Finance Reviewer'
    and x.result#>'{team,0,avatar_path}'='null'::jsonb
    and x.result#>>'{history,0,amount_gbp_micros}'='25000000'
    and x.result::text not similar to '%(Confidential Beta|private-model-name|external-secret-reference-qa|Operator internal note)%'
    from (select public.company_ai_wallet_activity(company_billing_qa.key('0002',1),now()-interval '1 day',
      now()+interval '1 minute',company_billing_qa.key('0003',1)) result) x));
insert into company_billing_qa.saved
  select 'integration',public.submit_company_integration_enquiry(company_billing_qa.key('0002',1),company_billing_qa.key('0006',1),
    'Fictional Provider','Match recorded orders','Purchase order references','Weekly batches',
    'Fictional Admin','company-billing-1@example.test',array[company_billing_qa.key('0003',1)]);
select company_billing_qa.check_case('replayed enquiry keeps the same lead and records approved sites only',
  public.submit_company_integration_enquiry(company_billing_qa.key('0002',1),company_billing_qa.key('0006',1),
    'Fictional Provider','Match recorded orders','Purchase order references','Weekly batches',
    'Fictional Admin','company-billing-1@example.test',array[company_billing_qa.key('0003',1)])=
    (select id from company_billing_qa.saved where label='integration')
  and public.company_integration_enquiries(company_billing_qa.key('0002',1))#>>'{0,sites,0}'='Fictional North Site');

do $$ begin
  begin perform public.company_ai_wallet_activity(company_billing_qa.key('0002',1),now()-interval '1 day',now(),company_billing_qa.key('0003',2));
    raise exception 'Cross-company site filter succeeded'; exception when insufficient_privilege then null; end;
  begin perform public.submit_company_integration_enquiry(company_billing_qa.key('0002',1),company_billing_qa.key('0006',2),
    'Fictional Provider','Match recorded orders','Purchase order references','Weekly batches',
    'Fictional Admin','company-billing-1@example.test',array[company_billing_qa.key('0003',2)]);
    raise exception 'Cross-company integration scope succeeded'; exception when insufficient_privilege then null; end;
  begin perform public.owned_integration_enquiry((select id from company_billing_qa.saved where label='integration'));
    raise exception 'Company admin obtained private sales data'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub',company_billing_qa.key('0001',3)::text,true);
do $$ begin
  begin perform public.company_ai_wallet_activity(company_billing_qa.key('0002',1),now()-interval '1 day',now());
    raise exception 'Foreign company reader accessed wallet'; exception when insufficient_privilege then null; end;
  begin perform public.company_integration_enquiries(company_billing_qa.key('0002',1));
    raise exception 'Foreign company reader accessed enquiries'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub',company_billing_qa.key('0001',2)::text,true);
do $$ begin
  begin perform public.company_ai_wallet_activity(company_billing_qa.key('0002',1),now()-interval '1 day',now());
    raise exception 'Employee accessed company charges'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub',company_billing_qa.key('0001',5)::text,true);
select company_billing_qa.check_case('owner sees structured integration details on the existing lead',
  public.owned_integration_enquiry((select id from company_billing_qa.saved where label='integration'))->>'expected_usage'='Weekly batches');
rollback;
