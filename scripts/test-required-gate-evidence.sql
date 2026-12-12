-- Local fixture. Storage metadata is inserted using the same authenticated object policy;
-- the browser smoke test exercises real image uploads separately.
begin;
create schema gate_evidence_qa;
create table gate_evidence_qa.records (kind text primary key, id uuid not null);
grant usage on schema gate_evidence_qa to authenticated;
grant select, insert on gate_evidence_qa.records to authenticated;

create function gate_evidence_qa.assert_true(label text, passed boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if passed is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end
$$;

insert into auth.users(id,email,email_confirmed_at,is_anonymous,aud,role)
select ('e7130000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'gate-photo-' || n || '@example.test', now(), false, 'authenticated','authenticated'
from generate_series(1,4) n;

insert into public.companies (id,name,registration_number,contact_name,contact_email,status)
values ('e7230000-0000-4000-8000-000000000001','Gate Evidence Fixture Ltd','GE713001','Fixture Manager','gate-photo-1@example.test','approved');
insert into public.company_memberships(company_id,user_id,role,status)
values ('e7230000-0000-4000-8000-000000000001','e7130000-0000-4000-8000-000000000001','company_admin','approved');
insert into public.projects(id,company_id,name,location,status,created_by)
values
  ('e7330000-0000-4000-8000-000000000001','e7230000-0000-4000-8000-000000000001','Gate Evidence QA','Fictional North','active','e7130000-0000-4000-8000-000000000001'),
  ('e7330000-0000-4000-8000-000000000002','e7230000-0000-4000-8000-000000000001','Unassigned Project','Fictional South','active','e7130000-0000-4000-8000-000000000001');
insert into public.project_memberships(project_id,user_id,role,status)
values
  ('e7330000-0000-4000-8000-000000000001','e7130000-0000-4000-8000-000000000002','traffic_marshal','approved'),
  ('e7330000-0000-4000-8000-000000000001','e7130000-0000-4000-8000-000000000003','traffic_marshal','approved'),
  ('e7330000-0000-4000-8000-000000000002','e7130000-0000-4000-8000-000000000004','traffic_marshal','approved');
insert into public.subscriptions(company_id,project_id,status,current_period_start,current_period_end)
select company_id,id,'active',now()-interval '2 days',now()+interval '20 days' from public.projects
where id in ('e7330000-0000-4000-8000-000000000001','e7330000-0000-4000-8000-000000000002');
insert into public.op_visits (id,project_id,vehicle_plate,purpose,gate,registration_source,arrived_at,departed_at)
values ('e7430000-0000-4000-8000-000000000001','e7330000-0000-4000-8000-000000000001','QA11 OLD','service','Gate 1','ocr',now()-interval '10 hours',now()-interval '9 hours');

set local role authenticated;
select set_config('request.jwt.claim.sub','e7130000-0000-4000-8000-000000000001',true);
insert into gate_evidence_qa.records values
  ('asset1', public.write_gate_equipment('e7330000-0000-4000-8000-000000000001','register_equipment',
    '{"reference":"GE-1","equipment_name":"Test equipment one","hired":false}')),
  ('asset2', public.write_gate_equipment('e7330000-0000-4000-8000-000000000001','register_equipment',
    '{"reference":"GE-2","equipment_name":"Test equipment two","hired":false}'));

select set_config('request.jwt.claim.sub','e7130000-0000-4000-8000-000000000002',true);
do $$
declare
  project constant uuid := 'e7330000-0000-4000-8000-000000000001';
  actor constant uuid := 'e7130000-0000-4000-8000-000000000002';
  arrival constant jsonb := '{"vehicle_plate":"QA26 ABC","purpose":"service","gate":"Gate 1","registration_source":"ocr"}';
  shot constant text := 'e7530000-0000-4000-8000-000000000001.jpg';
  stage jsonb;
  visit uuid;
  path text;
begin
  begin
    perform public.write_gate_equipment(project,'record_gate_arrival',arrival);
    raise exception 'Photo-free arrival should be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.record_project_operation(project,'record_arrival',arrival);
    raise exception 'Legacy arrival should enforce the same evidence';
  exception when invalid_parameter_value then null;
  end;
  stage := public.stage_gate_evidence(project,'arrival',null,jsonb_build_array(jsonb_build_object(
    'file_name',shot,'photo_kind','vehicle','asset_ids','[]'::jsonb)));
  path := project::text || '/visit/' || (stage->>'visit_id') || '/' || shot;
  begin
    perform public.write_gate_equipment(project,'record_gate_arrival',arrival || jsonb_build_object('evidence_batch_id',stage->>'batch_id'));
    raise exception 'A declared upload should not count as a photo';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into storage.objects(bucket_id,name,owner_id,metadata) values
      ('flowgrithm-operational-evidence',path,'e7130000-0000-4000-8000-000000000003','{"mimetype":"image/jpeg","size":1490}');
    raise exception 'Staged paths must retain the authenticated uploader';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects(bucket_id,name,owner_id,metadata) values
    ('flowgrithm-operational-evidence',path,actor,'{"mimetype":"image/jpeg","size":1490}');
  perform gate_evidence_qa.assert_true('pending photos remain outside the visit gallery',
    (select count(*)=0 from public.project_record_evidence(project,'visit',(stage->>'visit_id')::uuid)));
  perform set_config('request.jwt.claim.sub','e7130000-0000-4000-8000-000000000003',true);
  begin
    perform public.write_gate_equipment(project,'record_gate_arrival',arrival || jsonb_build_object('evidence_batch_id',stage->>'batch_id'));
    raise exception 'Another marshal must not consume the batch';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  visit := public.write_gate_equipment(project,'record_gate_arrival',arrival || jsonb_build_object('evidence_batch_id',stage->>'batch_id'));
  perform gate_evidence_qa.assert_true('one vehicle photo is confirmed with manually recorded registration',
    visit=(stage->>'visit_id')::uuid and (select arrival_evidence_status='photo_confirmed' and registration_source='manual' from public.op_visits where id=visit)
    and (select count(*)=1 from public.project_record_evidence(project,'visit',visit)));
  perform gate_evidence_qa.assert_true('confirmed batch cannot be aborted',
    not public.abort_gate_evidence(project,(stage->>'batch_id')::uuid));
  perform set_config('storage.allow_delete_query','true',true);
  delete from storage.objects where name=path;
  perform gate_evidence_qa.assert_true('confirmed photo remains readable and cannot be discarded',
    (select count(*)=1 from storage.objects where name=path));

  visit := public.write_gate_equipment(project,'record_gate_arrival',
    '{"vehicle_plate":"QA26 DEF","purpose":"service","gate":"Gate 1","evidence_exception_reason":"Camera access unavailable"}');
  perform gate_evidence_qa.assert_true('evidence exception persists with explicit reason',
    (select arrival_evidence_status='exception' and arrival_evidence_exception='Camera access unavailable' from public.op_visits where id=visit));
  perform gate_evidence_qa.assert_true('historical plate source and evidence status are preserved',
    (select registration_source='ocr' and arrival_evidence_status='historical' and departure_evidence_status is null
      from public.op_visits where id='e7430000-0000-4000-8000-000000000001'));
end
$$;

do $$
declare
  project constant uuid := 'e7330000-0000-4000-8000-000000000001';
  actor constant uuid := 'e7130000-0000-4000-8000-000000000002';
  arrival constant jsonb := '{"vehicle_plate":"QA26 EQP","purpose":"plant-delivery","gate":"Gate 1"}';
  vehicle_shot constant text := 'e7530000-0000-4000-8000-000000000002.jpg';
  initial_shot constant text := 'e7530000-0000-4000-8000-000000000003.jpg';
  exit_shot constant text := 'e7530000-0000-4000-8000-000000000004.jpg';
  asset1 uuid := (select id from gate_evidence_qa.records where kind='asset1');
  asset2 uuid := (select id from gate_evidence_qa.records where kind='asset2');
  stage jsonb;
  visit uuid;
  location text;
begin
  stage := public.stage_gate_evidence(project,'arrival',null,jsonb_build_array(
    jsonb_build_object('file_name',vehicle_shot,'photo_kind','vehicle','asset_ids','[]'::jsonb),
    jsonb_build_object('file_name',initial_shot,'photo_kind','equipment_identification','asset_ids',jsonb_build_array(asset1))));
  location := project::text || '/visit/' || (stage->>'visit_id') || '/';
  insert into storage.objects(bucket_id,name,owner_id,metadata)
  select 'flowgrithm-operational-evidence', location || name, actor, '{"mimetype":"image/jpeg","size":1490}'::jsonb
  from unnest(array[vehicle_shot,initial_shot]) names(name);
  visit := public.write_gate_equipment(project,'record_gate_arrival',
    arrival || jsonb_build_object('evidence_batch_id',stage->>'batch_id','asset_ids',jsonb_build_array(asset1,asset2)));
  perform gate_evidence_qa.assert_true('two photos confirm on the same visit and identify selected equipment',
    (select count(*)=2 from public.project_record_evidence(project,'visit',visit))
    and public.gate_equipment_without_photos(project,visit)=array[asset2]);
  begin
    perform public.write_gate_equipment(project,'record_gate_departure',jsonb_build_object('visit_id',visit));
    raise exception 'Departure requires the missing equipment photo or explicit exception';
  exception when invalid_parameter_value then null;
  end;
  stage := public.stage_gate_evidence(project,'departure',visit,jsonb_build_array(
    jsonb_build_object('file_name',exit_shot,'photo_kind','equipment_identification','asset_ids',jsonb_build_array(asset2))));
  insert into storage.objects(bucket_id,name,owner_id,metadata)
  values ('flowgrithm-operational-evidence',location || exit_shot,actor,'{"mimetype":"image/jpeg","size":1490}');
  perform gate_evidence_qa.assert_true('departure photo stays private until its movement is committed',
    (select count(*)=2 from public.project_record_evidence(project,'visit',visit)));
  perform public.write_gate_equipment(project,'record_gate_departure',
    jsonb_build_object('visit_id',visit,'evidence_batch_id',stage->>'batch_id','departure_gate','Gate 1'));
  perform gate_evidence_qa.assert_true('departure commits the additional equipment photo and reuses evidence of other assets',
    (select departure_evidence_status='photo_confirmed' and departed_at is not null from public.op_visits where id=visit)
    and (select count(*)=3 from public.project_record_evidence(project,'visit',visit)));
end
$$;

do $$
declare
  project constant uuid := 'e7330000-0000-4000-8000-000000000001';
  actor constant uuid := 'e7130000-0000-4000-8000-000000000002';
  vehicle_shot constant text := 'e7530000-0000-4000-8000-000000000006.jpg';
  equipment_shot constant text := 'e7530000-0000-4000-8000-000000000007.jpg';
  asset uuid := (select id from gate_evidence_qa.records where kind='asset1');
  stage jsonb;
  visit uuid;
begin
  stage := public.stage_gate_evidence(project,'arrival',null,jsonb_build_array(
    jsonb_build_object('file_name',vehicle_shot,'photo_kind','vehicle','asset_ids','[]'::jsonb),
    jsonb_build_object('file_name',equipment_shot,'photo_kind','equipment_identification','asset_ids',jsonb_build_array(asset))));
  insert into storage.objects(bucket_id,name,owner_id,metadata)
  select 'flowgrithm-operational-evidence', project::text || '/visit/' || (stage->>'visit_id') || '/' || name,
    actor, '{"mimetype":"image/jpeg","size":1490}'::jsonb
  from unnest(array[vehicle_shot,equipment_shot]) names(name);
  visit := public.write_gate_equipment(project,'record_gate_arrival',jsonb_build_object(
    'vehicle_plate','QA26 COL','purpose','plant-collection','gate','Gate 1',
    'evidence_batch_id',stage->>'batch_id','asset_ids',jsonb_build_array(asset)));
  perform public.write_gate_equipment(project,'record_gate_departure',jsonb_build_object('visit_id',visit));
  perform gate_evidence_qa.assert_true('collection departure reuses that visit’s identification photo without duplicate upload',
    (select departure_evidence_status='reused_photo' from public.op_visits where id=visit)
    and (select collected_at is not null and collection_visit_id=visit from public.op_equipment_lifecycle where id=asset));
end
$$;

do $$
declare
  project constant uuid := 'e7330000-0000-4000-8000-000000000001';
  actor constant uuid := 'e7130000-0000-4000-8000-000000000002';
  shot constant text := 'e7530000-0000-4000-8000-000000000005.png';
  stage jsonb;
  path text;
begin
  stage := public.stage_gate_evidence(project,'arrival',null,jsonb_build_array(jsonb_build_object(
    'file_name',shot,'photo_kind','vehicle','asset_ids','[]'::jsonb)));
  path := project::text || '/visit/' || (stage->>'visit_id') || '/' || shot;
  insert into storage.objects(bucket_id,name,owner_id,metadata)
  values ('flowgrithm-operational-evidence',path,actor,'{"mimetype":"image/jpeg","size":1490}');
  begin
    perform public.write_gate_equipment(project,'record_gate_arrival',jsonb_build_object(
      'vehicle_plate','QA26 NOP','purpose','service','gate','Gate 1','evidence_batch_id',stage->>'batch_id'));
    raise exception 'Wrong MIME type must fail confirmation';
  exception when invalid_parameter_value then null;
  end;
  perform gate_evidence_qa.assert_true('unconfirmed upload can be aborted by its owner',
    public.abort_gate_evidence(project,(stage->>'batch_id')::uuid));
  perform set_config('storage.allow_delete_query','true',true);
  delete from storage.objects where name=path;
  perform gate_evidence_qa.assert_true('the aborted object can be removed',
    (select count(*)=0 from storage.objects where name=path));
  perform set_config('request.jwt.claim.sub','e7130000-0000-4000-8000-000000000004',true);
  begin
    perform public.stage_gate_evidence(project,'arrival',null,jsonb_build_array(jsonb_build_object(
      'file_name',shot,'photo_kind','vehicle','asset_ids','[]'::jsonb)));
    raise exception 'Other project should not stage evidence';
  exception when insufficient_privilege then null;
  end;
end
$$;
rollback;
