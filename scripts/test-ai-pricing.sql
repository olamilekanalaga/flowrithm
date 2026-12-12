-- Test against isolated Flowgrithm Supabase schema. All changes roll back.
begin;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values ('a5100000-0000-4000-8000-000000000001', 'ai-pricing-owner@example.test', now(), '{}'),
  ('a5100000-0000-4000-8000-000000000002', 'ai-pricing-employee@example.test', now(), '{}');
insert into private.platform_role_assignments (user_id, role)
values ('a5100000-0000-4000-8000-000000000001', 'platform_owner');

set local role anon;
do $$
begin
  if exists (select from public.get_public_ai_pricing()) then
    raise exception 'Unpublished add-on price should be private.';
  end if;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', 'a5100000-0000-4000-8000-000000000002', true);
set local role authenticated;
do $$
begin
  begin
    perform public.save_website_ai_pricing(999, true);
    raise exception 'Employee must not publish an add-on price.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', 'a5100000-0000-4000-8000-000000000001', true);
set local role authenticated;
select public.save_website_pricing(2399, true);
select public.save_website_ai_pricing(999, true);
reset role;

set local role anon;
do $$
begin
  if not exists (select from public.get_public_ai_pricing() where amount_minor = 999 and currency = 'GBP') then
    raise exception 'Published AI price not projected.';
  end if;
  if not exists (select from public.get_public_website_pricing() where amount_minor = 2399 and currency = 'GBP') then
    raise exception 'AI price must not replace Core pricing.';
  end if;
end;
$$;
reset role;

set local role authenticated;
select public.save_website_ai_pricing(999, false);
reset role;

set local role anon;
do $$
begin
  if exists (select from public.get_public_ai_pricing()) then
    raise exception 'The retained unpublished price should stay private.';
  end if;
end;
$$;
rollback;
