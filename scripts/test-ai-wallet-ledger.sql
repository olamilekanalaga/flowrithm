-- Run against a fully migrated, isolated local database only.
begin;
create schema wallet_qa;
create table wallet_qa.ids(name text primary key,id uuid not null);
grant usage on schema wallet_qa to authenticated, service_role;
grant select,insert on wallet_qa.ids to authenticated,service_role;

create function wallet_qa.check_case(label text,ok boolean)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Wallet regression: %',label; end if;
  raise notice 'PASS: %',label;
end
$$;

create function wallet_qa.u(n integer) returns uuid language sql immutable as $$
  select ('bf010000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
create function wallet_qa.c(n integer) returns uuid language sql immutable as $$
  select ('bf020000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;
create function wallet_qa.p(n integer) returns uuid language sql immutable as $$
  select ('bf030000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid;
$$;

insert into auth.users (id,email,email_confirmed_at)
select wallet_qa.u(n),'wallet-test-' || n || '@example.test',now() from generate_series(1,6) n;
insert into private.platform_role_assignments (user_id,role) values(wallet_qa.u(6),'platform_owner');
insert into public.companies (id,name,registration_number,contact_name,contact_email,status)
values(wallet_qa.c(1),'Fictional Wallet Alpha','WT100001','Wallet Admin','wallet-test-1@example.test','approved'),
      (wallet_qa.c(2),'Fictional Wallet Beta','WT100002','Wallet Other','wallet-test-5@example.test','approved');
insert into public.company_memberships(company_id,user_id,role,status)
values(wallet_qa.c(1),wallet_qa.u(1),'company_admin','approved'),(wallet_qa.c(2),wallet_qa.u(5),'company_admin','approved');
insert into public.projects(id,company_id,name,location)
select wallet_qa.p(n),wallet_qa.c(case when n=4 then 2 else 1 end),'Fictional Project ' || n,'Kent'
from generate_series(1,4) n;
insert into public.project_memberships (project_id,user_id,role,status)
values(wallet_qa.p(1),wallet_qa.u(2),'traffic_marshal','approved'),
      (wallet_qa.p(2),wallet_qa.u(3),'finance','approved'),
      (wallet_qa.p(3),wallet_qa.u(4),'supervisor','approved');
insert into public.subscriptions(company_id,project_id,provider,status,current_period_start,current_period_end)
select company_id,id,'manual','active',now()-interval '1 day',now()+interval '20 days'
from public.projects where id in (wallet_qa.p(1),wallet_qa.p(2),wallet_qa.p(4));

set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('approved admin can quote initial package',
  public.ai_wallet_package_quote(wallet_qa.c(1))->>'credit_micros'='2500000000');
insert into wallet_qa.ids values('rate',(public.ai_wallet_package_quote(wallet_qa.c(1))->>'rate_id')::uuid);
select wallet_qa.check_case('wallet balance begins exhausted, unbilled',
  public.company_ai_wallet(wallet_qa.c(1))->>'access_status'='exhausted');

reset role;
insert into wallet_qa.ids values ('purchase',private.credit_ai_wallet_purchase(wallet_qa.c(1),wallet_qa.u(1),
  (select id from wallet_qa.ids where name='rate'),2500,'test-fixture:payment-a'));
select wallet_qa.check_case('a retried verified payment funds the wallet exactly once',
  private.credit_ai_wallet_purchase(wallet_qa.c(1),wallet_qa.u(1),(select id from wallet_qa.ids where name='rate'),2500,
  'test-fixture:payment-a')=(select id from wallet_qa.ids where name='purchase')
  and (select count(*)=1 from private.ai_wallet_entries where company_id=wallet_qa.c(1) and entry_type='purchase'));

set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('an unapproved marshal sees own usage and no shared money metadata',
  public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))->>'access_status'='access_disabled'
  and not (public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))?'available_gbp_micros')
  and not (public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))?'billing_mode'));
set local role service_role;
select wallet_qa.check_case('traffic marshal is not automatically approved',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),gen_random_uuid(),'fixture',
    array['wallet-model'],10000)->>'reason'='access_disabled');
select wallet_qa.check_case('foreign project membership cannot draw on this company wallet',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(4),wallet_qa.u(5),gen_random_uuid(),'fixture',
    array['wallet-model'],10000)->>'reason'='access_disabled');
select wallet_qa.check_case('unsubscribed site cannot draw down the wallet',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(3),wallet_qa.u(4),gen_random_uuid(),'fixture',
    array['wallet-model'],10000)->>'reason'='access_disabled');

