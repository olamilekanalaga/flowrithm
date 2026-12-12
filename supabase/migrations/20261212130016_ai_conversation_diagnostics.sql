-- Keep transcripts, technical diagnostics and investigation audit apart.
-- The read windows are provisional defaults. Business records and original evidence are independent.
create table private.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  project_id uuid not null,
  employee_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  transcript_expires_at timestamptz not null default (now() + interval '30 days'),
  metadata_expires_at timestamptz not null default (now() + interval '180 days'),
  foreign key (project_id,company_id) references public.projects(id,company_id) on delete cascade,
  unique (id,project_id,company_id),
  check (created_at < transcript_expires_at and transcript_expires_at <= metadata_expires_at)
);
create index ai_conversation_owner_idx on private.ai_conversations(employee_id, project_id, created_at desc);
create index ai_conversation_expiry_idx on private.ai_conversations(transcript_expires_at, metadata_expires_at);

create table private.ai_conversation_messages (
  conversation_id uuid not null references private.ai_conversations(id) on delete cascade,
  id uuid not null,
  sender text not null check (sender in ('user','assistant')),
  stored_body text not null check (char_length(stored_body) between 1 and 6000),
  had_redaction boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (conversation_id,id)
);
create index ai_conversation_message_timeline on private.ai_conversation_messages(conversation_id,created_at,id);

create table private.ai_conversation_evidence (
  conversation_id uuid not null,
  message_id uuid not null,
  record_type text not null check (record_type in ('visit','equipment')),
  record_id uuid not null,
  file_name text not null check (file_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'),
  linked_at timestamptz not null default clock_timestamp(),
  foreign key (conversation_id,message_id) references private.ai_conversation_messages(conversation_id,id) on delete cascade,
  primary key (conversation_id,message_id,record_type,record_id,file_name)
);

-- Technical function status records contain a typed identifier and an optional operational pointer.
-- Authoritative approval and execution still live in the normal business function audit.
create table private.ai_conversation_function_events (
  event_id uuid primary key,
  conversation_id uuid not null references private.ai_conversations(id) on delete cascade,
  function_key text not null check (function_key ~ '^[a-z][a-z0-9_.]{0,79}$'),
  phase text not null check (phase in ('proposed','confirmed','succeeded','failed')),
  operational_record_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  check (operational_record_id is null or phase = 'succeeded')
);
create index ai_conversation_functions_idx on private.ai_conversation_function_events(conversation_id,created_at);

create table private.ai_security_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default clock_timestamp(),
  project_id uuid,
  company_id uuid,
  conversation_id uuid,
  event_kind text not null check (event_kind in (
    'unauthorised_access','cross_company_access','prompt_injection','repeated_permission_violation','usage_spike',
    'function_failure','action_failure','invalid_model_output','duplicate_submission','invitation_abuse','subscription_abuse',
    'provider_error','security_incident'
  )),
  reason_code text not null check (reason_code in (
    'permission_denied','scope_mismatch','input_policy_failed','limit_exceeded','unavailable','validation_failed',
    'duplicate','timeout','configuration','unexpected','manual_report'
  )),
  check ((project_id is null) = (company_id is null)),
  check (conversation_id is null or project_id is not null)
);
create index ai_security_event_scope_idx on private.ai_security_events(company_id,project_id,occurred_at desc);
create index ai_security_event_time_idx on private.ai_security_events(occurred_at desc);

-- A separate designated investigator and approver are required. No assignments are seeded.
create table private.ai_investigation_permissions (
  user_id uuid not null references auth.users(id) on delete cascade,
  permission text not null check (permission in ('investigate','approve')),
  granted_at timestamptz not null default clock_timestamp(),
  primary key (user_id,permission)
);
create table private.ai_investigations (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  company_id uuid not null,
  project_id uuid not null,
  requester_id uuid not null,
  request_reason text not null check (char_length(btrim(request_reason)) between 12 and 500),
  case_reference text not null check (case_reference ~ '^(INC|SUP|BUG)-[0-9]{1,12}$'),
  requested_minutes integer not null check (requested_minutes between 5 and 30),
  requested_at timestamptz not null default clock_timestamp(),
  decision text not null default 'pending' check (decision in ('pending','approved','denied','revoked','expired')),
  approved_by uuid,
  approved_at timestamptz,
  access_expires_at timestamptz,
  foreign key (conversation_id,project_id,company_id) references private.ai_conversations(id,project_id,company_id) on delete cascade,
  check (approved_by is null or approved_by <> requester_id)
);
create index ai_investigations_requester_idx on private.ai_investigations(requester_id,requested_at desc);
create unique index ai_investigations_pending_per_subject_idx on private.ai_investigations(requester_id,conversation_id)
  where decision = 'pending';

