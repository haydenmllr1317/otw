-- Apply to a dedicated Supabase project. Auth signups must also be disabled
-- in the project's Auth settings; database membership is an independent guard.
create schema if not exists otw_private;
revoke all on schema otw_private from public;
grant usage on schema otw_private to anon, authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text check (username ~ '^[A-Za-z0-9_-]{1,32}$'),
  discipline text check (char_length(btrim(discipline)) between 1 and 80),
  role text not null default 'contributor' check (role in ('contributor','admin')),
  status text not null default 'invited' check (status in ('invited','active','revoked')),
  created_at timestamptz not null default now(),
  check (status <> 'active' or (username is not null and discipline is not null))
);
create unique index profiles_username_ci on public.profiles(lower(username));

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 320 and email = lower(btrim(email))),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  invited_by uuid references public.profiles(id) on delete set null,
  intended_role text not null default 'contributor' check (intended_role in ('contributor','admin')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  delivery_error text
);
create unique index invitations_email_ci on public.invitations(lower(email));

create table public.note_uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  path text generated always as (owner_id::text || '/' || id::text || '.pdf') stored unique,
  expected_size integer not null check (expected_size between 1 and 20971520),
  status text not null default 'pending' check (status in ('pending','processing','validated','attached','failed')),
  created_at timestamptz not null default now()
);
create index note_uploads_owner_created on public.note_uploads(owner_id, created_at);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 500),
  authors text not null check (char_length(btrim(authors)) between 1 and 2000),
  original_url text check (original_url is null or (char_length(original_url) <= 2048 and original_url ~ '^https?://' and original_url !~ '[[:cntrl:]]')),
  description text not null check (char_length(btrim(description)) between 1 and 20000),
  pdf_path text unique references public.note_uploads(path) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index submissions_chronological on public.submissions(created_at desc, id desc);
create index submissions_contributor_chronological on public.submissions(contributor_id, created_at desc, id desc);

create table public.file_deletions (
  path text primary key,
  created_at timestamptz not null default now()
);

