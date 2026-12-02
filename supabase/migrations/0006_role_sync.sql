-- =============================================================================
-- BenchBridge — 0006: sync roles set AFTER sign-up (bug fix)
--
-- Supabase's admin createUser() inserts the auth user first and writes
-- app_metadata (role / vendor_company_id) in a follow-up UPDATE. handle_new_user()
-- only ran on INSERT, so admins, recruiters and invited vendor colleagues were
-- created as candidates. This migration:
--   1. applies app_metadata changes to the profile (trigger on UPDATE)
--   2. repairs every existing account
-- Run in the Supabase SQL editor (role: postgres, primary database).
-- =============================================================================

-- Apply a user's server-set role to their profile; remove the auto-created
-- candidate record if it was never used.
create or replace function public.apply_app_role(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta    jsonb;
  v_role    text;
  v_company uuid;
  v_cand    uuid;
begin
  select raw_app_meta_data into v_meta from auth.users where id = p_user;
  if v_meta is null then
    return;
  end if;
  v_role := v_meta ->> 'role';
  v_company := nullif(v_meta ->> 'vendor_company_id', '')::uuid;

  if v_role in ('admin', 'recruiter') then
    update public.profiles
       set role = v_role::public.user_role, vendor_company_id = null
     where id = p_user and (role::text <> v_role or vendor_company_id is not null);
  elsif v_company is not null and exists (select 1 from public.vendor_companies where id = v_company) then
    update public.profiles
       set role = 'vendor', vendor_company_id = v_company
     where id = p_user and (role <> 'vendor' or vendor_company_id is distinct from v_company);
  else
    return;  -- nothing server-set: leave self sign-up roles alone
  end if;

  -- Staff/vendors must not appear as candidates. Delete the auto-created record if
  -- it was never used; otherwise just unlink it from the login.
  select c.id into v_cand from public.candidates c where c.user_id = p_user;
  if v_cand is not null then
    if exists (select 1 from public.applications a where a.candidate_id = v_cand)
       or exists (select 1 from public.submissions s where s.candidate_id = v_cand)
       or exists (select 1 from public.candidates c where c.id = v_cand and (c.owner_id is not null or c.source <> 'self')) then
      update public.candidates set user_id = null where id = v_cand;
    else
      delete from public.candidates where id = v_cand;
    end if;
  end if;
end;
$$;
revoke all on function public.apply_app_role(uuid) from public, anon, authenticated;

create or replace function public.handle_user_app_meta_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data is distinct from old.raw_app_meta_data then
    perform public.apply_app_role(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_app_meta_updated on auth.users;
create trigger on_auth_user_app_meta_updated
  after update of raw_app_meta_data on auth.users
  for each row execute function public.handle_user_app_meta_update();

-- ---------- one-time repair of existing accounts ----------------------------
do $$
declare r record;
begin
  for r in
    select id from auth.users
    where raw_app_meta_data ->> 'role' in ('admin', 'recruiter')
       or nullif(raw_app_meta_data ->> 'vendor_company_id', '') is not null
  loop
    perform public.apply_app_role(r.id);
  end loop;
end;
$$;
