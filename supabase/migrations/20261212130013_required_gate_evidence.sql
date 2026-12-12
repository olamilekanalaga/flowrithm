-- Gate evidence is staged privately, then confirmed against objects in Storage
-- within the same database transaction as arrival or departure. Older records retain history.
alter table public.op_visits
  add column arrival_evidence_status text not null default 'historical'
    check (arrival_evidence_status in ('historical','photo_confirmed','exception')),
  add column arrival_evidence_exception text not null default ''
    check (char_length(arrival_evidence_exception) <= 500),
  add column departure_evidence_status text
    check (departure_evidence_status in ('not_required','reused_photo','photo_confirmed','exception')),
  add column departure_evidence_exception text not null default ''
    check (char_length(departure_evidence_exception) <= 500),
  add constraint gate_arrival_exception_required check (
    (arrival_evidence_status = 'exception') = (btrim(arrival_evidence_exception) <> '')
  ),
  add constraint gate_departure_exception_required check (
    (departure_evidence_status is not distinct from 'exception') = (btrim(departure_evidence_exception) <> '')
  );

create table private.gate_evidence_batches (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  target_visit_id uuid not null,
  owner_id uuid not null,
  phase text not null check (phase in ('arrival','departure')),
  expires_at timestamptz not null default (clock_timestamp() + interval '20 minutes'),
  aborted_at timestamptz,
  confirmed_at timestamptz,
  check (aborted_at is null or confirmed_at is null)
);
create index gate_evidence_batches_visit on private.gate_evidence_batches (project_id, target_visit_id)
  where confirmed_at is not null;
create index gate_evidence_batches_owner on private.gate_evidence_batches (owner_id, expires_at)
  where confirmed_at is null and aborted_at is null;

create table private.gate_evidence_slots (
  batch_id uuid not null references private.gate_evidence_batches(id),
  object_key text not null unique,
  file_name text not null check (
    file_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  ),
  photo_kind text not null check (photo_kind in ('vehicle','equipment_identification')),
  asset_ids uuid[] not null default '{}',
  check (cardinality(asset_ids) <= 100 and (photo_kind = 'equipment_identification' or cardinality(asset_ids) = 0)),
  primary key (batch_id, file_name)
);
alter table private.gate_evidence_batches enable row level security;
alter table private.gate_evidence_slots enable row level security;
revoke all on private.gate_evidence_batches, private.gate_evidence_slots from public, anon, authenticated;

create function private.stage_gate_evidence(
  p_project_id uuid, p_phase text, p_visit_id uuid, p_files jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  batch private.gate_evidence_batches%rowtype;
  descriptor jsonb;
  shot text;
  kind text;
  asset_ids uuid[];
begin
  if actor is null or not private.can_write_project(
    p_project_id, array['traffic_marshal']::public.siteflow_role[]
  ) then raise exception 'You cannot upload Gate evidence in this project.' using errcode = '42501'; end if;
  if p_phase is null or p_phase not in ('arrival','departure')
    or (p_phase = 'arrival' and p_visit_id is not null)
    or (p_phase = 'departure' and not exists (
      select 1 from public.op_visits visit where visit.project_id = p_project_id
        and visit.id = p_visit_id and visit.departed_at is null
    )) then raise exception 'Select an open vehicle visit.' using errcode = '22023'; end if;
  if p_files is null or jsonb_typeof(p_files) <> 'array'
    or jsonb_array_length(p_files) not between 1 and 4 then
      raise exception 'Choose between one and four photos.' using errcode = '22023';
  end if;
  -- Serialise the cap check for concurrent requests from one user.
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 77134));
  if (select count(*) from private.gate_evidence_batches b where b.owner_id = actor
    and b.aborted_at is null and b.confirmed_at is null and b.expires_at > clock_timestamp()) >= 8 then
    raise exception 'Too many evidence uploads are in progress.' using errcode = '22023';
  end if;
  insert into private.gate_evidence_batches (project_id, target_visit_id, owner_id, phase)
    values (p_project_id, coalesce(p_visit_id, gen_random_uuid()), actor, p_phase)
    returning * into batch;
  for descriptor in select value from jsonb_array_elements(p_files) loop
    shot := descriptor->>'file_name';
    kind := descriptor->>'photo_kind';
    if jsonb_typeof(descriptor) <> 'object'
      or coalesce(jsonb_typeof(descriptor->'asset_ids'), '') <> 'array'
      or jsonb_array_length(descriptor->'asset_ids') > 100 then
        raise exception 'Choose a valid photo type and equipment.' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct id::uuid), '{}') into asset_ids
      from jsonb_array_elements_text(descriptor->'asset_ids') as declared(id);
    if exists (
      select 1 from unnest(asset_ids) as chosen(asset_id) where not exists (
        select 1 from public.op_equipment_assets asset where asset.project_id = p_project_id and asset.id = chosen.asset_id
      )
    ) then raise exception 'Choose equipment in this project.' using errcode = '22023'; end if;
    insert into private.gate_evidence_slots(batch_id, object_key, file_name, photo_kind, asset_ids)
      values (batch.id, format('%s/visit/%s/%s', batch.project_id, batch.target_visit_id, shot), shot, kind, asset_ids);
  end loop;
  return jsonb_build_object('batch_id', batch.id, 'visit_id', batch.target_visit_id);