create function otw_private.verified() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false));
$$;
create function otw_private.active() returns boolean language sql stable security definer set search_path = '' as $$
  select otw_private.verified() and exists(select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active');
$$;
create function otw_private.admin() returns boolean language sql stable security definer set search_path = '' as $$
  select otw_private.active() and exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.submissions enable row level security;
alter table public.note_uploads enable row level security;
alter table public.file_deletions enable row level security;
revoke all on public.profiles, public.invitations, public.submissions, public.note_uploads, public.file_deletions from anon, authenticated;
grant select(id,username,discipline,created_at) on public.profiles to anon, authenticated;
grant select on public.submissions to anon, authenticated;
grant insert(contributor_id,title,authors,original_url,description,pdf_path) on public.submissions to authenticated;
grant update(title,authors,original_url,description,pdf_path) on public.submissions to authenticated;
grant delete on public.submissions to authenticated;
grant select on public.invitations to authenticated;
grant all on public.profiles, public.invitations, public.submissions, public.note_uploads, public.file_deletions to service_role;

create policy public_profiles on public.profiles for select to anon, authenticated using (username is not null);
create policy public_submissions on public.submissions for select to anon, authenticated using (true);
create policy contributor_insert on public.submissions for insert to authenticated with check (otw_private.active() and contributor_id = auth.uid());
create policy contributor_update on public.submissions for update to authenticated using (otw_private.active() and contributor_id = auth.uid()) with check (otw_private.active() and contributor_id = auth.uid());
create policy contributor_or_admin_delete on public.submissions for delete to authenticated using (otw_private.active() and (contributor_id = auth.uid() or otw_private.admin()));
create policy admin_invitations on public.invitations for select to authenticated using (otw_private.admin());

create function public.my_membership() returns setof public.profiles language sql stable security definer set search_path = '' as $$
  select * from public.profiles where id = auth.uid();
$$;
create function public.complete_profile(p_username text, p_discipline text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not otw_private.verified() then raise exception 'Verified email required' using errcode = '42501'; end if;
  if not exists(select 1 from public.invitations i join auth.users u on u.id = i.auth_user_id
    where u.id = auth.uid() and lower(u.email) = i.email) then
    raise exception 'Invitation required' using errcode = '42501';
  end if;
  update public.profiles set username = p_username, discipline = p_discipline, status = 'active'
    where id = auth.uid() and status = 'invited';
  if not found then raise exception 'Account cannot be activated' using errcode = '42501'; end if;
  update public.invitations set accepted_at = now() where auth_user_id = auth.uid();
end;
$$;
create function public.admin_contributors() returns setof public.profiles language plpgsql stable security definer set search_path = '' as $$
begin
  if not otw_private.admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  return query select * from public.profiles order by created_at desc;
end;
$$;
create function public.create_invitation(p_email text) returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if not otw_private.admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  insert into public.invitations(email,invited_by) values(lower(btrim(p_email)),auth.uid())
    on conflict(lower(email)) do update set delivery_error = null
    where invitations.accepted_at is null returning id into result;
  if result is null then raise exception 'This contributor already joined'; end if;
  return result;
end;
$$;
create function public.bind_invitation(p_invitation uuid, p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare invitation public.invitations;
begin
  select * into strict invitation from public.invitations where id = p_invitation for update;
  if not exists(select 1 from auth.users where id = p_user and lower(email) = invitation.email) then
    raise exception 'Invitation email does not match the account';
  end if;
  if invitation.auth_user_id is not null and invitation.auth_user_id <> p_user then raise exception 'Invitation is already bound'; end if;
  insert into public.profiles(id,role) values(p_user,invitation.intended_role) on conflict(id) do nothing;
  update public.invitations set auth_user_id = p_user, delivery_error = null where id = p_invitation;
end;
$$;
create function public.prepare_first_admin(p_email text) returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  perform pg_advisory_xact_lock(7879);
  if exists(select 1 from public.profiles where role = 'admin') then raise exception 'An administrator already exists'; end if;
  insert into public.invitations(email,intended_role) values(lower(btrim(p_email)),'admin')
    on conflict(lower(email)) do update set intended_role = 'admin' returning id into result;
  return result;
end;
$$;
create function public.revoke_contributor(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not otw_private.admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  update public.profiles set status = 'revoked' where id = p_user and role <> 'admin';
  if not found then raise exception 'Contributor not found or cannot be revoked'; end if;
end;
$$;
create function public.reserve_note_upload(p_size integer) returns setof public.note_uploads language plpgsql security definer set search_path = '' as $$
begin
  if not otw_private.active() then raise exception 'Active verified contributor required' using errcode = '42501'; end if;
  if (select count(*) from public.note_uploads where owner_id = auth.uid() and status in ('pending','processing','validated') and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Too many unfinished uploads. Please finish a submission or ask an administrator to clean up old uploads.';
  end if;
  return query insert into public.note_uploads(owner_id,expected_size) values(auth.uid(),p_size) returning *;
end;
$$;

create function otw_private.prepare_submission() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.id <> old.id or new.contributor_id <> old.contributor_id then raise exception 'Submission identity cannot change'; end if;
    new.created_at := old.created_at;
  else new.created_at := now(); end if;
  new.updated_at := clock_timestamp();
  if new.pdf_path is not null and (TG_OP = 'INSERT' or new.pdf_path is distinct from old.pdf_path) then
    perform 1 from public.note_uploads where path = new.pdf_path and owner_id = new.contributor_id and status = 'validated' for update;
    if not found then raise exception 'PDF must be validated and owned by this contributor' using errcode = '42501'; end if;
    update public.note_uploads set status = 'attached' where path = new.pdf_path;
  end if;
  return new;
end;
$$;
create trigger prepare_submission before insert or update on public.submissions for each row execute function otw_private.prepare_submission();
create function otw_private.queue_file_deletion() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.pdf_path is not null and (TG_OP = 'DELETE' or old.pdf_path is distinct from new.pdf_path) then
    insert into public.file_deletions(path) values(old.pdf_path) on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger queue_submission_file after update or delete on public.submissions for each row execute function otw_private.queue_file_deletion();

-- Functions are not executable by PUBLIC by default after this migration.
revoke all on all functions in schema otw_private from public, anon, authenticated;
grant execute on function otw_private.verified(),otw_private.active(),otw_private.admin() to anon,authenticated;
revoke all on function public.my_membership(),public.complete_profile(text,text),public.admin_contributors(),public.create_invitation(text),public.bind_invitation(uuid,uuid),public.prepare_first_admin(text),public.revoke_contributor(uuid),public.reserve_note_upload(integer) from public, anon, authenticated;
grant execute on function public.my_membership(),public.complete_profile(text,text),public.admin_contributors(),public.create_invitation(text),public.revoke_contributor(uuid),public.reserve_note_upload(integer) to authenticated;
grant execute on function public.bind_invitation(uuid,uuid),public.prepare_first_admin(text) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('pending-notes','pending-notes',false,20971520,array['application/pdf']),
 ('notes','notes',true,20971520,array['application/pdf'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- No direct client storage mutations. Only an authorized server can issue a
-- private signed upload token; only the server publishes validated PDF bytes.
create policy otw_no_client_mutation on storage.objects as restrictive for all to anon,authenticated
  using (bucket_id not in ('pending-notes','notes')) with check (bucket_id not in ('pending-notes','notes'));

-- Coordinate arXiv requests across serverless instances (three-second spacing).
create table otw_private.arxiv_gate(singleton boolean primary key default true check(singleton),next_allowed_at timestamptz not null default '-infinity');
insert into otw_private.arxiv_gate(singleton) values(true);
alter table otw_private.arxiv_gate enable row level security;
create function public.claim_arxiv_lookup() returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not otw_private.active() then raise exception 'Active contributor required' using errcode='42501'; end if;
  update otw_private.arxiv_gate set next_allowed_at=clock_timestamp()+interval '3 seconds' where singleton and next_allowed_at<=clock_timestamp();
  return found;
end;
$$;
revoke all on function public.claim_arxiv_lookup() from public,anon,authenticated;
grant execute on function public.claim_arxiv_lookup() to authenticated;