set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select public.set_ai_wallet_controls(wallet_qa.c(1),p_role=>'traffic_marshal',p_allowed_models=>array['wallet-model']);
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('opted-in marshal sees the company balance from their subscribed site',
  public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))->>'available_credit_micros'='2500000000');

do $$ begin
  begin
    perform public.company_ai_wallet(wallet_qa.c(1));
    raise exception 'Employee read company administrator billing';
  exception when insufficient_privilege then null; end;
  begin
    perform private.ai_wallet_state(wallet_qa.c(2),null,wallet_qa.u(5),false);
    raise exception 'Employee read a wallet as another actor';
  exception when insufficient_privilege then null; end;
  begin
    perform public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(2));
    raise exception 'Employee read data through unassigned project';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_ai_wallet_controls(wallet_qa.c(1),p_user_id=>wallet_qa.u(2));
    raise exception 'Employee could alter their own limits';
  exception when insufficient_privilege then null; end;
  begin
    perform public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),gen_random_uuid(),'fixture',
      array['wallet-model'],10000);
    raise exception 'The authenticated app session could call the service metering endpoint';
  exception when insufficient_privilege then null; end;
end $$;

set local role service_role;
select wallet_qa.check_case('marked-up quote for 1p processing is 2p or 2 credits',
  public.quote_ai_wallet_request(10000)->>'charge_gbp_micros'='20000'
  and public.quote_ai_wallet_request(10000)->>'credit_micros'='2000000');
select wallet_qa.check_case('unapproved model is denied before reservation',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),gen_random_uuid(),'fixture',
    array['other-model'],10000)->>'reason'='model_restricted');
select wallet_qa.check_case('a changed pricing version requires a fresh quote',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),gen_random_uuid(),'fixture',
    array['wallet-model'],10000,gen_random_uuid())->>'reason'='quote_expired');

insert into wallet_qa.ids values ('request-key',gen_random_uuid());
insert into wallet_qa.ids
select 'request',(public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),
  (select id from wallet_qa.ids where name='request-key'),'fixture',array['wallet-model'],10000)->>'message_id')::uuid;
select wallet_qa.check_case('request retry returns the original reservation',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),
    (select id from wallet_qa.ids where name='request-key'),'fixture',array['wallet-model'],10000)->>'created'='false');
select wallet_qa.check_case('another subscribed site must include the first site hold in shared balance',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(2),wallet_qa.u(3),gen_random_uuid(),'fixture',
    array['wallet-model'],12500000)->>'reason'='exhausted');

insert into wallet_qa.ids values ('call-key',gen_random_uuid());
insert into wallet_qa.ids
select 'call',(public.claim_ai_wallet_provider_call((select id from wallet_qa.ids where name='request'),
  (select id from wallet_qa.ids where name='call-key'),'fictional','wallet-model','response',10000)->>'call_id')::uuid;
select wallet_qa.check_case('only one process claims the provider call',
  public.claim_ai_wallet_provider_call((select id from wallet_qa.ids where name='request'),
    (select id from wallet_qa.ids where name='call-key'),'fictional','wallet-model','response',10000)->>'claimed'='false');
select wallet_qa.check_case('fallback cannot exceed its aggregate reserved request budget',
  public.claim_ai_wallet_provider_call((select id from wallet_qa.ids where name='request'),
    gen_random_uuid(),'fictional','wallet-model','fallback',1000)->>'reason'='request_budget_reached');
select wallet_qa.check_case('incomplete provider evidence keeps reservation open',
  public.settle_ai_wallet_request((select id from wallet_qa.ids where name='request'),'answered')->>'reason'='awaiting_provider_usage');

reset role;
with seeded as (
  insert into private.ai_provider_rate_versions(provider,model,api_family,service_tier,effective_at,source,
    input_usd_micros_per_million,output_usd_micros_per_million,tool_rates)
  values('fictional','wallet-model','responses','default',now()-interval '1 day','Isolated fixture',10001000000,0,'{}')
  returning id
) insert into wallet_qa.ids select 'model-rate',id from seeded;
with seeded as (
  insert into private.ai_exchange_rate_versions(effective_at,source,gbp_per_usd_nanos)
  values(now()-interval '1 day','Isolated fixture',1000000000) returning id
) insert into wallet_qa.ids select 'fx-rate',id from seeded;

set local role service_role;
select public.pin_ai_wallet_provider_pricing((select id from wallet_qa.ids where name='call'),
  (select id from wallet_qa.ids where name='model-rate'),(select id from wallet_qa.ids where name='fx-rate'));
