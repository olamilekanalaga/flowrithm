-- Run against an isolated database with the Supabase migrations applied.
-- All fixtures and changes made by this script roll back.
begin;

create schema siteflow_website_test;
grant usage on schema siteflow_website_test to anon, authenticated, service_role;

create function siteflow_website_test.require(ok boolean, test_name text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Website test failed: %', test_name; end if;
end;
$$;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values
  ('d5100000-0000-4000-8000-000000000001', 'website-owner@example.test', now(), '{"full_name":"Test Owner"}'),
  ('d5100000-0000-4000-8000-000000000002', 'website-member@example.test', now(), '{"full_name":"Test Member"}');
insert into private.platform_role_assignments (user_id, role)
values ('d5100000-0000-4000-8000-000000000001', 'platform_owner');

set local role anon;
select siteflow_website_test.require(
  (select count(*) = 0 from public.get_public_website_pricing()), 'unpublished price stays private'
);
select set_config('siteflow.test.demo_lead', public.submit_website_lead(
  'demo', '  Test Lead  ', '  Test Builders  ', '  Demo-Lead@Example.Test  ',
  '', 'Site manager', current_date, null
)::text, true);
select public.submit_website_lead('demo', 'Test Lead', 'Test Builders', 'demo-lead@example.test', null, null, null, null);
select public.submit_website_lead('demo', 'Test Lead', 'Test Builders', 'demo-lead@example.test', null, null, null, null);
select public.submit_website_lead('contact', 'Contact Lead', 'Test Builders', 'contact-lead@example.test', null, null, null, 'Please reply.');
do $$
begin
  begin
    perform public.submit_website_lead('demo', 'Rate Limit', 'Test Builders', 'DEMO-Lead@example.test', null, null, null, null);
    raise exception 'Expected the fourth request from the same email to be rate limited.';
  exception when sqlstate 'PT429' then null;
  end;
  begin
    perform public.submit_website_lead('contact', 'Contact Lead', 'Test Builders', 'invalid-email', null, null, null, '');
    raise exception 'Expected invalid contact details to be rejected.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform 1 from public.website_leads;
    raise exception 'Anonymous role must not be able to read leads.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_website_email_outbox();
    raise exception 'Anonymous role must not claim email.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', 'd5100000-0000-4000-8000-000000000002', true);
set local role authenticated;
select siteflow_website_test.require((select count(*) = 0 from public.website_leads), 'ordinary user cannot see leads');
do $$
begin
  begin
    perform public.save_website_pricing(1999, true);
    raise exception 'Ordinary user must not edit pricing.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_website_lead_stage(current_setting('siteflow.test.demo_lead')::uuid, 'closed');
    raise exception 'Ordinary user must not edit a lead.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('siteflow.test.company_application', public.submit_company_registration(
  'Website Test Builders', 'WEB90001', 'Test Member',
  '01632 960100', '1 Fictional Review Road, Chatham', 'ME4 4ZZ'
)::text, true);
reset role;

