-- Keep the existing registration API and provision the company administrator
-- in the same transaction as the verified registration and contact details.
create or replace function private.submit_company_registration(
  p_name text, p_registration_number text, p_contact_name text,
  p_contact_phone text, p_registered_address text, p_registered_postcode text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := private.workflow_actor();
  v_name text := pg_catalog.btrim(p_name);
  v_number text := pg_catalog.upper(pg_catalog.btrim(p_registration_number));
  v_contact text := pg_catalog.btrim(p_contact_name);
  v_phone text := pg_catalog.btrim(p_contact_phone);
  v_address text := pg_catalog.btrim(p_registered_address);
  v_postcode text := pg_catalog.upper(pg_catalog.regexp_replace(pg_catalog.btrim(p_registered_postcode), '[[:space:]]+', ' ', 'g'));
  v_email text;
  v_company_id uuid;
  v_application_id uuid;
  v_company public.companies%rowtype;
  v_application public.company_applications%rowtype;
  v_now timestamptz := pg_catalog.now();
begin
  if private.is_platform_owner() then
    raise exception 'Use a customer account to register a company.' using errcode = '42501';
  end if;
  if v_name is null or pg_catalog.length(v_name) not between 2 and 160
    or v_contact is null or pg_catalog.length(v_contact) not between 2 and 120
    or v_number is null or v_number !~ '^[A-Z0-9]{8}$' then
    raise exception 'Enter a company name, an eight-character registration number and a contact name.' using errcode = '22023';
  end if;
  if v_phone is null or pg_catalog.length(v_phone) not between 7 and 40
    or v_phone !~ '^[+0-9().[:space:]-]+$'
    or pg_catalog.length(pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g')) not between 7 and 15
    or v_address is null or pg_catalog.length(v_address) not between 5 and 500
    or v_postcode is null or v_postcode !~ '^[A-Z0-9][A-Z0-9 -]{1,14}[A-Z0-9]$' then
    raise exception 'Enter a valid company phone number, registered address and postcode.' using errcode = '22023';
  end if;

  -- Serialise requests from one account while allowing foreign-key checks in
  -- legacy owner reviews. The registry index protects claims by different users.
  select pg_catalog.lower(u.email) into v_email from auth.users as u
  where u.id = v_actor for no key update;
  if v_email is null or not private.is_verified_user() then
    raise exception 'A verified email is required.' using errcode = '42501';
  end if;

  select c.id into v_company_id from public.companies as c
  where pg_catalog.upper(pg_catalog.btrim(c.registration_number)) = v_number;
  if v_company_id is not null then
    -- Match the existing owner-review lock order: application, then company.
    select a.* into v_application from public.company_applications as a
    where a.company_id = v_company_id and a.applicant_user_id = v_actor for update;
    if not found then
      raise exception 'This company registration number is already registered.' using errcode = '23505';
    end if;
    select c.* into strict v_company from public.companies as c where c.id = v_company_id for update;
    if v_company.created_by is distinct from v_actor or v_company.name <> v_name or v_company.contact_name <> v_contact then
      raise exception 'This company registration number is already registered.' using errcode = '23505';
    end if;

    -- A repeated confirmation must not edit the company or restore lost access.
    if v_application.status = 'approved' and private.has_company_role(v_company_id, array['company_admin'::public.siteflow_role])
      and exists (
        select 1 from public.company_registration_details as d
        where d.company_id = v_company_id and d.contact_phone = v_phone
          and d.registered_address = v_address and d.registered_postcode = v_postcode
      ) then
      return v_application.id;
    end if;
    if v_application.status <> 'pending' or v_company.status <> 'pending'
      or v_application.reviewed_at is not null or v_application.reviewed_by is not null or v_application.decision_note is not null
      or v_company.approved_at is not null or v_company.approved_by is not null
      or exists (select 1 from public.company_memberships as m where m.company_id = v_company_id) then
      raise exception 'This company registration cannot be resubmitted.' using errcode = '55000';
    end if;
  end if;

  if exists (
    select 1 from public.company_applications as a
    where a.applicant_user_id = v_actor and a.status = 'pending' and a.company_id is distinct from v_company_id
  ) then
    raise exception 'An application is already awaiting review.' using errcode = '23505';
  end if;

  if v_company_id is null then
    insert into public.companies (name, registration_number, contact_name, contact_email, status, created_by, approved_at)
      values (v_name, v_number, v_contact, v_email, 'approved', v_actor, v_now)
      returning id into v_company_id;
    insert into public.company_applications (company_id, applicant_user_id, status)
      values (v_company_id, v_actor, 'approved') returning id into v_application_id;
  else
    -- An untouched legacy application is resumed only by its own confirmed
    -- applicant through an explicit submission. The migration changes no rows.
    update public.companies set contact_email = v_email, status = 'approved', approved_at = v_now
      where id = v_company_id;
    update public.company_applications set status = 'approved' where id = v_application.id;
    v_application_id := v_application.id;
  end if;

  insert into public.company_registration_details (company_id, contact_phone, registered_address, registered_postcode)
    values (v_company_id, v_phone, v_address, v_postcode)
  on conflict (company_id) do update set
    contact_phone = excluded.contact_phone,
    registered_address = excluded.registered_address,
    registered_postcode = excluded.registered_postcode;
  insert into public.company_memberships (company_id, user_id, role, status, approved_at)
    values (v_company_id, v_actor, 'company_admin', 'approved', v_now);
  insert into public.notifications (company_id, scope, type, title, body)
    values (v_company_id, 'platform', 'company_registered', 'Company registered',
      'A company administrator registered and verified their email address.');
  perform private.workflow_audit(v_actor, v_company_id, null, 'company_registration_self_provisioned',
    'company_application', v_application_id, pg_catalog.jsonb_build_object('resumed_pending_application', v_application.id is not null));
  return v_application_id;
end;
$$;

-- Preserve the narrow grants and keep the pre-details API disabled.
revoke all on function private.submit_company_registration(text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function private.submit_company_registration(text, text, text, text, text, text) to authenticated;
