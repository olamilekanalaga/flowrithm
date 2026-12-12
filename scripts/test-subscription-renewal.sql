-- Rollback-only entitlement test. No billing provider is used.
begin;
update private.siteflow_settings set manual_billing_enabled = true where id;
insert into auth.users (id, email, email_confirmed_at, is_anonymous, aud, role)
values
  ('ad111111-1111-4111-8111-111111111111', 'renewal-admin@example.test', now(), false, 'authenticated', 'authenticated'),
  ('ad111111-1111-4111-8111-111111111112', 'renewal-gate@example.test', now(), false, 'authenticated', 'authenticated');
insert into public.companies(id, name, registration_number, contact_name, contact_email, status)
values ('ad222222-2222-4222-8222-222222222222', 'Renewal QA Ltd', 'AD090909', 'Fictional Admin', 'renewal-admin@example.test', 'approved');
insert into public.company_memberships(company_id, user_id, role, status)
values ('ad222222-2222-4222-8222-222222222222', 'ad111111-1111-4111-8111-111111111111', 'company_admin', 'approved');
insert into public.projects(id, company_id, name, location)
values ('ad333333-3333-4333-8333-333333333333', 'ad222222-2222-4222-8222-222222222222', 'Renewal project', 'Chatham');
insert into public.project_memberships(project_id, user_id, role, status)
values ('ad333333-3333-4333-8333-333333333333', 'ad111111-1111-4111-8111-111111111112', 'traffic_marshal', 'approved');
insert into public.subscriptions(company_id, project_id, status, provider, current_period_start, current_period_end, amount_minor)
values ('ad222222-2222-4222-8222-222222222222', 'ad333333-3333-4333-8333-333333333333',
  'expired', 'demo', now() - interval '32 days', now() - interval '2 days', 0);
insert into public.op_visits(project_id, vehicle_plate, purpose, gate)
values ('ad333333-3333-4333-8333-333333333333', 'QA01 ZZZ', 'material-delivery', 'Gate 1');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ad111111-1111-4111-8111-111111111112', true);
do $$
begin
  if public.can_write_project('ad333333-3333-4333-8333-333333333333') then
    raise exception 'Expired project permits a write';
  end if;
  if not exists (select 1 from public.op_visits where vehicle_plate = 'QA01 ZZZ') then
    raise exception 'Expired project has lost access to historical records';
  end if;
  begin
    perform public.write_gate_equipment('ad333333-3333-4333-8333-333333333333', 'record_gate_arrival',
      '{"vehicle_plate":"QA02 ZZZ","evidence_exception_reason":"Fictional renewal fixture without a camera","purpose":"material-delivery","direction":"inbound","gate":"Gate 1"}');
    raise exception 'Expired project accepted a gate arrival';
  exception when insufficient_privilege then null;
  end;
end
$$;

select set_config('request.jwt.claim.sub', 'ad111111-1111-4111-8111-111111111111', true);
select public.renew_demo_subscription('ad333333-3333-4333-8333-333333333333', now() - interval '2 days');
select set_config('request.jwt.claim.sub', 'ad111111-1111-4111-8111-111111111112', true);
select public.write_gate_equipment('ad333333-3333-4333-8333-333333333333', 'record_gate_arrival',
  '{"vehicle_plate":"QA02 ZZZ","evidence_exception_reason":"Fictional renewal fixture without a camera","purpose":"material-delivery","direction":"inbound","gate":"Gate 1"}');
do $$
begin
  if (select count(*) from public.op_visits where vehicle_plate in ('QA01 ZZZ', 'QA02 ZZZ')) <> 2 then
    raise exception 'Renewal did not preserve history and restore new recording';
  end if;
  raise notice 'PASS: expiry blocked writes, preserved history and renewed project access';
end
$$;
rollback;
