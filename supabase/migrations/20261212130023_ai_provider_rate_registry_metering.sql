-- Versioned provider tariffs and FX rates. Rows remain unavailable until an owner publishes verified pricing.
create function private.valid_ai_tool_tariffs(p_rates jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare component record;
begin
  if p_rates is null or jsonb_typeof(p_rates) <> 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(p_rates)) > 32 then return false; end if;
  for component in select key,value from jsonb_each(p_rates) loop
    if component.key !~ '^[a-z][a-z0-9_]{0,63}$' or jsonb_typeof(component.value) <> 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(component.value)) <> 2
       or coalesce(component.value->>'usd_micros','') !~ '^[0-9]{1,13}$'
       or coalesce(component.value->>'per_units','') not in ('1','1000','1000000') then return false; end if;
    if (component.value->>'usd_micros')::numeric > 1000000000000 then return false; end if;
  end loop;
  return true;
end
$$;

create table private.ai_provider_rate_versions (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider ~ '^[a-z][a-z0-9_-]{0,47}$'),
  model text not null check (model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$'),
  api_family text not null check (api_family in ('responses','chat_completions')),
  service_tier text not null check (service_tier ~ '^[a-z][a-z0-9_-]{0,31}$'),
  effective_at timestamptz not null check (isfinite(effective_at)),
  published_at timestamptz not null default clock_timestamp(),
  published_by uuid references auth.users(id) on delete set null,
  source text not null check (char_length(btrim(source)) between 1 and 1000),
  input_usd_micros_per_million bigint not null check (input_usd_micros_per_million between 0 and 1000000000000),
  cached_input_usd_micros_per_million bigint check (cached_input_usd_micros_per_million between 0 and 1000000000000),
  output_usd_micros_per_million bigint not null check (output_usd_micros_per_million between 0 and 1000000000000),
  reasoning_usd_micros_per_million bigint check (reasoning_usd_micros_per_million between 0 and 1000000000000),
  tool_rates jsonb not null check (private.valid_ai_tool_tariffs(tool_rates)),
  unique (provider,model,api_family,service_tier,effective_at)
);

create table private.ai_exchange_rate_versions (
  id uuid primary key default gen_random_uuid(),
  effective_at timestamptz not null unique check (isfinite(effective_at)),
  published_at timestamptz not null default clock_timestamp(),
  published_by uuid references auth.users(id) on delete set null,
  source text not null check (char_length(btrim(source)) between 1 and 1000),
  gbp_per_usd_nanos bigint not null check (gbp_per_usd_nanos between 1 and 100000000000)
);

alter table private.ai_provider_rate_versions enable row level security;
alter table private.ai_exchange_rate_versions enable row level security;
revoke all on private.ai_provider_rate_versions,private.ai_exchange_rate_versions from public,anon,authenticated,service_role;

