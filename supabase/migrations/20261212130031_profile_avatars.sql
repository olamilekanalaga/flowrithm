-- Profile photos are normalized by the server and never stored in a public bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flowgrithm-profile-avatars', 'flowgrithm-profile-avatars', false, 524288, array['image/webp']);

-- Prevent the existing general profile UPDATE from setting an arbitrary avatar URL.
revoke update (avatar_url) on public.profiles from authenticated;

create function private.is_profile_avatar_path(p_user_id uuid, p_path text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    split_part(p_path, '/', 1) = p_user_id::text
    and p_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$',
    false
  );
$$;

create function private.can_read_profile_avatar(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_verified_user() and private.is_profile_avatar_path((select auth.uid()), p_path)
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.avatar_url = p_path);
$$;

-- A user can read only their currently selected photo, including during replacement
-- or a best-effort deletion of a superseded file by the server.
create policy flowgrithm_own_current_avatar on storage.objects
for select to authenticated
using (bucket_id = 'flowgrithm-profile-avatars' and private.can_read_profile_avatar(name));

create function private.replace_profile_avatar(p_user_id uuid, p_previous text, p_next text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email is not null
    and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= now())) then
    raise exception 'A verified account is required.' using errcode = '42501';
  end if;

  if p_next is not null and (
    not private.is_profile_avatar_path(p_user_id, p_next)
    or not exists (
      select 1 from storage.objects o where o.bucket_id = 'flowgrithm-profile-avatars' and o.name = p_next
        and lower(o.metadata->>'mimetype') = 'image/webp'
    )
  ) then
    raise exception 'The profile photo is unavailable.' using errcode = '22023';
  end if;

  update public.profiles
  set avatar_url = p_next
  where id = p_user_id and avatar_url is not distinct from p_previous;
  return found;
end;
$$;

create function public.replace_profile_avatar(p_user_id uuid, p_previous text, p_next text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.replace_profile_avatar(p_user_id, p_previous, p_next);
$$;

revoke all on function private.is_profile_avatar_path(uuid, text),
  private.can_read_profile_avatar(text), private.replace_profile_avatar(uuid, text, text),
  public.replace_profile_avatar(uuid, text, text)
from public, anon, authenticated, service_role;
grant execute on function private.can_read_profile_avatar(text) to authenticated;
grant execute on function private.replace_profile_avatar(uuid, text, text), public.replace_profile_avatar(uuid, text, text)
to service_role;
