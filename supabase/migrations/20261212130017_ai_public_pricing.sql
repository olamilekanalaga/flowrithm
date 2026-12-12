-- Publish an independent optional add-on rate without activating AI or billing.
alter table public.website_pricing
  add column ai_amount_minor integer check (ai_amount_minor >= 0),
  add column ai_published boolean not null default false,
  add constraint website_ai_price_required check (not ai_published or ai_amount_minor is not null);

create function private.get_public_ai_pricing()
returns table (amount_minor integer, currency text)
language sql stable security definer set search_path = ''
as $$
  select pricing.ai_amount_minor, pricing.currency
  from public.website_pricing as pricing
  where pricing.id and pricing.ai_published;
$$;

create function private.save_website_ai_pricing(p_amount_minor integer, p_published boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_platform_owner() then
    raise exception 'Platform owner access is required.' using errcode = '42501';
  end if;
  if p_published is null or p_amount_minor < 0 or (p_published and p_amount_minor is null) then
    raise exception 'Set a valid price before publishing.' using errcode = '22023';
  end if;
  update public.website_pricing
    set ai_amount_minor = p_amount_minor, ai_published = p_published
    where id and (ai_amount_minor, ai_published) is distinct from (p_amount_minor, p_published);
  if found then
    perform private.workflow_audit(
      auth.uid(), null, null, 'website_ai_pricing_saved', 'website_pricing', null,
      pg_catalog.jsonb_build_object('amount_minor', p_amount_minor, 'published', p_published)
    );
  end if;
end;
$$;

create function public.get_public_ai_pricing()
returns table (amount_minor integer, currency text)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_public_ai_pricing(); $$;

create function public.save_website_ai_pricing(p_amount_minor integer, p_published boolean)
returns void
language sql security invoker set search_path = ''
as $$ select private.save_website_ai_pricing(p_amount_minor, p_published); $$;

revoke all on function private.get_public_ai_pricing(), private.save_website_ai_pricing(integer, boolean),
  public.get_public_ai_pricing(), public.save_website_ai_pricing(integer, boolean) from public, anon, authenticated, service_role;
grant execute on function private.get_public_ai_pricing(), public.get_public_ai_pricing() to anon, authenticated;
grant execute on function private.save_website_ai_pricing(integer, boolean),
  public.save_website_ai_pricing(integer, boolean) to authenticated;
