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
select set_config('request.jwt.claim.sub',wallet_qa.u(2)::text,true);
do $$ begin
  begin
    perform public.request_ai_wallet_access(wallet_qa.c(1),wallet_qa.p(1));
    raise exception 'Marshal used request flow before opt-in';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub',wallet_qa.u(3)::text,true);
insert into wallet_qa.ids values ('access-request',
  (public.request_ai_wallet_access(wallet_qa.c(1),wallet_qa.p(2))->>'id')::uuid);
select wallet_qa.check_case('retry returns the original pending ID',
  (public.request_ai_wallet_access(wallet_qa.c(1),wallet_qa.p(2))->>'id')::uuid=
    (select id from wallet_qa.ids where name='access-request'));
select wallet_qa.check_case('requester can see their own pending state',
  public.my_ai_wallet_access_request(wallet_qa.c(1),wallet_qa.p(2))->>'status'='pending');

do $$ begin
  begin
    perform public.company_ai_wallet_access_requests(wallet_qa.c(1));
    raise exception 'Employee accessed company approval queue';
  exception when insufficient_privilege then null; end;
  begin
    perform public.my_ai_wallet_access_request(wallet_qa.c(2),wallet_qa.p(4));
    raise exception 'Employee read another company request';
  exception when insufficient_privilege then null; end;
  begin
    perform public.ai_wallet_daily_summary(wallet_qa.c(1),null,current_date,true);
    raise exception 'Employee read company daily billing';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('only one company-admin notification for repeated requests',
  (select count(*)=1 from public.notifications where type='ai_wallet_access_requested' and company_id=wallet_qa.c(1)));
select wallet_qa.check_case('admin sees site and department on approval queue',
  public.company_ai_wallet_access_requests(wallet_qa.c(1))#>>'{0,site_name}'='Fictional Project 2'
  and public.company_ai_wallet_access_requests(wallet_qa.c(1))#>>'{0,role}'='finance');
select set_config('request.jwt.claim.sub',wallet_qa.u(5)::text,true);
select wallet_qa.check_case('other company cannot see approval notification',
  (select count(*)=0 from public.notifications where type='ai_wallet_access_requested'));
reset role;

select private.credit_ai_wallet_purchase(wallet_qa.c(1),wallet_qa.u(1),(private.ai_wallet_rate(now())).id,2500,'test:access-top-up');
set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(3)::text,true);
select wallet_qa.check_case('verified purchase restores pending employee access',
  public.my_ai_wallet_access_request(wallet_qa.c(1),wallet_qa.p(2))->>'status'='restored');
select wallet_qa.check_case('restoration notice is personal to the assigned employee',
  (select count(*)=1 from public.notifications where type='ai_wallet_access_restored' and project_id=wallet_qa.p(2)));
reset role;

-- Stable historical tariff for this rollback-only fixture. Publishing
-- real prices always requires the owner-only forward-effective APIs.
insert into private.ai_provider_rate_versions(provider,model,api_family,service_tier,effective_at,source,
  input_usd_micros_per_million,output_usd_micros_per_million,tool_rates)
values('openai','test-wallet-notice','responses','default',now()-interval '1 day','Fictional regression tariff',1000000,1000000,'{}');
insert into private.ai_exchange_rate_versions(effective_at,source,gbp_per_usd_nanos)
values(now()-interval '1 day','Fictional regression FX',1000000000);

do $$
declare provider_cost bigint;
declare v_message uuid;
declare v_call uuid;
declare v_rate jsonb := private.ai_wallet_metering_rates('openai','test-wallet-notice','responses','default');
begin
  foreach provider_cost in array array[10500000::bigint,1625000,375000]
  loop
    v_message := (private.reserve_ai_wallet_request(wallet_qa.c(1),wallet_qa.p(2),wallet_qa.u(3),
      gen_random_uuid(),'fixture',array['test-wallet-notice'],provider_cost,null)->>'message_id')::uuid;
    v_call := (private.claim_ai_wallet_provider_call(v_message,gen_random_uuid(),'openai','test-wallet-notice','response',provider_cost)->>'call_id')::uuid;
    perform private.pin_ai_wallet_provider_pricing(v_call,(v_rate#>>'{model_rate,id}')::uuid,(v_rate#>>'{fx_rate,id}')::uuid);
    perform private.record_ai_wallet_provider_usage(v_call,'fixture-'||v_call,'fixture-'||v_message,
      'test-wallet-notice','responses','default',provider_cost,0,0,0,'{}','success',null);
    perform private.settle_ai_wallet_request(v_message,'answered',0,0);
  end loop;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub',wallet_qa.u(1)::text,true);
select wallet_qa.check_case('20%, 5%, and exhausted notices each fire once',
  (select count(*)=3 and count(distinct type)=3 from public.notifications
    where company_id=wallet_qa.c(1) and type in ('ai_wallet_low','ai_wallet_critical','ai_wallet_exhausted')));
select wallet_qa.check_case('Core remains active with exhausted wallet',
  public.company_ai_wallet(wallet_qa.c(1))->>'access_status'='exhausted' and private.can_write_project(wallet_qa.p(2)));
select wallet_qa.check_case('company daily projection uses settled customer amounts',
  public.ai_wallet_daily_summary(wallet_qa.c(1),null,(now() at time zone 'Europe/London')::date,true)->>'charge_gbp_micros'='25000000');
select set_config('request.jwt.claim.sub',wallet_qa.u(3)::text,true);
select wallet_qa.check_case('own daily projection returns scoped request count',
  public.ai_wallet_daily_summary(wallet_qa.c(1),wallet_qa.p(2),(now() at time zone 'Europe/London')::date,false)->>'requests'='3');
rollback;