end
$$;

create function private.abort_gate_evidence(p_project_id uuid, p_batch_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update private.gate_evidence_batches b set aborted_at = coalesce(b.aborted_at, clock_timestamp())
    where b.id = p_batch_id and b.project_id = p_project_id and b.owner_id = auth.uid() and b.confirmed_at is null;
  return found;
end
$$;

create function public.stage_gate_evidence(p_project_id uuid, p_phase text, p_visit_id uuid, p_files jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.stage_gate_evidence(p_project_id, p_phase, p_visit_id, p_files); $$;
create function public.abort_gate_evidence(p_project_id uuid, p_batch_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select private.abort_gate_evidence(p_project_id, p_batch_id); $$;
revoke all on function private.stage_gate_evidence(uuid, text, uuid, jsonb),
  private.abort_gate_evidence(uuid, uuid), public.stage_gate_evidence(uuid, text, uuid, jsonb),
  public.abort_gate_evidence(uuid, uuid) from public, anon, authenticated;
grant execute on function private.stage_gate_evidence(uuid, text, uuid, jsonb),
  private.abort_gate_evidence(uuid, uuid), public.stage_gate_evidence(uuid, text, uuid, jsonb),
  public.abort_gate_evidence(uuid, uuid) to authenticated;

-- Return NULL for an ordinary evidence path so the existing record ACL can decide it.
create function private.gate_staged_path_allowed(p_path text, p_action text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case p_action
    when 'read' then
      (b.confirmed_at is not null and private.operational_evidence_allowed(b.project_id, 'visit', b.target_visit_id, false))
      or (b.confirmed_at is null and b.owner_id = (select auth.uid())
        and private.ops_read_allowed(b.project_id, 'gate')
        and (b.expires_at > now() or b.aborted_at is not null))
    when 'write' then
      b.confirmed_at is null and b.aborted_at is null and b.expires_at > now()
      and b.owner_id = (select auth.uid()) and private.can_write_project(b.project_id, array['traffic_marshal']::public.siteflow_role[])
    when 'discard' then
      b.confirmed_at is null and b.aborted_at is not null and b.owner_id = (select auth.uid())
    else false
  end
  from private.gate_evidence_slots slot join private.gate_evidence_batches b on b.id = slot.batch_id
  where slot.object_key = p_path;
$$;
revoke all on function private.gate_staged_path_allowed(text, text) from public, anon, authenticated;
grant execute on function private.gate_staged_path_allowed(text, text) to authenticated;

create or replace function private.operational_evidence_path_allowed(p_path text, p_write boolean)
returns boolean language plpgsql stable set search_path = ''
as $$
declare
  parts text[];
  staged boolean;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  parts := string_to_array(p_path, '/');
  if array_length(parts, 1) is distinct from 4 or parts[1] !~ uuid_pattern or parts[3] !~ uuid_pattern
    or parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then
    return false;
  end if;
  staged := private.gate_staged_path_allowed(p_path, case when p_write then 'write' else 'read' end);
  return coalesce(staged, private.operational_evidence_allowed(parts[1]::uuid, parts[2], parts[3]::uuid, p_write));
end
$$;

create policy gate_evidence_discard on storage.objects for delete to authenticated
using (bucket_id = 'flowgrithm-operational-evidence' and owner_id = (select auth.uid())::text
  and private.gate_staged_path_allowed(name, 'discard'));

-- Exclude still-staged departure photos from the existing record gallery.
create or replace function private.project_record_evidence(p_project_id uuid, p_record_type text, p_record_id uuid)
returns table (file_name text, captured_at timestamptz, captured_by text)
language sql stable security definer set search_path = ''
as $$
  select split_part(o.name, '/', 4), o.created_at, coalesce(p.full_name, 'Former account')
  from storage.objects o
  left join public.profiles p on p.id::text = o.owner_id
  left join private.gate_evidence_slots slot on slot.object_key = o.name
  left join private.gate_evidence_batches b on b.id = slot.batch_id
  where o.bucket_id = 'flowgrithm-operational-evidence'
    and starts_with(o.name, p_project_id::text || '/' || p_record_type || '/' || p_record_id::text || '/')
    and (slot.batch_id is null or b.confirmed_at is not null)
    and private.operational_evidence_allowed(p_project_id, p_record_type, p_record_id, false)
  order by o.created_at desc, o.id
  limit 100;
$$;

create function private.confirm_gate_evidence(p_project_id uuid, p_batch_id uuid, p_phase text, p_visit_id uuid)
returns uuid language plpgsql set search_path = ''
as $$
declare
  batch private.gate_evidence_batches%rowtype;
begin
  select * into batch from private.gate_evidence_batches b
    where b.id = p_batch_id and b.project_id = p_project_id and b.owner_id = auth.uid()
      and b.phase = p_phase and b.confirmed_at is null and b.aborted_at is null and b.expires_at > clock_timestamp()
      and (p_phase = 'arrival' or b.target_visit_id = p_visit_id)
    for update;
  if not found then raise exception 'The photo upload has expired or belongs to another record.' using errcode = '22023'; end if;
  if not exists (select 1 from private.gate_evidence_slots slot where slot.batch_id = batch.id)
    or exists (
      select 1 from private.gate_evidence_slots slot where slot.batch_id = batch.id and not exists (
        select 1 from storage.objects o where o.bucket_id = 'flowgrithm-operational-evidence'
        and o.name = slot.object_key and o.owner_id = batch.owner_id::text
        and lower(o.metadata->>'mimetype') = case
          when slot.file_name like '%.png' then 'image/png'
          when slot.file_name like '%.webp' then 'image/webp'
          else 'image/jpeg'
        end
        and case when coalesce(o.metadata->>'size','') ~ '^[0-9]{1,6}$'
          then (o.metadata->>'size')::integer between 1 and 800000 else false end
      )
    ) then raise exception 'Upload all selected photos before saving the vehicle record.' using errcode = '22023'; end if;
  update private.gate_evidence_batches b set confirmed_at = clock_timestamp() where b.id = batch.id;
  return batch.target_visit_id;
end
$$;

create function private.gate_equipment_without_photos(p_project_id uuid, p_visit_id uuid)
returns uuid[] language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(m.asset_id order by m.asset_id), '{}')
  from public.op_equipment_movements m
  where m.project_id = p_project_id and m.visit_id = p_visit_id
    and private.operational_evidence_allowed(p_project_id, 'visit', p_visit_id, false)
    and not exists (
      select 1 from private.gate_evidence_batches b join private.gate_evidence_slots slot on slot.batch_id = b.id
      where b.project_id = m.project_id and b.target_visit_id = m.visit_id and b.confirmed_at is not null
        and slot.photo_kind = 'equipment_identification' and m.asset_id = any(slot.asset_ids)
    )
$$;
create function public.gate_equipment_without_photos(p_project_id uuid, p_visit_id uuid)
returns uuid[] language sql stable security invoker set search_path = ''
as $$ select private.gate_equipment_without_photos(p_project_id, p_visit_id); $$;
revoke all on function private.confirm_gate_evidence(uuid, uuid, text, uuid),
  private.gate_equipment_without_photos(uuid, uuid), public.gate_equipment_without_photos(uuid, uuid) from public, anon, authenticated;
grant execute on function private.gate_equipment_without_photos(uuid, uuid), public.gate_equipment_without_photos(uuid, uuid) to authenticated;

create function private.require_gate_evidence()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  submitted_batch uuid := nullif(current_setting('flowgrithm.gate_evidence_batch', true), '')::uuid;
  reason text := btrim(coalesce(current_setting('flowgrithm.gate_evidence_reason', true), ''));
  has_movement boolean;
begin
  -- Direct privileged historical imports are separate from application writes.
  if auth.uid() is null and current_setting('role', true) in ('none','postgres') then return new; end if;
  if tg_op = 'INSERT' then
    new.registration_source := 'manual';
    if submitted_batch is null and reason = '' then
      raise exception 'Add a photo or record why evidence could not be captured.' using errcode = '22023';
    end if;
    if submitted_batch is not null then
      new.id := private.confirm_gate_evidence(new.project_id, submitted_batch, 'arrival', null);
      if reason = '' and not exists (
        select 1 from private.gate_evidence_slots slot where slot.batch_id = submitted_batch
          and slot.photo_kind = 'vehicle'
      ) then raise exception 'Add a vehicle photo or record an exception.' using errcode = '22023'; end if;
      if reason = '' and new.purpose in ('plant-delivery','plant-collection') and not exists (
        select 1 from private.gate_evidence_slots slot where slot.batch_id = submitted_batch
          and slot.photo_kind = 'equipment_identification'
      ) then raise exception 'Add an equipment identification photo or record an exception.' using errcode = '22023'; end if;
    end if;
    new.arrival_evidence_status := case when reason = '' then 'photo_confirmed' else 'exception' end;
    new.arrival_evidence_exception := reason;
  elsif old.departed_at is null and new.departed_at is not null then
    if submitted_batch is not null then perform private.confirm_gate_evidence(new.project_id, submitted_batch, 'departure', new.id); end if;
    select exists(select 1 from public.op_equipment_movements m where m.project_id = new.project_id and m.visit_id = new.id) into has_movement;
    if reason = '' and cardinality(private.gate_equipment_without_photos(new.project_id, new.id)) > 0 then
      raise exception 'Add identification photos for the linked equipment or record an exception.' using errcode = '22023';
    end if;
    new.departure_evidence_status := case
      when reason <> '' then 'exception'
      when submitted_batch is not null then 'photo_confirmed'
      when has_movement then 'reused_photo'
      else 'not_required' end;
    new.departure_evidence_exception := reason;
  end if;
  return new;
end
$$;
revoke all on function private.require_gate_evidence() from public, anon, authenticated;
-- The arrival trigger runs after snapshot_approved_gate_load derives the true scheduled purpose.
create trigger zz_require_gate_arrival_evidence before insert on public.op_visits
  for each row execute function private.require_gate_evidence();
create trigger zz_require_gate_departure_evidence before update of departed_at on public.op_visits
  for each row execute function private.require_gate_evidence();

create function private.gate_validate_tagged_assets(p_project_id uuid, p_visit_id uuid, p_batch_id uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_batch_id is not null and exists (
    select 1 from private.gate_evidence_slots slot cross join lateral unnest(slot.asset_ids) as tagged(asset_id)
    where slot.batch_id = p_batch_id and not exists (
      select 1 from public.op_equipment_movements m where m.project_id = p_project_id
        and m.visit_id = p_visit_id and m.asset_id = tagged.asset_id
    )
  ) then raise exception 'Photo tags must match equipment linked to this visit.' using errcode = '22023'; end if;
end
$$;
revoke all on function private.gate_validate_tagged_assets(uuid, uuid, uuid) from public, anon, authenticated;

alter function private.write_gate_equipment(uuid, text, jsonb) rename to write_gate_equipment_before_evidence;
alter function private.write_project_operation(uuid, text, jsonb) rename to write_project_operation_before_evidence;
revoke all on function private.write_gate_equipment_before_evidence(uuid, text, jsonb),
  private.write_project_operation_before_evidence(uuid, text, jsonb) from public, anon, authenticated;

create function private.run_gate_evidence_write(p_project_id uuid, p_operation text, p_payload jsonb, p_legacy boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  result_id uuid;
  old_batch text := coalesce(current_setting('flowgrithm.gate_evidence_batch', true), '');
  old_reason text := coalesce(current_setting('flowgrithm.gate_evidence_reason', true), '');
  evidence_operation boolean := p_operation in ('record_gate_arrival','record_gate_departure','record_arrival','record_departure');
begin
  if evidence_operation then
    perform set_config('flowgrithm.gate_evidence_batch', coalesce(p_payload->>'evidence_batch_id',''), true);
    perform set_config('flowgrithm.gate_evidence_reason', coalesce(p_payload->>'evidence_exception_reason',''), true);
  end if;
  if p_legacy then
    result_id := private.write_project_operation_before_evidence(p_project_id, p_operation, p_payload);
  else
    result_id := private.write_gate_equipment_before_evidence(p_project_id, p_operation, p_payload);
  end if;
  if evidence_operation then
    perform private.gate_validate_tagged_assets(p_project_id, result_id, nullif(p_payload->>'evidence_batch_id','')::uuid);
    perform set_config('flowgrithm.gate_evidence_batch', old_batch, true);
    perform set_config('flowgrithm.gate_evidence_reason', old_reason, true);
  end if;
  return result_id;
end
$$;
revoke all on function private.run_gate_evidence_write(uuid, text, jsonb, boolean) from public, anon, authenticated;

create function private.write_gate_equipment(target_project_id uuid, operation text, payload jsonb)
returns uuid language sql security definer set search_path = ''
as $$ select private.run_gate_evidence_write(target_project_id, operation, payload, false); $$;
create function private.write_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid language sql security definer set search_path = ''
as $$ select private.run_gate_evidence_write(target_project_id, operation, payload, true); $$;
revoke all on function private.write_gate_equipment(uuid, text, jsonb), private.write_project_operation(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function private.write_gate_equipment(uuid, text, jsonb), private.write_project_operation(uuid, text, jsonb)
  to authenticated;

create or replace function public.write_gate_equipment(target_project_id uuid, operation text, payload jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select private.write_gate_equipment(target_project_id, operation, payload); $$;
create or replace function public.record_project_operation(target_project_id uuid, operation text, payload jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select private.write_project_operation(target_project_id, operation, payload); $$;