select set_config('request.jwt.claim.sub', 'd5100000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$
begin
  begin
    perform public.save_website_pricing(null, true);
    raise exception 'Expected publishing without an amount to fail.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.claim_website_email_outbox();
    raise exception 'Platform owner credentials must not claim email.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select public.save_website_pricing(1999, true);
select public.update_website_lead_stage(current_setting('siteflow.test.demo_lead')::uuid, 'demo_completed');
select siteflow_website_test.require(
  (select full_name = 'Test Lead' and company_name = 'Test Builders' and work_email = 'demo-lead@example.test'
    and phone is null and stage = 'demo_completed'
   from public.website_leads where id = current_setting('siteflow.test.demo_lead')::uuid), 'owner sees normalized lead and updated stage'
);
select siteflow_website_test.require(
  (select count(*) = 4 from public.notifications where scope = 'platform' and type in (
    'website_demo_requested', 'website_contact_submitted'
  )), 'every accepted lead creates a platform notification'
);
reset role;

set local role anon;
select siteflow_website_test.require(
  (select amount_minor = 1999 and currency = 'GBP' from public.get_public_website_pricing()), 'anonymous RPC exposes only published price'
);
reset role;

insert into public.projects (id, company_id, name, location)
select project.id, application.company_id, project.name, 'Isolated test'
from public.company_applications as application
cross join (values
  ('d5200000-0000-4000-8000-000000000001'::uuid, 'Test Real Subscription'),
  ('d5200000-0000-4000-8000-000000000002'::uuid, 'Test Demo Subscription')
) as project(id, name)
where application.id = current_setting('siteflow.test.company_application')::uuid;

insert into public.subscriptions (project_id, company_id, status, provider)
select id, company_id, 'active', case when id = 'd5200000-0000-4000-8000-000000000001' then 'manual' else 'demo' end
from public.projects
where id in ('d5200000-0000-4000-8000-000000000001', 'd5200000-0000-4000-8000-000000000002');
update public.subscriptions set status = 'past_due' where project_id = 'd5200000-0000-4000-8000-000000000001';
update public.subscriptions set status = 'active' where project_id = 'd5200000-0000-4000-8000-000000000001';
update public.subscriptions set cancel_at_period_end = true where project_id = 'd5200000-0000-4000-8000-000000000001';
update public.subscriptions set status = 'cancelled' where project_id = 'd5200000-0000-4000-8000-000000000001';

select siteflow_website_test.require(
  (select count(*) = 3 from private.website_email_outbox
    where event_type in ('subscription_activated', 'subscription_cancellation_requested', 'subscription_cancelled')),
  'real subscription milestones queue once and demo subscriptions are ignored'
);
select siteflow_website_test.require(
  (select count(*) = 0 from private.website_email_outbox where event_type = 'company_registration_submitted'
    and source_id = current_setting('siteflow.test.company_application')::uuid),
  'verified company signup does not queue a manual review email'
);

-- An older pending application still follows the legacy review workflow.
insert into public.companies (id, name, registration_number, contact_name, contact_email)
values ('d5300000-0000-4000-8000-000000000001', 'Website Legacy Test Company',
  'WEB90002', 'Legacy Applicant', 'legacy-website@example.test');
insert into public.company_applications (id, company_id)
values ('d5400000-0000-4000-8000-000000000001', 'd5300000-0000-4000-8000-000000000001');
select siteflow_website_test.require(
  (select count(*) = 1 from private.website_email_outbox where event_type = 'company_registration_submitted'
    and source_id = 'd5400000-0000-4000-8000-000000000001'),
  'legacy pending applications retain their review notification'
);
select siteflow_website_test.require(
  (select payload = jsonb_build_object('lead_id', source_id) from private.website_email_outbox
    where source_id = current_setting('siteflow.test.demo_lead')::uuid),
  'queued website lead contains record ID only'
);

set local role service_role;
do $$
declare
  item record;
begin
  select claimed.* into item from public.claim_website_email_outbox() as claimed
    where claimed.source_id = current_setting('siteflow.test.demo_lead')::uuid;
  perform siteflow_website_test.require(item.attempt_count = 1, 'service role obtains lease');
  perform siteflow_website_test.require(
    (select count(*) = 0 from public.claim_website_email_outbox()), 'active leases cannot be claimed twice'
  );
  perform siteflow_website_test.require(
    not public.finish_website_email_outbox(item.id, gen_random_uuid(), true), 'incorrect lease cannot finish'
  );
  perform siteflow_website_test.require(
    public.finish_website_email_outbox(item.id, item.lease_token, false, 'Isolated retry test'),
    'current lease can schedule retry'
  );
  perform siteflow_website_test.require(
    (select count(*) = 0 from public.claim_website_email_outbox()), 'retry observes backoff'
  );
  perform set_config('siteflow.test.leased_id', item.id::text, true);
  begin
    perform 1 from private.website_email_outbox;
    raise exception 'The email service must not read the queue table directly.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

update private.website_email_outbox set available_at = clock_timestamp() - interval '1 minute'
where id = current_setting('siteflow.test.leased_id')::uuid;
-- Other messages from the first claim simulate a worker that exited before acknowledgement.
update private.website_email_outbox set lease_expires_at = clock_timestamp() - interval '1 second'
where status = 'processing';

set local role service_role;
do $$
declare
  item record;
begin
  for item in select * from public.claim_website_email_outbox() loop
    perform siteflow_website_test.require(item.attempt_count = 2, 'due and expired leases were reclaimed');
    perform siteflow_website_test.require(
      public.finish_website_email_outbox(item.id, item.lease_token, true), 'current lease can mark sent'
    );
  end loop;
end;
$$;
reset role;
select siteflow_website_test.require(
  (select count(*) = 8 from private.website_email_outbox where status = 'sent' and attempt_count = 2),
  'all eight messages reached sent after retries or stale leases'
);

set local role authenticated;
select public.save_website_pricing(1999, false);
reset role;
set local role anon;
select siteflow_website_test.require(
  (select count(*) = 0 from public.get_public_website_pricing()), 'owner can withdraw a published price'
);
select public.submit_website_lead('demo', 'Retry Lead', 'Test Builders', 'retry-lead@example.test', null, null, null, null);
reset role;

set local role service_role;
select * from public.claim_website_email_outbox(1);
reset role;
update private.website_email_outbox
set attempt_count = 8, lease_expires_at = clock_timestamp() - interval '1 second'
where status = 'processing';

set local role service_role;
select siteflow_website_test.require(
  (select count(*) = 0 from public.claim_website_email_outbox(1)), 'final expired lease is not returned'
);
reset role;
select siteflow_website_test.require(
  (select count(*) = 1 from private.website_email_outbox
    where status = 'failed' and attempt_count = 8 and lease_token is null),
  'worker crash on the final attempt marks the message failed'
);

rollback;
