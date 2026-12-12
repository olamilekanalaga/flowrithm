-- Each immutable Storage object belongs to a specific visit or equipment record.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flowgrithm-operational-evidence', 'flowgrithm-operational-evidence', false, 800000,
  array['image/jpeg', 'image/png', 'image/webp']);

create function private.operational_evidence_allowed(
  p_project_id uuid, p_record_type text, p_record_id uuid, p_write boolean
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.ops_read_allowed(p_project_id, 'gate')
    and (not p_write or private.can_write_project(p_project_id, case p_record_type
      when 'visit' then array['company_admin','site_manager','supervisor','traffic_marshal']::public.siteflow_role[]
      when 'equipment' then array['company_admin','site_manager','supervisor','traffic_marshal','procurement']::public.siteflow_role[]
    end))
    and case p_record_type
      when 'visit' then exists (select 1 from public.op_visits v where v.project_id = p_project_id and v.id = p_record_id)
      when 'equipment' then exists (select 1 from public.op_equipment_assets a where a.project_id = p_project_id and a.id = p_record_id)
      else false
    end;
$$;

create function private.operational_evidence_path_allowed(p_path text, p_write boolean)
returns boolean
language plpgsql stable
set search_path = ''
as $$
declare
  parts text[];
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  parts := string_to_array(p_path, '/');
  if array_length(parts, 1) is distinct from 4 or parts[1] !~ uuid_pattern or parts[3] !~ uuid_pattern
    or parts[4] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then
    return false;
  end if;
  return private.operational_evidence_allowed(parts[1]::uuid, parts[2], parts[3]::uuid, p_write);
end;
$$;

create policy flowgrithm_evidence_read on storage.objects for select to authenticated
using (bucket_id = 'flowgrithm-operational-evidence' and private.operational_evidence_path_allowed(name, false));

create policy flowgrithm_evidence_create on storage.objects for insert to authenticated
with check (bucket_id = 'flowgrithm-operational-evidence'
  and owner_id = (select auth.uid())::text and private.operational_evidence_path_allowed(name, true));

create function private.project_record_evidence(p_project_id uuid, p_record_type text, p_record_id uuid)
returns table (file_name text, captured_at timestamptz, captured_by text)
language sql stable security definer
set search_path = ''
as $$
  select split_part(o.name, '/', 4), o.created_at, coalesce(p.full_name, 'Former account')
  from storage.objects o
  left join public.profiles p on p.id::text = o.owner_id
  where o.bucket_id = 'flowgrithm-operational-evidence'
    and starts_with(o.name, p_project_id::text || '/' || p_record_type || '/' || p_record_id::text || '/')
    and private.operational_evidence_allowed(p_project_id, p_record_type, p_record_id, false)
  order by o.created_at desc, o.id
  limit 100;
$$;

create function public.project_record_evidence(p_project_id uuid, p_record_type text, p_record_id uuid)
returns table (file_name text, captured_at timestamptz, captured_by text)
language sql stable security invoker
set search_path = ''
as $$ select * from private.project_record_evidence(p_project_id, p_record_type, p_record_id); $$;

revoke all on function private.operational_evidence_allowed(uuid, text, uuid, boolean),
  private.operational_evidence_path_allowed(text, boolean), private.project_record_evidence(uuid, text, uuid),
  public.project_record_evidence(uuid, text, uuid) from public, anon, authenticated;
grant execute on function private.operational_evidence_allowed(uuid, text, uuid, boolean),
  private.operational_evidence_path_allowed(text, boolean), private.project_record_evidence(uuid, text, uuid),
  public.project_record_evidence(uuid, text, uuid) to authenticated;
