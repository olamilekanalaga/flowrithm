-- Run only on an isolated Supabase database. All fixtures roll back.
begin;
create schema profile_avatar_test;
grant usage on schema profile_avatar_test to authenticated, service_role;
create function profile_avatar_test.require(p_ok boolean, p_check text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'Profile avatar check failed: %', p_check; end if;
end;
$$;

select profile_avatar_test.require(
  (select not public and allowed_mime_types = array['image/webp']::text[] and file_size_limit = 524288
    from storage.buckets where id = 'flowgrithm-profile-avatars'),
  'avatar bucket is private and accepts only bounded WebP objects'
);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values
  ('ae000000-0000-4000-8000-000000000001', 'avatar-first@example.test', now(), '{"full_name":"Test First"}'),
  ('ae000000-0000-4000-8000-000000000002', 'avatar-second@example.test', now(), '{"full_name":"Test Second"}'),
  ('ae000000-0000-4000-8000-000000000003', 'avatar-unverified@example.test', null, '{"full_name":"Test Unverified"}');
insert into storage.objects (bucket_id, name, metadata)
values
  ('flowgrithm-profile-avatars', 'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000001.webp', '{"mimetype":"image/webp","size":100}'),
  ('flowgrithm-profile-avatars', 'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000002.webp', '{"mimetype":"image/webp","size":100}');

set local role authenticated;
set local request.jwt.claim.sub = 'ae000000-0000-4000-8000-000000000001';
do $$
begin
  begin
    update public.profiles set avatar_url = 'https://outside.example/avatar.png' where id = auth.uid();
    raise exception 'An authenticated user cannot set an arbitrary avatar URL.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name, metadata)
    values ('flowgrithm-profile-avatars', 'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000003.webp', '{"mimetype":"image/webp","size":100}');
    raise exception 'An authenticated user cannot bypass server upload validation.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.replace_profile_avatar(auth.uid(), null, null);
    raise exception 'An authenticated user cannot invoke the storage commit directly.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role service_role;
do $$
begin
  begin
    perform public.replace_profile_avatar('ae000000-0000-4000-8000-000000000002', null,
      'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000001.webp');
    raise exception 'The commit cannot link another account’s object.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.replace_profile_avatar('ae000000-0000-4000-8000-000000000003', null, null);
    raise exception 'The commit requires a verified account.';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select profile_avatar_test.require(public.replace_profile_avatar('ae000000-0000-4000-8000-000000000001', null,
  'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000001.webp'),
  'trusted commit selects the first photo');
select profile_avatar_test.require(not public.replace_profile_avatar('ae000000-0000-4000-8000-000000000001', null,
  'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000002.webp'),
  'a stale writer cannot overwrite the first photo');
reset role;

set local role authenticated;
select profile_avatar_test.require(
  (select count(*) = 1 and min(split_part(name, '/', 2)) = 'ae100000-0000-4000-8000-000000000001.webp'
   from storage.objects where bucket_id = 'flowgrithm-profile-avatars'),
  'authenticated user can see only their current photo'
);
set local request.jwt.claim.sub = 'ae000000-0000-4000-8000-000000000002';
select profile_avatar_test.require(
  (select count(*) = 0 from storage.objects where bucket_id = 'flowgrithm-profile-avatars'),
  'another verified account cannot see the photo'
);
reset role;

set local role service_role;
select profile_avatar_test.require(public.replace_profile_avatar('ae000000-0000-4000-8000-000000000001',
  'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000001.webp',
  'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000002.webp'),
  'trusted commit replaces the current photo');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'ae000000-0000-4000-8000-000000000001';
select profile_avatar_test.require(
  (select count(*) = 1 and min(split_part(name, '/', 2)) = 'ae100000-0000-4000-8000-000000000002.webp'
   from storage.objects where bucket_id = 'flowgrithm-profile-avatars'),
  'the superseded object cannot be read even before cleanup'
);
reset role;

set local role service_role;
select profile_avatar_test.require(public.replace_profile_avatar('ae000000-0000-4000-8000-000000000001',
  'ae000000-0000-4000-8000-000000000001/ae100000-0000-4000-8000-000000000002.webp', null),
  'trusted commit clears the avatar');
reset role;

set local role authenticated;
select profile_avatar_test.require(
  (select avatar_url is null from public.profiles where id = auth.uid())
  and not exists (select 1 from storage.objects where bucket_id = 'flowgrithm-profile-avatars'),
  'removing the photo immediately denies storage access'
);
reset role;
rollback;