-- Retained independently of deleted transcripts. No message text or attachment URL is logged.
create table private.ai_investigation_audit (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null,
  company_id uuid not null,
  project_id uuid not null,
  conversation_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('request','approve','deny','revoke','expire','read_content')),
  reason text not null,
  case_reference text not null,
  occurred_at timestamptz not null default clock_timestamp(),
  access_expires_at timestamptz,
  message_ids uuid[] not null default '{}'
);
create index ai_investigation_audit_case_idx on private.ai_investigation_audit(investigation_id,occurred_at);
create index ai_investigation_audit_time_idx on private.ai_investigation_audit(occurred_at);

alter table private.ai_conversations enable row level security;
alter table private.ai_conversation_messages enable row level security;
alter table private.ai_conversation_evidence enable row level security;
alter table private.ai_conversation_function_events enable row level security;
alter table private.ai_security_events enable row level security;
alter table private.ai_investigation_permissions enable row level security;
alter table private.ai_investigations enable row level security;
alter table private.ai_investigation_audit enable row level security;
revoke all on private.ai_conversations,private.ai_conversation_messages,private.ai_conversation_evidence,
  private.ai_conversation_function_events,private.ai_security_events,private.ai_investigation_permissions,
  private.ai_investigations,private.ai_investigation_audit from public,anon,authenticated,service_role;

-- Recognisable credentials are removed before any body or support reason is written.
-- Credential-labelled prose is replaced as a whole to avoid partially redacting quoted passwords.
create function private.redact_ai_input(p_text text)
returns text language plpgsql immutable strict set search_path = ''
as $$
declare
  result text := p_text;