select public.record_ai_wallet_provider_usage((select id from wallet_qa.ids where name='call'),'wallet-fixture-request',
  'wallet-fixture-response','wallet-model','responses','default',1,0,0,0,'{}','success',1);
select wallet_qa.check_case('above-estimate processing charges no more than customer hold',
  public.settle_ai_wallet_request((select id from wallet_qa.ids where name='request'),'answered')->>'charged_gbp_micros'='20000');
select wallet_qa.check_case('settlement retry preserves receipt and flags short charged difference',
  public.settle_ai_wallet_request((select id from wallet_qa.ids where name='request'),'answered')->>'reconciliation_required'='true');

set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(3)::text,true);
select wallet_qa.check_case('shared balance reflects a charge by a worker at a different company site',
  public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(2))->>'available_credit_micros'='2498000000'
  and public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(2))->>'personal_charge_gbp_micros'='0');
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('own charge is visible to the worker without provider costs',
  public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))->>'personal_charge_gbp_micros'='20000'
  and not (public.my_ai_wallet(wallet_qa.c(1),wallet_qa.p(1))?'provider_cost'));

select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select public.set_ai_wallet_controls(wallet_qa.c(1),p_monthly_limit_gbp_micros=>20000);
set local role service_role;
select wallet_qa.check_case('company monthly cap overrides another worker allowance',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(2),wallet_qa.u(3),gen_random_uuid(),'fixture',
    array['wallet-model'],1)->>'reason'='spending_limit_reached');
set local role authenticated;
select public.set_ai_wallet_controls(wallet_qa.c(1));
reset role;

do $$ begin
  begin
    perform private.activate_ai_wallet_payg(wallet_qa.c(1),wallet_qa.u(2),'test-fixture:setup-unauthorised',2000,now(),now()+interval '15 days');
    raise exception 'An employee consent activated paid billing';
  exception when insufficient_privilege then null; end;
  begin
    perform private.activate_ai_wallet_payg(wallet_qa.c(1),wallet_qa.u(1),'test-fixture:setup-unlimited',null,now(),now()+interval '15 days');
    raise exception 'A blank cap activated metered billing';
  exception when invalid_parameter_value then null; end;
end $$;
select private.activate_ai_wallet_payg(wallet_qa.c(1),wallet_qa.u(1),'test-fixture:setup',2000,now()-interval '1 minute',now()+interval '15 days');

set local role service_role;
insert into wallet_qa.ids
select 'payg',(public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(2),wallet_qa.u(3),gen_random_uuid(),'fixture',
  array['wallet-model'],1000)->>'message_id')::uuid;
select wallet_qa.check_case('PAYG pending holds cannot bypass the admin cap',
  public.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(1),wallet_qa.u(2),gen_random_uuid(),'fixture',
    array['wallet-model'],1)->>'reason'='spending_limit_reached');
select wallet_qa.check_case('failed work releases its full hold without a customer debit',
  public.settle_ai_wallet_request((select id from wallet_qa.ids where name='payg'),'failed')->>'charged_gbp_micros'='0');

set local role authenticated;
select wallet_qa.check_case('PAYG and prepaid remain financially independent',
  public.company_ai_wallet(wallet_qa.c(1))->>'billing_mode'='payg'
  and public.company_ai_wallet(wallet_qa.c(1))->>'payg_available_gbp_micros'='2000'
  and public.company_ai_wallet(wallet_qa.c(1))->>'available_credit_micros'='2498000000');
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('Core remains fully writable after wallet restrictions',
  public.can_write_project(wallet_qa.p(1),array['traffic_marshal'::public.siteflow_role]));
select set_config('request.jwt.claim.sub',wallet_qa.u(6)::text,true);
select wallet_qa.check_case('platform owner reads rates but cannot inspect employee wallet view',
  jsonb_array_length(public.ai_wallet_rate_history())>0);
do $$ begin
  begin
    perform public.company_ai_wallet(wallet_qa.c(1));
    raise exception 'Owner used the tenant administration wallet endpoint';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
select private.credit_ai_wallet_purchase(wallet_qa.c(1),wallet_qa.u(1),(select id from wallet_qa.ids where name='rate'),2500,
  'test-fixture:payment-restores-prepaid');
