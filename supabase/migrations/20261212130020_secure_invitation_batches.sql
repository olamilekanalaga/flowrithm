-- Batch issuance for a future secure, human-confirmed application handoff.
-- The existing generator retains responsibility for entropy, hashing and lifecycle rules.
create table private.project_invitation_batches (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  unique (actor_id, request_id)
);
alter table private.project_invitation_batches enable row level security;
revoke all on table private.project_invitation_batches from public, anon, authenticated, service_role;

create function private.create_project_invitation_batch(
  p_request_id uuid, p_project_id uuid, p_requested_role public.siteflow_role,
  p_count integer, p_invited_email text, p_expires_at timestamptz
)
returns table (invitation_id uuid, invite_token text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_company uuid := private.workflow_project_company(p_project_id);
  v_email text := nullif(pg_catalog.btrim(p_invited_email), '');
  v_expiry timestamptz := coalesce(p_expires_at, pg_catalog.clock_timestamp() + interval '7 days');
  v_batch uuid;
begin
  if v_company is null
    or not private.has_company_role(v_company, array['company_admin'::public.siteflow_role])
    or not private.can_write_project(p_project_id, array['company_admin'::public.siteflow_role]) then
    raise exception 'An authorised company administrator and an active project subscription are required.' using errcode = '42501';
  end if;
  if p_request_id is null or p_count is null or p_count < 1 or p_count > 20
    or p_requested_role is null or p_requested_role = 'company_admin'
    or (p_count <> 1 and v_email is not null) then
    raise exception 'Confirm 1 to 20 invitations for a project role. Bind an email only for a single invitation.' using errcode = '22023';
  end if;

  insert into private.project_invitation_batches(actor_id, project_id, request_id)
    values (v_actor, p_project_id, p_request_id)
    on conflict (actor_id, request_id) do nothing
    returning id into v_batch;
  if v_batch is null then
    raise exception 'This confirmation was already processed. Review the invitation list for its status.' using errcode = '23505';
  end if;

  for i in 1..p_count loop
    return query
      select issued.invitation_id, issued.invite_token, issued.expires_at
      from private.create_project_invitation(p_project_id, v_email, p_requested_role, v_expiry) issued;
  end loop;

  perform private.workflow_audit(v_actor, v_company, p_project_id, 'project_invitation_batch_created',
    'project_invitation_batch', v_batch,
    pg_catalog.jsonb_build_object('count', p_count, 'assigned_role', p_requested_role));
end;
$$;

-- Plaintext is returned only for a successful first execution. The application
-- handoff must never return tokens to a model, assistant history or analytics.
create function public.create_project_invitation_batch(
  p_request_id uuid, p_project_id uuid, p_requested_role public.siteflow_role,
  p_count integer, p_invited_email text default null, p_expires_at timestamptz default null
)
returns table (invitation_id uuid, invite_token text, expires_at timestamptz)
language sql security invoker set search_path = ''
as $$
  select * from private.create_project_invitation_batch(
    p_request_id, p_project_id, p_requested_role, p_count, p_invited_email, p_expires_at
  )
$$;

revoke all on function private.create_project_invitation_batch(uuid, uuid, public.siteflow_role, integer, text, timestamptz),
  public.create_project_invitation_batch(uuid, uuid, public.siteflow_role, integer, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function private.create_project_invitation_batch(uuid, uuid, public.siteflow_role, integer, text, timestamptz),
  public.create_project_invitation_batch(uuid, uuid, public.siteflow_role, integer, text, timestamptz)
  to authenticated;