alter table private.ai_provider_requests
  add column wallet_model_rate_id uuid references private.ai_provider_rate_versions(id),
  add column wallet_fx_rate_id uuid references private.ai_exchange_rate_versions(id),
  add column wallet_response_id text check (wallet_response_id ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$'),
  add column wallet_cached_input_tokens bigint check (wallet_cached_input_tokens between 0 and 1000000000),
  add column wallet_tool_units jsonb check (jsonb_typeof(wallet_tool_units) = 'object'),
  add column wallet_provider_usd_picos numeric(38,0) check (wallet_provider_usd_picos >= 0),
  add column wallet_metered_at timestamptz,
  add check ((wallet_model_rate_id is null) = (wallet_fx_rate_id is null)),
  add check (wallet_metered_at is null
    or (wallet_model_rate_id is not null and wallet_provider_usd_picos is not null and wallet_provider_gbp_zeptos is not null
      and input_tokens is not null and output_tokens is not null
      and (wallet_cached_input_tokens is null or wallet_cached_input_tokens <= input_tokens)
      and (reasoning_tokens is null or reasoning_tokens <= output_tokens))
    or (model = 'test-model' and outcome is not distinct from 'abandoned' and provider_request_id is null and wallet_response_id is null
      and wallet_provider_usd_picos is null and wallet_provider_gbp_zeptos is not distinct from 0
      and wallet_provider_gbp_micros is not distinct from 0));
create unique index ai_wallet_provider_response_unique on private.ai_provider_requests(provider,wallet_response_id)
where wallet_response_id is not null;

create function private.owner_publish_ai_model_rate(
  p_provider text,p_model text,p_api_family text,p_service_tier text,p_input_usd_micros_per_million bigint,
  p_cached_input_usd_micros_per_million bigint,p_output_usd_micros_per_million bigint,
  p_reasoning_usd_micros_per_million bigint,p_tool_rates jsonb,p_source text,p_effective_at timestamptz
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare rate_id uuid;
declare effective timestamptz := coalesce(p_effective_at,clock_timestamp());
begin
  if not private.is_platform_owner() then raise exception 'Platform pricing access is required.' using errcode='42501'; end if;
  if not isfinite(effective) or effective < statement_timestamp() then
    raise exception 'Pricing versions take effect at publication or later.' using errcode='22023';
  end if;
  insert into private.ai_provider_rate_versions(provider,model,api_family,service_tier,effective_at,published_by,source,
    input_usd_micros_per_million,cached_input_usd_micros_per_million,output_usd_micros_per_million,reasoning_usd_micros_per_million,tool_rates)
  values (btrim(p_provider),btrim(p_model),btrim(p_api_family),btrim(p_service_tier),effective,auth.uid(),btrim(p_source),
    p_input_usd_micros_per_million,p_cached_input_usd_micros_per_million,p_output_usd_micros_per_million,p_reasoning_usd_micros_per_million,p_tool_rates)
  returning id into rate_id;
  return rate_id;
end
$$;

create function private.owner_publish_ai_fx_rate(p_gbp_per_usd_nanos bigint,p_source text,p_effective_at timestamptz)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare rate_id uuid;
declare effective timestamptz := coalesce(p_effective_at,clock_timestamp());
begin
  if not private.is_platform_owner() then raise exception 'Platform pricing access is required.' using errcode='42501'; end if;
  if not isfinite(effective) or effective < statement_timestamp() then
    raise exception 'Exchange rate versions take effect at publication or later.' using errcode='22023';
  end if;
  insert into private.ai_exchange_rate_versions(effective_at,published_by,source,gbp_per_usd_nanos)
  values (effective,auth.uid(),btrim(p_source),p_gbp_per_usd_nanos) returning id into rate_id;
  return rate_id;
end
$$;

create function private.owner_ai_metering_registry(p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_platform_owner() then raise exception 'Platform pricing access is required.' using errcode='42501'; end if;
  return jsonb_build_object(
    'model_rates',coalesce((select jsonb_agg(to_jsonb(rate) order by rate.effective_at desc,rate.id) from
      (select * from private.ai_provider_rate_versions order by effective_at desc,id limit greatest(1,least(500,coalesce(p_limit,100)))) rate),'[]'::jsonb),
    'fx_rates',coalesce((select jsonb_agg(to_jsonb(rate) order by rate.effective_at desc) from
      (select * from private.ai_exchange_rate_versions order by effective_at desc limit greatest(1,least(500,coalesce(p_limit,100)))) rate),'[]'::jsonb)
  );
end
$$;

create function private.ai_wallet_metering_rates(p_provider text,p_model text,p_api_family text,p_service_tier text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('model_rate',to_jsonb(rate),'fx_rate',to_jsonb(fx))
  from (
    select * from private.ai_provider_rate_versions
    where provider=p_provider and model=p_model and api_family=p_api_family and service_tier=p_service_tier
      and effective_at<=statement_timestamp()
    order by effective_at desc limit 1
  ) rate cross join (
    select * from private.ai_exchange_rate_versions where effective_at<=statement_timestamp() order by effective_at desc limit 1
  ) fx;
$$;

create function private.pin_ai_wallet_provider_pricing(p_call_id uuid,p_model_rate_id uuid,p_fx_rate_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare request private.ai_provider_requests%rowtype;
declare rate private.ai_provider_rate_versions%rowtype;
begin
  select * into request from private.ai_provider_requests where id=p_call_id for update;
  if not found or request.wallet_max_provider_gbp_micros is null then
    raise exception 'A wallet-authorised provider call is required.' using errcode='42501';
  end if;
  if request.wallet_model_rate_id is not null then
    if (request.wallet_model_rate_id,request.wallet_fx_rate_id) is distinct from (p_model_rate_id,p_fx_rate_id) then
      raise exception 'Provider pricing is already pinned.' using errcode='23505';
    end if;
    return false;
  end if;
  if request.completed_at is not null then raise exception 'The provider call is already complete.' using errcode='22023'; end if;
  select * into rate from private.ai_provider_rate_versions where id=p_model_rate_id;
  if not found or (rate.provider,rate.model) is distinct from (request.provider,request.model)
    or rate.id is distinct from (select active.id from private.ai_provider_rate_versions active
      where active.provider=rate.provider and active.model=rate.model and active.api_family=rate.api_family
        and active.service_tier=rate.service_tier and active.effective_at<=request.started_at
      order by active.effective_at desc limit 1)
    or p_fx_rate_id is null or p_fx_rate_id is distinct from (select fx.id from private.ai_exchange_rate_versions fx
      where fx.effective_at<=request.started_at order by fx.effective_at desc limit 1) then
    raise exception 'The quoted provider pricing changed or is unavailable.' using errcode='40001';
  end if;
  update private.ai_provider_requests set wallet_model_rate_id=p_model_rate_id,wallet_fx_rate_id=p_fx_rate_id where id=p_call_id;
  return true;
end
$$;

create function private.record_ai_wallet_provider_usage(
  p_call_id uuid,p_provider_request_id text,p_response_id text,p_returned_model text,p_api_family text,p_service_tier text,
  p_input_tokens bigint,p_output_tokens bigint,p_cached_input_tokens bigint,p_reasoning_output_tokens bigint,p_tool_units jsonb,
  p_outcome text,p_latency_ms bigint
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare request private.ai_provider_requests%rowtype;
declare rate private.ai_provider_rate_versions%rowtype;
declare fx private.ai_exchange_rate_versions%rowtype;
declare component record;
declare tariff jsonb;
declare usd_picos numeric;
declare gbp_zeptos numeric;
declare gbp_micros bigint;
begin
  select * into request from private.ai_provider_requests where id=p_call_id for update;
  if not found or request.wallet_max_provider_gbp_micros is null or request.wallet_model_rate_id is null then
    raise exception 'A wallet-authorised provider call with pinned pricing is required.' using errcode='42501';
  end if;
  select * into strict rate from private.ai_provider_rate_versions where id=request.wallet_model_rate_id;
  select * into strict fx from private.ai_exchange_rate_versions where id=request.wallet_fx_rate_id;
  if (p_returned_model,p_api_family,p_service_tier) is distinct from (rate.model,rate.api_family,rate.service_tier) then
    raise exception 'Returned provider model or tier does not match the pinned tariff.' using errcode='22023';
  end if;
  if p_provider_request_id is null or p_provider_request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$'
    or p_response_id is null or p_response_id !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$'
    or p_outcome is null or p_outcome not in ('success','timeout','rate_limited','provider_error','invalid_response','abandoned')
    or p_input_tokens is null or p_input_tokens not between 0 and 1000000000
    or p_output_tokens is null or p_output_tokens not between 0 and 1000000000
    or p_latency_ms is not null and p_latency_ms not between 0 and 86400000
    or p_cached_input_tokens is not null and p_cached_input_tokens not between 0 and p_input_tokens
    or p_reasoning_output_tokens is not null and p_reasoning_output_tokens not between 0 and p_output_tokens
    or p_tool_units is null or jsonb_typeof(p_tool_units) <> 'object' then
    raise exception 'Enter valid reported usage metrics.' using errcode='22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_tool_units)) > 32 then
    raise exception 'Too many separately billable dimensions.' using errcode='22023';
  end if;
  if (p_input_tokens>0 and rate.cached_input_usd_micros_per_million is not null and p_cached_input_tokens is null)
    or (coalesce(p_cached_input_tokens,0)>0 and rate.cached_input_usd_micros_per_million is null)
    or (p_output_tokens>0 and rate.reasoning_usd_micros_per_million is not null and p_reasoning_output_tokens is null) then
    raise exception 'Reported usage and the pinned tariff require matching token details.' using errcode='22023';
  end if;

  usd_picos := (p_input_tokens-coalesce(p_cached_input_tokens,0))::numeric * rate.input_usd_micros_per_million
    + coalesce(p_cached_input_tokens,0)::numeric * coalesce(rate.cached_input_usd_micros_per_million,0)
    + (p_output_tokens-coalesce(p_reasoning_output_tokens,0))::numeric * rate.output_usd_micros_per_million
    + coalesce(p_reasoning_output_tokens,0)::numeric * coalesce(rate.reasoning_usd_micros_per_million,rate.output_usd_micros_per_million);
  for component in select key,value from jsonb_each_text(p_tool_units) loop
    if component.key !~ '^[a-z][a-z0-9_]{0,63}$' or coalesce(component.value,'') !~ '^[0-9]{1,10}$' then
      raise exception 'Invalid billable tool usage.' using errcode='22023';
    end if;
    if component.value::numeric > 1000000000 then raise exception 'Invalid billable tool usage.' using errcode='22023'; end if;
    if component.value::numeric=0 then continue; end if;
    tariff := rate.tool_rates->component.key;
    if tariff is null then raise exception 'A reported tool has no pinned price.' using errcode='22023'; end if;
    usd_picos := usd_picos + component.value::numeric * (tariff->>'usd_micros')::numeric * (1000000 / (tariff->>'per_units')::integer);
  end loop;
  if usd_picos>1000000000000000000 then raise exception 'Provider cost exceeds the supported per-call limit.' using errcode='22023'; end if;
  gbp_zeptos := usd_picos * fx.gbp_per_usd_nanos;
  gbp_micros := round(gbp_zeptos / 1000000000000000)::bigint;

  if request.completed_at is not null then
    if request.wallet_metered_at is null or (request.provider_request_id,request.wallet_response_id,request.outcome,request.input_tokens,
      request.output_tokens,request.wallet_cached_input_tokens,request.reasoning_tokens,request.wallet_tool_units,request.latency_ms)
      is distinct from (p_provider_request_id,p_response_id,p_outcome,p_input_tokens,p_output_tokens,p_cached_input_tokens,p_reasoning_output_tokens,p_tool_units,p_latency_ms) then
      raise exception 'The provider call already has different recorded metrics.' using errcode='23505';
    end if;
  else
    update private.ai_provider_requests set completed_at=clock_timestamp(),wallet_metered_at=clock_timestamp(),outcome=p_outcome,
      provider_request_id=p_provider_request_id,wallet_response_id=p_response_id,input_tokens=p_input_tokens,
      output_tokens=p_output_tokens,wallet_cached_input_tokens=p_cached_input_tokens,reasoning_tokens=p_reasoning_output_tokens,
      latency_ms=p_latency_ms,wallet_tool_units=p_tool_units,wallet_provider_usd_picos=usd_picos,wallet_provider_gbp_zeptos=gbp_zeptos,
      wallet_provider_gbp_micros=gbp_micros,estimated_cost_micros=round(usd_picos/1000000)::bigint,estimated_currency='usd'
    where id=p_call_id;
  end if;
  return jsonb_build_object('provider_usd_picos',usd_picos::text,'provider_gbp_zeptos',gbp_zeptos::text,
    'provider_gbp_micros',gbp_micros::text,'model_rate_id',rate.id,'fx_rate_id',fx.id,
    'bound_exceeded',gbp_zeptos > request.wallet_max_provider_gbp_micros::numeric * 1000000000000000);
end
$$;

-- Monetary calls use normalized metering. Existing non-monetary callers keep the legacy finish RPC.
create function private.require_wallet_provider_metering()
returns trigger language plpgsql set search_path=''
as $$
begin
  if old.completed_at is null and new.completed_at is not null and new.wallet_max_provider_gbp_micros is not null
    and new.wallet_metered_at is null then
    raise exception 'Use the verified wallet metering path for this provider call.' using errcode='42501';
  end if;
  return new;
end
$$;
create trigger require_wallet_provider_metering before update of completed_at on private.ai_provider_requests
for each row execute function private.require_wallet_provider_metering();

create function public.owner_publish_ai_model_rate(
  p_provider text,p_model text,p_api_family text,p_service_tier text,p_input_usd_micros_per_million bigint,
  p_cached_input_usd_micros_per_million bigint,p_output_usd_micros_per_million bigint,
  p_reasoning_usd_micros_per_million bigint,p_tool_rates jsonb,p_source text,p_effective_at timestamptz default null
)
returns uuid language sql security invoker set search_path=''
as $$ select private.owner_publish_ai_model_rate(p_provider,p_model,p_api_family,p_service_tier,p_input_usd_micros_per_million,
  p_cached_input_usd_micros_per_million,p_output_usd_micros_per_million,p_reasoning_usd_micros_per_million,p_tool_rates,p_source,p_effective_at); $$;
create function public.owner_publish_ai_fx_rate(p_gbp_per_usd_nanos bigint,p_source text,p_effective_at timestamptz default null)
returns uuid language sql security invoker set search_path=''
as $$ select private.owner_publish_ai_fx_rate(p_gbp_per_usd_nanos,p_source,p_effective_at); $$;
create function public.owner_ai_metering_registry(p_limit integer default 100)
returns jsonb language sql stable security invoker set search_path=''
as $$ select private.owner_ai_metering_registry(p_limit); $$;
create function public.ai_wallet_metering_rates(p_provider text,p_model text,p_api_family text,p_service_tier text default 'default')
returns jsonb language sql stable security invoker set search_path=''
as $$ select private.ai_wallet_metering_rates(p_provider,p_model,p_api_family,p_service_tier); $$;
create function public.pin_ai_wallet_provider_pricing(p_call_id uuid,p_model_rate_id uuid,p_fx_rate_id uuid)
returns boolean language sql security invoker set search_path=''
as $$ select private.pin_ai_wallet_provider_pricing(p_call_id,p_model_rate_id,p_fx_rate_id); $$;
create function public.record_ai_wallet_provider_usage(
  p_call_id uuid,p_provider_request_id text,p_response_id text,p_returned_model text,p_api_family text,p_service_tier text,
  p_input_tokens bigint,p_output_tokens bigint,p_cached_input_tokens bigint,p_reasoning_output_tokens bigint,p_tool_units jsonb,
  p_outcome text default 'success',p_latency_ms bigint default null
)
returns jsonb language sql security invoker set search_path=''
as $$ select private.record_ai_wallet_provider_usage(p_call_id,p_provider_request_id,p_response_id,p_returned_model,p_api_family,p_service_tier,
  p_input_tokens,p_output_tokens,p_cached_input_tokens,p_reasoning_output_tokens,p_tool_units,p_outcome,p_latency_ms); $$;

revoke all on function private.valid_ai_tool_tariffs(jsonb),private.require_wallet_provider_metering(),
  private.owner_publish_ai_model_rate(text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,timestamptz),
  public.owner_publish_ai_model_rate(text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,timestamptz),
  private.owner_publish_ai_fx_rate(bigint,text,timestamptz),public.owner_publish_ai_fx_rate(bigint,text,timestamptz),
  private.owner_ai_metering_registry(integer),public.owner_ai_metering_registry(integer),
  private.ai_wallet_metering_rates(text,text,text,text),public.ai_wallet_metering_rates(text,text,text,text),
  private.pin_ai_wallet_provider_pricing(uuid,uuid,uuid),public.pin_ai_wallet_provider_pricing(uuid,uuid,uuid),
  private.record_ai_wallet_provider_usage(uuid,text,text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,bigint),
  public.record_ai_wallet_provider_usage(uuid,text,text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,bigint)
from public,anon,authenticated,service_role;
grant execute on function
  private.owner_publish_ai_model_rate(text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,timestamptz),
  public.owner_publish_ai_model_rate(text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,timestamptz),
  private.owner_publish_ai_fx_rate(bigint,text,timestamptz),public.owner_publish_ai_fx_rate(bigint,text,timestamptz),
  private.owner_ai_metering_registry(integer),public.owner_ai_metering_registry(integer) to authenticated;
grant execute on function private.ai_wallet_metering_rates(text,text,text,text),public.ai_wallet_metering_rates(text,text,text,text),
  private.pin_ai_wallet_provider_pricing(uuid,uuid,uuid),public.pin_ai_wallet_provider_pricing(uuid,uuid,uuid),
  private.record_ai_wallet_provider_usage(uuid,text,text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,bigint),
  public.record_ai_wallet_provider_usage(uuid,text,text,text,text,text,bigint,bigint,bigint,bigint,jsonb,text,bigint) to service_role;