set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('verified new package returns the company to prepaid spending',
  public.company_ai_wallet(wallet_qa.c(1))->>'billing_mode'='prepaid'
  and public.company_ai_wallet(wallet_qa.c(1))->>'available_credit_micros'='4998000000'
  and (public.company_ai_wallet(wallet_qa.c(1))->>'remaining_percent')::numeric=100
  and public.company_ai_wallet(wallet_qa.c(1))->>'purchased_credit_micros'='5000000000');
reset role;
do $$ begin
  begin
    update private.ai_wallet_entries set amount_gbp_micros=0 where id=(select id from wallet_qa.ids where name='purchase');
    raise exception 'Wallet history remained mutable';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
select wallet_qa.check_case('charge history contains exactly one consumption for the request',
  (select count(*)=1 from private.ai_wallet_entries where entry_type='consumption' and message_id=(select id from wallet_qa.ids where name='request')));
insert into wallet_qa.ids values ('refund',private.refund_ai_wallet_purchase(wallet_qa.c(1),'test-fixture:payment-restores-prepaid',
  'test-fixture:refund-a',250));
select wallet_qa.check_case('refund records a separate historical entry priced at the original purchase rate',
  private.refund_ai_wallet_purchase(wallet_qa.c(1),'test-fixture:payment-restores-prepaid','test-fixture:refund-a',250)
    =(select id from wallet_qa.ids where name='refund')
  and (select balance_credit_micros=-250000000 from private.ai_wallet_entries where id=(select id from wallet_qa.ids where name='refund')));
do $$ begin
  begin
    perform private.refund_ai_wallet_purchase(wallet_qa.c(1),'test-fixture:payment-restores-prepaid','test-fixture:refund-b',2500);
    raise exception 'A refund can exceed original paid value';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(6)::text,true);
select public.adjust_ai_wallet_credit(wallet_qa.c(1),-100000000,gen_random_uuid(),'Isolated fixture adjustment');
do $$ begin
  begin
    perform public.adjust_ai_wallet_credit(wallet_qa.c(1),-10000000000,gen_random_uuid(),'Attempt to overdraw');
    raise exception 'An adjustment can overdraw the wallet';
  exception when object_not_in_prerequisite_state then null; end;
end $$;
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('refund and authorised adjustment affect only the append-only wallet balance',
  public.company_ai_wallet(wallet_qa.c(1))->>'available_credit_micros'='4648000000');
select wallet_qa.check_case('team usage defaults off even for a funded company',
  not public.company_ai_wallet_team_visibility(wallet_qa.c(1)));
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('assigned employee sees no team data without explicit opt-in',
  public.project_ai_wallet_team_usage(wallet_qa.c(1),wallet_qa.p(1))='{"visible":false}'::jsonb);
do $$ begin
  begin
    perform public.set_ai_wallet_team_visibility(wallet_qa.c(1),true);
    raise exception 'Employee changed team visibility';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('company administrator can opt in to team usage',
  public.set_ai_wallet_team_visibility(wallet_qa.c(1),true));
select wallet_qa.check_case('opt-in persisted on the existing company wallet',
  public.company_ai_wallet_team_visibility(wallet_qa.c(1)));
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
do $$
declare summary jsonb := public.project_ai_wallet_team_usage(wallet_qa.c(1),wallet_qa.p(1));
begin
  perform wallet_qa.check_case('team summary exposes only same-site aggregate counters',
    summary->>'visible'='true' and summary->>'request_count'='1' and summary->>'consumed_credit_micros'='2000000'
    and summary->>'charge_gbp_micros'='20000'
    and (summary-array['visible','project_id','from','to','request_count','consumed_credit_micros','charge_gbp_micros'])='{}'::jsonb);
  begin
    perform public.project_ai_wallet_team_usage(wallet_qa.c(1),wallet_qa.p(2));
    raise exception 'Employee read usage for an unassigned site';
  exception when insufficient_privilege then null; end;
  begin
    perform public.project_ai_wallet_team_usage(wallet_qa.c(2),wallet_qa.p(1));
    raise exception 'Mixed company and project IDs bypassed the site scope';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub',wallet_qa.u(3)::text,true);
select wallet_qa.check_case('second assigned site excludes another site charge',
  public.project_ai_wallet_team_usage(wallet_qa.c(1),wallet_qa.p(2))->>'charge_gbp_micros'='0');
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select public.set_ai_wallet_team_visibility(wallet_qa.c(1),false);
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
select wallet_qa.check_case('turning sharing off immediately removes team totals',
  public.project_ai_wallet_team_usage(wallet_qa.c(1),wallet_qa.p(1))='{"visible":false}'::jsonb);
rollback;
