-- Rollback fixture. Requires 20261212130015, 20261212130016 and the local Auth/Storage schemas.
begin;
create schema ai_diagnostics_qa;
create table ai_diagnostics_qa.ids (label text primary key, id uuid not null);
grant usage on schema ai_diagnostics_qa to authenticated,service_role;
grant select,insert on ai_diagnostics_qa.ids to authenticated,service_role;
create function ai_diagnostics_qa.assert_true(p_label text,p_passed boolean)
returns void language plpgsql set search_path='' as $$
begin
  if p_passed is distinct from true then raise exception 'FAIL: %',p_label; end if;
  raise notice 'PASS: %',p_label;
end
$$;
create function ai_diagnostics_qa.session(p_account uuid,p_aal text)
returns void language plpgsql set search_path='' as $$
begin
  perform set_config('request.jwt.claim.sub',coalesce(p_account::text,''),true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',p_account,'aal',p_aal)::text,true);
end
$$;

insert into auth.users(id,email,email_confirmed_at,is_anonymous,aud,role)
select ('ad160000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'conversation-qa-'||n||'@example.test',now(),false,'authenticated','authenticated'
from generate_series(1,6) n;
insert into public.companies(id,name,registration_number,contact_name,contact_email,status)
values
 ('ad161000-0000-4000-8000-000000000001','Conversation QA','AC00001','Fixture Contact','conversation-qa-1@example.test','approved'),
 ('ad161000-0000-4000-8000-000000000002','Other Conversation QA','AC00002','Fixture Contact','conversation-qa-3@example.test','approved');
insert into public.projects(id,company_id,name,location,status)
values
 ('ad162000-0000-4000-8000-000000000001','ad161000-0000-4000-8000-000000000001','North Project','Fixture North','active'),
 ('ad162000-0000-4000-8000-000000000002','ad161000-0000-4000-8000-000000000002','South Project','Fixture South','active');
insert into public.project_memberships(project_id,user_id,role,status)
values
 ('ad162000-0000-4000-8000-000000000001','ad160000-0000-4000-8000-000000000001','traffic_marshal','approved'),
 ('ad162000-0000-4000-8000-000000000001','ad160000-0000-4000-8000-000000000002','traffic_marshal','approved'),
 ('ad162000-0000-4000-8000-000000000002','ad160000-0000-4000-8000-000000000003','traffic_marshal','approved');
insert into public.subscriptions(company_id,project_id,status,current_period_start,current_period_end)
select company_id,id,'active',now()-interval '1 day',now()+interval '29 days' from public.projects
where id in ('ad162000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000002');
insert into private.ai_usage_pools(id,company_id,project_id,label)
values ('ad163000-0000-4000-8000-000000000001','ad161000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000001','QA fixture');
insert into private.ai_entitlements(company_id,project_id,pool_id,funded_from,funded_until,enabled)
values ('ad161000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000001','ad163000-0000-4000-8000-000000000001',now()-interval '1 day',now()+interval '29 days',true);
insert into private.platform_role_assignments(user_id,role)
select ('ad160000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'platform_owner' from generate_series(4,6) n;
insert into private.ai_investigation_permissions(user_id,permission)
values
 ('ad160000-0000-4000-8000-000000000004','investigate'),
 ('ad160000-0000-4000-8000-000000000004','approve'),
 ('ad160000-0000-4000-8000-000000000005','approve');
insert into public.op_visits(id,project_id,vehicle_plate,purpose,gate)
values
 ('ad164000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000001','ZZ16 QA1','service','North Gate'),
 ('ad164000-0000-4000-8000-000000000002','ad162000-0000-4000-8000-000000000002','ZZ16 QA2','service','South Gate');
insert into storage.objects(bucket_id,name,owner_id)
values
 ('flowgrithm-operational-evidence','ad162000-0000-4000-8000-000000000001/visit/ad164000-0000-4000-8000-000000000001/ad165000-0000-4000-8000-000000000001.jpg','ad160000-0000-4000-8000-000000000001'),
 ('flowgrithm-operational-evidence','ad162000-0000-4000-8000-000000000002/visit/ad164000-0000-4000-8000-000000000002/ad165000-0000-4000-8000-000000000002.jpg','ad160000-0000-4000-8000-000000000003');

set local role authenticated;
select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000001','aal1');
insert into ai_diagnostics_qa.ids values ('conversation',public.begin_ai_conversation('ad162000-0000-4000-8000-000000000001'));
select public.append_ai_user_message((select id from ai_diagnostics_qa.ids where label='conversation'),
 'ad166000-0000-4000-8000-000000000001','my password: ExampleSecret012!');
select public.append_ai_user_message((select id from ai_diagnostics_qa.ids where label='conversation'),
 'ad166000-0000-4000-8000-000000000002','Evidence photo for the north visit');
select ai_diagnostics_qa.assert_true('single transcript slot is idempotent on retry',
 public.append_ai_user_message((select id from ai_diagnostics_qa.ids where label='conversation'),
  'ad166000-0000-4000-8000-000000000002','Evidence photo for the north visit')='ad166000-0000-4000-8000-000000000002');
select public.add_ai_existing_evidence((select id from ai_diagnostics_qa.ids where label='conversation'),
 'ad166000-0000-4000-8000-000000000002','visit','ad164000-0000-4000-8000-000000000001','ad165000-0000-4000-8000-000000000001.jpg');
do $$
declare c uuid := (select id from ai_diagnostics_qa.ids where label='conversation');
begin
  begin
    perform public.add_ai_existing_evidence(c,'ad166000-0000-4000-8000-000000000002',
      'visit','ad164000-0000-4000-8000-000000000002','ad165000-0000-4000-8000-000000000002.jpg');
    raise exception 'Cross-company photo attachment should be denied';
  exception when insufficient_privilege then null; end;
  begin
    perform public.record_ai_turn_result(c,'ad166000-0000-4000-8000-000000000003','forged assistant data');
    raise exception 'Employees must not write assistant content';
  exception when insufficient_privilege then null; end;
  perform ai_diagnostics_qa.assert_true('owner of the conversation sees redacted messages and scoped evidence references',
    jsonb_array_length(public.read_own_ai_conversation(c))=2
    and public.read_own_ai_conversation(c)::text not like '%ExampleSecret012%'
    and public.read_own_ai_conversation(c)::text like '%ad165000-0000-4000-8000-000000000001.jpg%');
end
$$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000002','aal1');
do $$ begin
  begin
    perform public.read_own_ai_conversation((select id from ai_diagnostics_qa.ids where label='conversation'));
    raise exception 'Another employee on the same project must not read the conversation';
  exception when insufficient_privilege then null; end;
end $$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000003','aal1');
do $$ begin
  begin
    perform public.begin_ai_conversation('ad162000-0000-4000-8000-000000000002');
    raise exception 'Core-only project must not start an AI conversation';
  exception when insufficient_privilege then null; end;
  begin
    perform public.begin_ai_conversation('ad162000-0000-4000-8000-000000000001');
    raise exception 'Other company cannot use the entitled project';
  exception when insufficient_privilege then null; end;
end $$;

set local role service_role;
select public.record_ai_turn_result((select id from ai_diagnostics_qa.ids where label='conversation'),
 'ad166000-0000-4000-8000-000000000003','Use /join#'||repeat('b',64)||' or bearer ExampleToken012.',
 'ad167000-0000-4000-8000-000000000001','invitation.preview','proposed');
select public.report_ai_diagnostic('duplicate_submission','duplicate','ad162000-0000-4000-8000-000000000001',
 (select id from ai_diagnostics_qa.ids where label='conversation'));
set local role authenticated;
select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000006','aal2');
select ai_diagnostics_qa.assert_true('platform diagnostic default contains a code and metadata without transcript fields',
 (select count(*)=1 and bool_and(event_kind='duplicate_submission') from public.platform_ai_diagnostics('ad161000-0000-4000-8000-000000000001')));
do $$ begin
  begin
    perform public.read_own_ai_conversation((select id from ai_diagnostics_qa.ids where label='conversation'));
    raise exception 'Platform owner has no default transcript access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.request_ai_investigation('ad161000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000001',
      (select id from ai_diagnostics_qa.ids where label='conversation'),'Review reported issue','INC-101',10);
    raise exception 'Unassigned owner must not request transcript access';
  exception when insufficient_privilege then null; end;
end $$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000004','aal1');
do $$ begin
  begin
    perform public.request_ai_investigation('ad161000-0000-4000-8000-000000000001','ad162000-0000-4000-8000-000000000001',
      (select id from ai_diagnostics_qa.ids where label='conversation'),'Review reported issue','INC-101',10);
    raise exception 'A password-only session cannot request transcript access';
  exception when insufficient_privilege then null; end;
end $$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000004','aal2');
insert into ai_diagnostics_qa.ids values ('case',public.request_ai_investigation('ad161000-0000-4000-8000-000000000001',
 'ad162000-0000-4000-8000-000000000001',(select id from ai_diagnostics_qa.ids where label='conversation'),
 'Investigate the reported duplicate suggestion','INC-101',10));
do $$
declare i uuid := (select id from ai_diagnostics_qa.ids where label='case');
begin
  begin
    perform public.decide_ai_investigation(i,'approve');
    raise exception 'Self-approval cannot grant access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.read_ai_investigation(i);
    raise exception 'Pending case cannot reveal conversation';
  exception when insufficient_privilege then null; end;
end $$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000005','aal2');
select ai_diagnostics_qa.assert_true('separate designated owner grants a time-bound case',
 public.decide_ai_investigation((select id from ai_diagnostics_qa.ids where label='case'),'approve')='approved');
do $$ begin
  begin
    perform public.read_ai_investigation((select id from ai_diagnostics_qa.ids where label='case'));
    raise exception 'Approver cannot read the requester transcript';
  exception when insufficient_privilege then null; end;
end $$;

select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000004','aal2');
do $$
declare i uuid := (select id from ai_diagnostics_qa.ids where label='case');
  result jsonb := public.read_ai_investigation(i);
begin
  perform ai_diagnostics_qa.assert_true('approved investigation returns only exact conversation with credential removal',
    jsonb_array_length(result)=3 and result::text not like '%ExampleSecret012%' and result::text not like '%ExampleToken012%'
    and result::text not like '%'||repeat('b',64)||'%' and result::text not like '%file_name%');
  perform ai_diagnostics_qa.assert_true('each administrative read records actor, case and exact message IDs',
    (select count(*)=3 from public.platform_ai_investigation_history(i))
    and (select cardinality(message_ids)=3 and access_expires_at>occurred_at and case_reference='INC-101'
      from public.platform_ai_investigation_history(i) where action='read_content'));
end $$;

reset role;
update private.ai_investigations set access_expires_at=now()-interval '1 minute' where id=(select id from ai_diagnostics_qa.ids where label='case');
set local role authenticated;
do $$ begin
  begin
    perform public.read_ai_investigation((select id from ai_diagnostics_qa.ids where label='case'));
    raise exception 'Expired access must fail without waiting for retention cleanup';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
update private.ai_conversations set created_at=now()-interval '32 days',transcript_expires_at=now()-interval '1 day'
where id=(select id from ai_diagnostics_qa.ids where label='conversation');
set local role authenticated;
select ai_diagnostics_qa.session('ad160000-0000-4000-8000-000000000001','aal1');
do $$ begin
  begin
    perform public.read_own_ai_conversation((select id from ai_diagnostics_qa.ids where label='conversation'));
    raise exception 'Expired transcripts must be gated before physical deletion';
  exception when insufficient_privilege then null; end;
end $$;
set local role service_role;
select ai_diagnostics_qa.assert_true('pruning removes conversation messages independently from metadata and original evidence',
 (public.purge_expired_ai_data(100)->>'content')::integer=3);
reset role;
select ai_diagnostics_qa.assert_true('pruning preserves original Storage objects and investigation metadata',
 (select count(*)=2 from storage.objects where name like 'ad162000%')
 and (select count(*)=3 from private.ai_investigation_audit where investigation_id=(select id from ai_diagnostics_qa.ids where label='case')));
rollback;