begin
  if result ~* $credential$(password|passwd|passphrase|api[ _-]*key|client[ _-]*secret|access[ _-]*token|invite[ _-]*code|invitation[ _-]*code|credential)[[:space:]]*["']?[[:space:]]*([:=]|(is|was)[[:space:]])$credential$ then
    return '[credential omitted]';
  end if;
  result := regexp_replace(result,
    $credential$([a-z][a-z0-9+.-]*://[^[:space:]/@]+:[^[:space:]/@]+@|bearer[[:space:]]+[^[:space:]<>"']+|sb_secret_[a-z0-9_-]+|sk-[a-z0-9_-]{12,}|gh[oprsu]_[a-z0-9_]{20,}|github_pat_[a-z0-9_]{20,}|eyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+)$credential$,
    '[credential omitted]','gi');
  -- Flowgrithm uses a 32-byte token in /join/<token> or /join#<token>.
  return regexp_replace(result,$credential$(/join[/#][^[:space:]<>"']+|\m[0-9a-f]{64}\M)$credential$,'[credential omitted]','gi');
end
$$;

create function private.ai_can_read_own(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.ai_conversations c where c.id = p_conversation_id
    and c.employee_id = (select auth.uid()) and c.transcript_expires_at > now()
    and private.can_read_project(c.project_id))
$$;

create function private.begin_ai_conversation(p_project_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  scope_company uuid;
  conversation uuid;
begin
  select company_id into scope_company from public.projects where id = p_project_id;
  if not coalesce(private.ai_has_scope_access(scope_company,p_project_id),false) or not private.can_write_project(p_project_id) then
    raise exception 'Ask Flowgrithm is unavailable in this project.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,516316));
  if (select count(*) from private.ai_conversations c where c.employee_id=auth.uid()
        and c.created_at > now()-interval '1 day') >= 100 then
    raise exception 'Conversation creation limit reached.' using errcode = '54000';
  end if;
  insert into private.ai_conversations(company_id,project_id,employee_id)
  values (scope_company,p_project_id,auth.uid()) returning id into conversation;
  return conversation;
end
$$;

create function private.append_ai_user_message(p_conversation_id uuid,p_message_id uuid,p_body text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  c private.ai_conversations%rowtype;
  clean text;
begin
  if not private.ai_can_read_own(p_conversation_id) then
    raise exception 'Conversation unavailable.' using errcode='42501';
  end if;
  select * into c from private.ai_conversations where id=p_conversation_id for update;
  if not found or not coalesce(private.ai_has_scope_access(c.company_id,c.project_id),false)
    or not private.can_write_project(c.project_id) then
    raise exception 'Ask Flowgrithm is unavailable in this project.' using errcode='42501';
  end if;
  if p_message_id is null or p_body is null or char_length(btrim(p_body)) not between 1 and 6000 then
    raise exception 'Enter a message of up to 6,000 characters.' using errcode='22023';
  end if;
  clean := private.redact_ai_input(btrim(p_body));
  if exists(select 1 from private.ai_conversation_messages m where m.conversation_id=c.id and m.id=p_message_id) then
    if exists(select 1 from private.ai_conversation_messages m where m.conversation_id=c.id and m.id=p_message_id
      and m.sender='user' and m.stored_body=clean) then return p_message_id; end if;
    raise exception 'This message identifier has already been used.' using errcode='23505';
  end if;
  if (select count(*) from private.ai_conversation_messages m where m.conversation_id=c.id) >= 500 then
    raise exception 'Start a new conversation to continue.' using errcode='54000';
  end if;
  insert into private.ai_conversation_messages(conversation_id,id,sender,stored_body,had_redaction)
  values (c.id,p_message_id,'user',clean,clean<>btrim(p_body));
  return p_message_id;
end
$$;

create function private.add_ai_existing_evidence(
  p_conversation_id uuid,p_message_id uuid,p_record_type text,p_record_id uuid,p_file_name text
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  c private.ai_conversations%rowtype;
begin
  if not private.ai_can_read_own(p_conversation_id) then
    raise exception 'Conversation unavailable.' using errcode='42501';
  end if;
  select * into c from private.ai_conversations where id=p_conversation_id for update;
  if not found or not coalesce(private.ai_has_scope_access(c.company_id,c.project_id),false)
    or not private.can_write_project(c.project_id) then
    raise exception 'Ask Flowgrithm is unavailable in this project.' using errcode='42501';
  end if;
  if not exists (select 1 from private.ai_conversation_messages m where m.conversation_id=c.id and m.id=p_message_id and m.sender='user')
    or not exists (select 1 from private.project_record_evidence(c.project_id,p_record_type,p_record_id) e where e.file_name=p_file_name) then
    raise exception 'Select evidence already available in this project.' using errcode='42501';
  end if;
  if exists(select 1 from private.ai_conversation_evidence ref where ref.conversation_id=c.id and ref.message_id=p_message_id
    and ref.record_type=p_record_type and ref.record_id=p_record_id and ref.file_name=p_file_name) then return true; end if;
  if (select count(*) from private.ai_conversation_evidence ref where ref.conversation_id=c.id and ref.message_id=p_message_id) >= 4 then
    raise exception 'A message can reference up to four photos.' using errcode='54000';
  end if;
  insert into private.ai_conversation_evidence(conversation_id,message_id,record_type,record_id,file_name)
  values (c.id,p_message_id,p_record_type,p_record_id,p_file_name);
  return true;
end
$$;

create function private.my_ai_conversations(p_project_id uuid)
returns table (id uuid,created_at timestamptz,transcript_expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id,c.created_at,c.transcript_expires_at from private.ai_conversations c
    where c.project_id=p_project_id and c.employee_id=(select auth.uid())
      and c.metadata_expires_at > now() and private.can_read_project(c.project_id)
    order by c.created_at desc,c.id desc limit 50
$$;

create function private.read_own_ai_conversation(p_conversation_id uuid,p_before timestamptz,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  result jsonb;
begin
  if not private.ai_can_read_own(p_conversation_id) then raise exception 'Conversation unavailable.' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'sender',m.sender,'body',m.stored_body,'redacted',m.had_redaction,'created_at',m.created_at,
    'evidence',coalesce((
      select jsonb_agg(jsonb_build_object('record_type',e.record_type,'record_id',e.record_id,'file_name',e.file_name))
      from private.ai_conversation_evidence e where e.conversation_id=m.conversation_id and e.message_id=m.id
        and exists(select 1 from private.project_record_evidence(c.project_id,e.record_type,e.record_id) photo where photo.file_name=e.file_name)
    ),'[]'::jsonb)
  ) order by m.created_at,m.id),'[]'::jsonb) into result
  from (select log.* from private.ai_conversation_messages log where log.conversation_id=p_conversation_id
     and (p_before is null or log.created_at < p_before)
     order by log.created_at desc,log.id desc limit greatest(1,least(100,coalesce(p_limit,50)))) m
  join private.ai_conversations c on c.id=m.conversation_id;
  return result;
end
$$;

-- This writer is for a trusted backend only, after it has cleared usage and function authorization.
-- It never accepts an invitation secret/action argument dump, provider credential or media blob.
create function private.record_ai_turn_result(
  p_conversation_id uuid,p_message_id uuid,p_response text,p_event_id uuid,p_function_key text,p_phase text,p_record_id uuid
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  clean text;
begin
  perform 1 from private.ai_conversations c where c.id=p_conversation_id and c.transcript_expires_at > now()
    and private.ai_current_entitlement(c.company_id,c.project_id,c.employee_id,now()) is not null
    for update;
  if not found then raise exception 'Conversation unavailable.' using errcode='42501'; end if;
  if p_message_id is null or p_response is null or char_length(btrim(p_response)) not between 1 and 6000 then
    raise exception 'Invalid assistant result.' using errcode='22023';
  end if;
  clean := private.redact_ai_input(btrim(p_response));
  if exists(select 1 from private.ai_conversation_messages m where m.conversation_id=p_conversation_id and m.id=p_message_id
    and (m.sender<>'assistant' or m.stored_body<>clean)) then
      raise exception 'This message identifier has already been used.' using errcode='23505';
  end if;
  if not exists(select 1 from private.ai_conversation_messages m where m.conversation_id=p_conversation_id and m.id=p_message_id)
     and (select count(*) from private.ai_conversation_messages m where m.conversation_id=p_conversation_id) >= 500 then
      raise exception 'Start a new conversation to continue.' using errcode='54000';
  end if;
  insert into private.ai_conversation_messages(conversation_id,id,sender,stored_body,had_redaction)
  values (p_conversation_id,p_message_id,'assistant',clean,clean<>btrim(p_response))
  on conflict do nothing;
  if p_event_id is not null then
    insert into private.ai_conversation_function_events(event_id,conversation_id,function_key,phase,operational_record_id)
    values (p_event_id,p_conversation_id,p_function_key,p_phase,p_record_id) on conflict do nothing;
    if not exists(select 1 from private.ai_conversation_function_events e where e.event_id=p_event_id
      and e.conversation_id=p_conversation_id and e.function_key=p_function_key and e.phase=p_phase
      and e.operational_record_id is not distinct from p_record_id) then
      raise exception 'This function event identifier has already been used.' using errcode='23505';
    end if;
  end if;
  return p_message_id;
end
$$;

create function private.report_ai_diagnostic(p_event_kind text,p_reason_code text,p_project_id uuid,p_conversation_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  scope_company uuid;
  event uuid;
begin
  if p_project_id is not null then
    select company_id into scope_company from public.projects where id=p_project_id;
    if not found then raise exception 'Unknown project.' using errcode='22023'; end if;
  end if;
  if p_conversation_id is not null and not exists(select 1 from private.ai_conversations c where c.id=p_conversation_id and c.project_id=p_project_id) then
    raise exception 'Diagnostic scope mismatch.' using errcode='22023';
  end if;
  insert into private.ai_security_events(project_id,company_id,conversation_id,event_kind,reason_code)
  values (p_project_id,scope_company,p_conversation_id,p_event_kind,p_reason_code) returning id into event;
  return event;
end
$$;

create function private.platform_ai_diagnostics(p_company_id uuid,p_project_id uuid,p_limit integer)
returns table (id uuid,occurred_at timestamptz,company_id uuid,project_id uuid,conversation_id uuid,event_kind text,reason_code text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_platform_owner() then raise exception 'Diagnostics unavailable.' using errcode='42501'; end if;
  return query select e.id,e.occurred_at,e.company_id,e.project_id,e.conversation_id,e.event_kind,e.reason_code
    from private.ai_security_events e where (p_company_id is null or e.company_id=p_company_id)
      and (p_project_id is null or e.project_id=p_project_id) and e.occurred_at>now()-interval '90 days'
    order by e.occurred_at desc,e.id desc limit greatest(1,least(200,coalesce(p_limit,100)));
end
$$;

create function private.ai_investigation_allowed(p_permission text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt()->>'aal')='aal2',false) and private.is_platform_owner()
    and exists(select 1 from private.ai_investigation_permissions a where a.user_id=(select auth.uid()) and a.permission=p_permission)
$$;

create function private.audit_ai_investigation(
  p_case private.ai_investigations,p_action text,p_message_ids uuid[] default '{}'
)
returns void language sql set search_path = ''
as $$
  insert into private.ai_investigation_audit(investigation_id,company_id,project_id,conversation_id,actor_id,
    action,reason,case_reference,access_expires_at,message_ids)
  values (p_case.id,p_case.company_id,p_case.project_id,p_case.conversation_id,auth.uid(),
    p_action,p_case.request_reason,p_case.case_reference,p_case.access_expires_at,p_message_ids);
$$;

create function private.request_ai_investigation(
  p_company_id uuid,p_project_id uuid,p_conversation_id uuid,p_reason text,p_case_reference text,p_duration_minutes integer
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  investigation private.ai_investigations%rowtype;
begin
  if not private.ai_investigation_allowed('investigate') then
    raise exception 'Investigation requires a designated investigator and strong authentication.' using errcode='42501';
  end if;
  if not exists(select 1 from private.ai_conversations c where c.id=p_conversation_id and c.company_id=p_company_id
    and c.project_id=p_project_id and c.transcript_expires_at>clock_timestamp()) then
    raise exception 'Conversation unavailable for this scope.' using errcode='42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 12 and 500
    or p_case_reference is null or p_case_reference !~ '^(INC|SUP|BUG)-[0-9]{1,12}$'
    or p_duration_minutes is null or p_duration_minutes not between 5 and 30 then
    raise exception 'Enter a specific reason, a case reference and an access window of 5–30 minutes.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_conversation_id::text,516317));
  for investigation in
    update private.ai_investigations i set decision='expired'
      where i.requester_id=auth.uid() and i.conversation_id=p_conversation_id and i.decision='pending'
        and i.requested_at<=clock_timestamp()-interval '1 day'
      returning i.*
  loop
    perform private.audit_ai_investigation(investigation,'expire');
  end loop;
  insert into private.ai_investigations(conversation_id,company_id,project_id,requester_id,request_reason,case_reference,requested_minutes)
    values (p_conversation_id,p_company_id,p_project_id,auth.uid(),private.redact_ai_input(btrim(p_reason)),p_case_reference,p_duration_minutes)
    returning * into investigation;
  perform private.audit_ai_investigation(investigation,'request');
  return investigation.id;
end
$$;

create function private.decide_ai_investigation(p_investigation_id uuid,p_decision text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  investigation private.ai_investigations%rowtype;
  transcript_end timestamptz;
begin
  if not private.ai_investigation_allowed('approve') then
    raise exception 'Investigation approval requires a designated approver and strong authentication.' using errcode='42501';
  end if;
  if p_decision is null or p_decision not in ('approve','deny') then
    raise exception 'Choose approval or denial.' using errcode='22023';
  end if;
  select * into investigation from private.ai_investigations i where i.id=p_investigation_id for update;
  if not found or investigation.requester_id=auth.uid() or investigation.decision<>'pending'
    or investigation.requested_at<=clock_timestamp()-interval '1 day' then
    raise exception 'Investigation is unavailable for review.' using errcode='42501';
  end if;
  if p_decision='approve' then
    select c.transcript_expires_at into transcript_end from private.ai_conversations c where c.id=investigation.conversation_id;
    if transcript_end<=clock_timestamp() then raise exception 'The transcript has expired.' using errcode='42501'; end if;
    update private.ai_investigations i set decision='approved',approved_by=auth.uid(),approved_at=clock_timestamp(),
      access_expires_at=least(transcript_end,clock_timestamp()+make_interval(mins=>investigation.requested_minutes))
      where i.id=investigation.id returning * into investigation;
  else
    update private.ai_investigations i set decision='denied' where i.id=investigation.id returning * into investigation;
  end if;
  perform private.audit_ai_investigation(investigation,p_decision);
  return investigation.decision;
end
$$;

create function private.revoke_ai_investigation(p_investigation_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  investigation private.ai_investigations%rowtype;
begin
  select * into investigation from private.ai_investigations i where i.id=p_investigation_id for update;
  if not found or not (private.ai_investigation_allowed('approve')
    or (private.ai_investigation_allowed('investigate') and investigation.requester_id=auth.uid())) then
    raise exception 'Investigation unavailable.' using errcode='42501';
  end if;
  if investigation.decision not in ('pending','approved') then return false; end if;
  update private.ai_investigations i set decision='revoked' where i.id=investigation.id returning * into investigation;
  perform private.audit_ai_investigation(investigation,'revoke');
  return true;
end
$$;

create function private.read_ai_investigation(p_investigation_id uuid,p_before timestamptz,p_limit integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  investigation private.ai_investigations%rowtype;
  result jsonb;
  read_messages uuid[];
begin
  if not private.ai_investigation_allowed('investigate') then
    raise exception 'Investigation unavailable.' using errcode='42501';
  end if;
  -- Serialize retrieval against revocation. The response and its audit share a transaction.
  select * into investigation from private.ai_investigations i where i.id=p_investigation_id for share;
  if not found or investigation.requester_id<>auth.uid() or investigation.decision<>'approved'
    or investigation.access_expires_at<=clock_timestamp()
    or not exists(select 1 from private.ai_conversations c where c.id=investigation.conversation_id
      and c.project_id=investigation.project_id and c.company_id=investigation.company_id
      and c.transcript_expires_at>clock_timestamp()) then
    raise exception 'Investigation unavailable or expired.' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id',m.id,'sender',m.sender,'body',m.stored_body,'redacted',m.had_redaction,'created_at',m.created_at
    ) order by m.created_at,m.id),'[]'::jsonb), coalesce(array_agg(m.id order by m.created_at,m.id),'{}')
    into result,read_messages
    from (select log.* from private.ai_conversation_messages log where log.conversation_id=investigation.conversation_id
      and (p_before is null or log.created_at<p_before)
      order by log.created_at desc,log.id desc limit greatest(1,least(100,coalesce(p_limit,25)))) m;
  perform private.audit_ai_investigation(investigation,'read_content',read_messages);
  return result;
end
$$;

create function private.platform_ai_investigations(p_company_id uuid,p_project_id uuid)
returns table (id uuid,company_id uuid,project_id uuid,conversation_id uuid,case_reference text,request_reason text,
  requested_by uuid,approved_by uuid,requested_at timestamptz,decision text,access_expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.ai_investigation_allowed('investigate') or private.ai_investigation_allowed('approve')) then
    raise exception 'Investigations unavailable.' using errcode='42501';
  end if;
  return query select i.id,i.company_id,i.project_id,i.conversation_id,i.case_reference,i.request_reason,i.requester_id,
    i.approved_by,i.requested_at,
    case when i.decision='approved' and i.access_expires_at<=now() then 'expired'
      when i.decision='pending' and i.requested_at<=now()-interval '1 day' then 'expired' else i.decision end,i.access_expires_at
    from private.ai_investigations i where (p_company_id is null or i.company_id=p_company_id)
      and (p_project_id is null or i.project_id=p_project_id)
      and (i.requester_id=auth.uid() or private.ai_investigation_allowed('approve'))
    order by i.requested_at desc,i.id desc limit 100;
end
$$;

create function private.platform_ai_investigation_history(p_investigation_id uuid)
returns table (action text,occurred_at timestamptz,actor_id uuid,company_id uuid,project_id uuid,conversation_id uuid,
  case_reference text,reason text,message_ids uuid[],access_expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.ai_investigation_allowed('approve') or (private.ai_investigation_allowed('investigate') and exists(
    select 1 from private.ai_investigation_audit a where a.investigation_id=p_investigation_id and a.actor_id=auth.uid() and a.action='request'
  ))) then raise exception 'Investigation audit unavailable.' using errcode='42501'; end if;
  return query select a.action,a.occurred_at,a.actor_id,a.company_id,a.project_id,a.conversation_id,a.case_reference,a.reason,
    a.message_ids,a.access_expires_at from private.ai_investigation_audit a where a.investigation_id=p_investigation_id
      and a.occurred_at>now()-interval '365 days'
    order by a.occurred_at desc,a.id desc limit 200;
end
$$;

-- A service-side job can delete bounded batches. Read gates apply immediately at expiry independently of that job.
create function private.purge_expired_ai_data(p_limit integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  batch_size integer := greatest(1,least(5000,coalesce(p_limit,1000)));
  removed_content integer;
  removed_metadata integer;
  removed_events integer;
  removed_functions integer;
  removed_audit integer;
begin
  delete from private.ai_conversation_messages m where (m.conversation_id,m.id) in (
    select x.conversation_id,x.id from private.ai_conversation_messages x join private.ai_conversations c on c.id=x.conversation_id
      where c.transcript_expires_at<=now() order by c.transcript_expires_at,x.id limit batch_size
  );
  get diagnostics removed_content=row_count;
  delete from private.ai_conversations c where c.id in (
    select x.id from private.ai_conversations x where x.metadata_expires_at<=now() order by x.metadata_expires_at limit batch_size
  );
  get diagnostics removed_metadata=row_count;
  delete from private.ai_security_events e where e.id in (
    select x.id from private.ai_security_events x where x.occurred_at<=now()-interval '90 days' order by x.occurred_at limit batch_size
  );
  get diagnostics removed_events=row_count;
  delete from private.ai_conversation_function_events e where e.event_id in (
    select x.event_id from private.ai_conversation_function_events x where x.created_at<=now()-interval '90 days'
      order by x.created_at limit batch_size
  );
  get diagnostics removed_functions=row_count;
  delete from private.ai_investigation_audit a where a.id in (
    select x.id from private.ai_investigation_audit x where x.occurred_at<=now()-interval '365 days' order by x.occurred_at limit batch_size
  );
  get diagnostics removed_audit=row_count;
  return jsonb_build_object('content',removed_content,'metadata',removed_metadata,'technical_logs',removed_events,'function_events',removed_functions,
    'investigation_audit',removed_audit);
end
$$;

-- Expose only purpose-built RPCs. Helper functions have no client grants.
grant usage on schema private to service_role;
revoke all on function private.redact_ai_input(text),private.ai_can_read_own(uuid),
  private.ai_investigation_allowed(text),private.audit_ai_investigation(private.ai_investigations,text,uuid[])
  from public,anon,authenticated,service_role;

create function public.begin_ai_conversation(p_project_id uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.begin_ai_conversation(p_project_id); $$;
revoke all on function public.begin_ai_conversation(uuid),private.begin_ai_conversation(uuid) from public,anon,authenticated,service_role;
grant execute on function public.begin_ai_conversation(uuid),private.begin_ai_conversation(uuid) to authenticated;

create function public.append_ai_user_message(p_conversation_id uuid,p_message_id uuid,p_body text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.append_ai_user_message(p_conversation_id,p_message_id,p_body); $$;
revoke all on function public.append_ai_user_message(uuid,uuid,text),private.append_ai_user_message(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.append_ai_user_message(uuid,uuid,text),private.append_ai_user_message(uuid,uuid,text) to authenticated;

create function public.add_ai_existing_evidence(p_conversation_id uuid,p_message_id uuid,p_record_type text,p_record_id uuid,p_file_name text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.add_ai_existing_evidence(p_conversation_id,p_message_id,p_record_type,p_record_id,p_file_name); $$;
revoke all on function public.add_ai_existing_evidence(uuid,uuid,text,uuid,text),private.add_ai_existing_evidence(uuid,uuid,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.add_ai_existing_evidence(uuid,uuid,text,uuid,text),private.add_ai_existing_evidence(uuid,uuid,text,uuid,text) to authenticated;

create function public.my_ai_conversations(p_project_id uuid)
returns table (id uuid,created_at timestamptz,transcript_expires_at timestamptz) language sql stable security invoker set search_path = ''
as $$ select * from private.my_ai_conversations(p_project_id); $$;
revoke all on function public.my_ai_conversations(uuid),private.my_ai_conversations(uuid) from public,anon,authenticated,service_role;
grant execute on function public.my_ai_conversations(uuid),private.my_ai_conversations(uuid) to authenticated;

create function public.read_own_ai_conversation(p_conversation_id uuid,p_before timestamptz default null,p_limit integer default 50)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.read_own_ai_conversation(p_conversation_id,p_before,p_limit); $$;
revoke all on function public.read_own_ai_conversation(uuid,timestamptz,integer),private.read_own_ai_conversation(uuid,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_own_ai_conversation(uuid,timestamptz,integer),private.read_own_ai_conversation(uuid,timestamptz,integer) to authenticated;

create function public.record_ai_turn_result(p_conversation_id uuid,p_message_id uuid,p_response text,p_event_id uuid default null,p_function_key text default null,p_phase text default null,p_record_id uuid default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.record_ai_turn_result(p_conversation_id,p_message_id,p_response,p_event_id,p_function_key,p_phase,p_record_id); $$;
revoke all on function public.record_ai_turn_result(uuid,uuid,text,uuid,text,text,uuid),private.record_ai_turn_result(uuid,uuid,text,uuid,text,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.record_ai_turn_result(uuid,uuid,text,uuid,text,text,uuid),private.record_ai_turn_result(uuid,uuid,text,uuid,text,text,uuid) to service_role;

create function public.report_ai_diagnostic(p_event_kind text,p_reason_code text,p_project_id uuid default null,p_conversation_id uuid default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.report_ai_diagnostic(p_event_kind,p_reason_code,p_project_id,p_conversation_id); $$;
revoke all on function public.report_ai_diagnostic(text,text,uuid,uuid),private.report_ai_diagnostic(text,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.report_ai_diagnostic(text,text,uuid,uuid),private.report_ai_diagnostic(text,text,uuid,uuid) to service_role;

create function public.platform_ai_diagnostics(p_company_id uuid default null,p_project_id uuid default null,p_limit integer default 100)
returns table (id uuid,occurred_at timestamptz,company_id uuid,project_id uuid,conversation_id uuid,event_kind text,reason_code text) language sql stable security invoker set search_path = ''
as $$ select * from private.platform_ai_diagnostics(p_company_id,p_project_id,p_limit); $$;
revoke all on function public.platform_ai_diagnostics(uuid,uuid,integer),private.platform_ai_diagnostics(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.platform_ai_diagnostics(uuid,uuid,integer),private.platform_ai_diagnostics(uuid,uuid,integer) to authenticated;

create function public.request_ai_investigation(p_company_id uuid,p_project_id uuid,p_conversation_id uuid,p_reason text,p_case_reference text,p_duration_minutes integer)
returns uuid language sql security invoker set search_path = ''
as $$ select private.request_ai_investigation(p_company_id,p_project_id,p_conversation_id,p_reason,p_case_reference,p_duration_minutes); $$;
revoke all on function public.request_ai_investigation(uuid,uuid,uuid,text,text,integer),private.request_ai_investigation(uuid,uuid,uuid,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.request_ai_investigation(uuid,uuid,uuid,text,text,integer),private.request_ai_investigation(uuid,uuid,uuid,text,text,integer) to authenticated;

create function public.decide_ai_investigation(p_investigation_id uuid,p_decision text)
returns text language sql security invoker set search_path = ''
as $$ select private.decide_ai_investigation(p_investigation_id,p_decision); $$;
revoke all on function public.decide_ai_investigation(uuid,text),private.decide_ai_investigation(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.decide_ai_investigation(uuid,text),private.decide_ai_investigation(uuid,text) to authenticated;

create function public.revoke_ai_investigation(p_investigation_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select private.revoke_ai_investigation(p_investigation_id); $$;
revoke all on function public.revoke_ai_investigation(uuid),private.revoke_ai_investigation(uuid) from public,anon,authenticated,service_role;
grant execute on function public.revoke_ai_investigation(uuid),private.revoke_ai_investigation(uuid) to authenticated;

create function public.read_ai_investigation(p_investigation_id uuid,p_before timestamptz default null,p_limit integer default 25)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.read_ai_investigation(p_investigation_id,p_before,p_limit); $$;
revoke all on function public.read_ai_investigation(uuid,timestamptz,integer),private.read_ai_investigation(uuid,timestamptz,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_ai_investigation(uuid,timestamptz,integer),private.read_ai_investigation(uuid,timestamptz,integer) to authenticated;

create function public.platform_ai_investigations(p_company_id uuid default null,p_project_id uuid default null)
returns table (id uuid,company_id uuid,project_id uuid,conversation_id uuid,case_reference text,request_reason text,requested_by uuid,approved_by uuid,requested_at timestamptz,decision text,access_expires_at timestamptz) language sql stable security invoker set search_path = ''
as $$ select * from private.platform_ai_investigations(p_company_id,p_project_id); $$;
revoke all on function public.platform_ai_investigations(uuid,uuid),private.platform_ai_investigations(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.platform_ai_investigations(uuid,uuid),private.platform_ai_investigations(uuid,uuid) to authenticated;

create function public.platform_ai_investigation_history(p_investigation_id uuid)
returns table (action text,occurred_at timestamptz,actor_id uuid,company_id uuid,project_id uuid,conversation_id uuid,case_reference text,reason text,message_ids uuid[],access_expires_at timestamptz) language sql stable security invoker set search_path = ''
as $$ select * from private.platform_ai_investigation_history(p_investigation_id); $$;
revoke all on function public.platform_ai_investigation_history(uuid),private.platform_ai_investigation_history(uuid) from public,anon,authenticated,service_role;
grant execute on function public.platform_ai_investigation_history(uuid),private.platform_ai_investigation_history(uuid) to authenticated;

create function public.purge_expired_ai_data(p_limit integer default 1000)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.purge_expired_ai_data(p_limit); $$;
revoke all on function public.purge_expired_ai_data(integer),private.purge_expired_ai_data(integer) from public,anon,authenticated,service_role;
grant execute on function public.purge_expired_ai_data(integer),private.purge_expired_ai_data(integer) to service_role;
