-- Keep contact and address details in a separate record from the company names
-- used by operational project users.
create table public.company_registration_details (
  company_id uuid primary key references public.companies (id) on delete cascade,
  contact_phone text not null
    check (char_length(contact_phone) between 7 and 40
      and contact_phone ~ '^[+0-9().[:space:]-]+$'
      and char_length(regexp_replace(contact_phone, '[^0-9]', '', 'g')) between 7 and 15),
  registered_address text not null check (char_length(btrim(registered_address)) between 5 and 500),
  registered_postcode text not null check (registered_postcode ~ '^[A-Z0-9][A-Z0-9 -]{1,14}[A-Z0-9]$')
);

alter table public.company_registration_details enable row level security;
revoke all on table public.company_registration_details from public, anon, authenticated, service_role;
grant select on table public.company_registration_details to authenticated;

create policy company_registration_details_read on public.company_registration_details
for select to authenticated using (
  (select private.is_verified_user()) and (
    (select private.is_platform_owner())
    or private.has_company_role(company_id, array['company_admin'::public.siteflow_role])
    or exists (
      select 1 from public.company_applications as a
      where a.company_id = company_registration_details.company_id and a.applicant_user_id = (select auth.uid())
    )
  )
);

create function private.submit_company_registration(
  p_name text, p_registration_number text, p_contact_name text,
  p_contact_phone text, p_registered_address text, p_registered_postcode text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_phone text := pg_catalog.btrim(p_contact_phone);
  v_address text := pg_catalog.btrim(p_registered_address);
  v_postcode text := pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(p_registered_postcode), '[[:space:]]+', ' ', 'g'));
  v_application uuid;
  v_company uuid;
begin
  if v_phone is null or pg_catalog.length(v_phone) not between 7 and 40
    or v_phone !~ '^[+0-9().[:space:]-]+$'
    or pg_catalog.length(pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g')) not between 7 and 15
    or v_address is null or pg_catalog.length(v_address) not between 5 and 500
    or v_postcode is null or v_postcode !~ '^[A-Z0-9][A-Z0-9 -]{1,14}[A-Z0-9]$' then
    raise exception 'Enter a valid company phone number, registered address and postcode.' using errcode = '22023';
  end if;

  v_application := private.submit_company_registration(p_name, p_registration_number, p_contact_name);
  select a.company_id into v_company from public.company_applications as a
    where a.id = v_application and a.applicant_user_id = v_actor and a.status = 'pending' for update;
  if not found then
    raise exception 'This company registration has already been reviewed.' using errcode = '55000';
  end if;
  insert into public.company_registration_details (company_id, contact_phone, registered_address, registered_postcode)
    values (v_company, v_phone, v_address, v_postcode)
  on conflict (company_id) do update set
    contact_phone = excluded.contact_phone,
    registered_address = excluded.registered_address,
    registered_postcode = excluded.registered_postcode;
  return v_application;
end;
$$;

create function public.submit_company_registration(
  p_name text, p_registration_number text, p_contact_name text,
  p_contact_phone text, p_registered_address text, p_registered_postcode text
)
returns uuid language sql security invoker set search_path = ''
as $$
  select private.submit_company_registration(
    p_name, p_registration_number, p_contact_name, p_contact_phone, p_registered_address, p_registered_postcode
  );
$$;

revoke all on function public.submit_company_registration(text, text, text),
  private.submit_company_registration(text, text, text),
  public.submit_company_registration(text, text, text, text, text, text),
  private.submit_company_registration(text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_company_registration(text, text, text, text, text, text),
  private.submit_company_registration(text, text, text, text, text, text) to authenticated;
