-- =============================================================================
-- BenchBridge — 0008: Bench Sales Manager rules (run AFTER 0007, as its own run)
--
--   * A manager can do everything a recruiter can (own a bench, submit, notes…).
--     auth_role() reports managers as 'recruiter', so every recruiter rule applies.
--   * Only managers and admins see the unclaimed queue. Managers claim candidates
--     for themselves or assign them to any active recruiter/manager.
--   * Recruiters can no longer see or claim unclaimed candidates.
-- Run in the Supabase SQL editor (role: postgres, primary database).
-- =============================================================================

-- ---------- role helpers -------------------------------------------------------
-- Managers have all recruiter powers: report them as 'recruiter' to every policy.
create or replace function public.auth_role()
returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select case when p.role = 'manager' then 'recruiter'::public.user_role else p.role end
  from public.profiles p
  where p.id = auth.uid() and p.status = 'active';
$$;

create or replace function public.auth_is_manager()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active' and p.role = 'manager'
  );
$$;
revoke all on function public.auth_is_manager() from public, anon;
grant execute on function public.auth_is_manager() to authenticated;

-- Staff can see managers' names too (e.g. "owned by …").
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and role in ('recruiter', 'manager', 'admin'))
  or ((select public.auth_role()) = 'vendor' and vendor_company_id = (select public.auth_vendor_company()))
);

-- ---------- sign-up / server-set roles accept 'manager' -------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_app_role  text := new.raw_app_meta_data ->> 'role';
  v_app_co    text := new.raw_app_meta_data ->> 'vendor_company_id';
  v_req_role  text := new.raw_user_meta_data ->> 'role';
  v_first     text := coalesce(trim(new.raw_user_meta_data ->> 'first_name'), '');
  v_last      text := coalesce(trim(new.raw_user_meta_data ->> 'last_name'), '');
  v_name      text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), trim(v_first || ' ' || v_last));
  v_phone     text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  v_phone_n   text := nullif(right(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g'), 10), '');
  v_role      public.user_role;
  v_company   uuid;
  v_cand      uuid;
begin
  if v_app_role in ('admin', 'recruiter', 'manager') then
    v_role := v_app_role::public.user_role;
  elsif v_app_co is not null then
    v_role := 'vendor';
    select c.id into v_company from public.vendor_companies c where c.id = v_app_co::uuid;
    if v_company is null then
      raise exception 'vendor company % does not exist', v_app_co;
    end if;
  elsif v_req_role = 'vendor' then
    v_role := 'vendor';
  else
    v_role := 'candidate';
  end if;

  if v_role = 'vendor' and v_company is null then
    insert into public.vendor_companies (name, website)
    values (
      coalesce(nullif(trim(new.raw_user_meta_data ->> 'company_name'), ''), v_name),
      nullif(trim(new.raw_user_meta_data ->> 'company_website'), '')
    )
    returning id into v_company;
  end if;

  insert into public.profiles (id, role, full_name, email, phone, vendor_company_id)
  values (new.id, v_role, v_name, new.email, v_phone, v_company);

  if v_role = 'candidate' then
    -- Link to an existing (recruiter-added) record with the same email or phone.
    select c.id into v_cand
    from public.candidates c
    where c.user_id is null
      and (c.email_norm = lower(trim(new.email)) or (v_phone_n is not null and c.phone_norm = v_phone_n))
    order by (c.email_norm = lower(trim(new.email))) desc
    limit 1;

    if v_cand is not null then
      update public.candidates set user_id = new.id where id = v_cand;
    else
      insert into public.candidates (user_id, first_name, last_name, email, phone, source)
      values (
        new.id, v_first, v_last, new.email,
        -- don't fail sign-up if the phone already belongs to another record
        case when v_phone_n is not null
              and exists (select 1 from public.candidates c where c.phone_norm = v_phone_n)
             then null else v_phone end,
        'self'
      );
    end if;
  end if;

  return new;
end;
$$;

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

  if v_role in ('admin', 'recruiter', 'manager') then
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

-- ---------- unclaimed queue: managers + admins only -----------------------------
create or replace view public.unclaimed_candidates as
  select
    c.id, c.primary_skill, c.skills, c.experience_years, c.visa, c.location,
    c.willing_to_relocate, c.work_types, c.available_from, c.expected_rate,
    (c.resume_path is not null) as has_resume,
    c.created_at,
    coalesce((
      select array_agg(j.title order by a.created_at desc)
      from public.applications a join public.jobs j on j.id = a.job_id
      where a.candidate_id = c.id
    ), '{}') as applied_job_titles,
    (select max(a.created_at) from public.applications a where a.candidate_id = c.id) as last_applied_at
  from public.candidates c
  left join public.profiles p on p.id = c.user_id
  where c.owner_id is null
    and (c.user_id is null or p.status = 'active')
    and (public.auth_is_manager() or public.auth_role() = 'admin');

-- Claim for yourself (managers only).
create or replace function public.claim_candidate(p_candidate uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.auth_is_manager() then
    raise exception 'Only bench sales managers can claim unclaimed candidates' using errcode = '42501';
  end if;
  return public.assign_unclaimed(p_candidate, auth.uid());
end;
$$;
revoke all on function public.claim_candidate(uuid) from public, anon;
grant execute on function public.claim_candidate(uuid) to authenticated;

-- Manager/admin hands an UNCLAIMED candidate to an active recruiter or manager
-- (themselves included). Returns false if someone already took it.
create or replace function public.assign_unclaimed(p_candidate uuid, p_owner uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if not (public.auth_is_manager() or public.auth_role() = 'admin') then
    raise exception 'Only bench sales managers and admins can assign candidates' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_owner and role in ('recruiter', 'manager') and status = 'active'
  ) then
    raise exception 'Assignee must be an active recruiter or manager';
  end if;

  update public.candidates
     set owner_id = p_owner, claimed_at = now()
   where id = p_candidate and owner_id is null;
  if not found then
    return false;
  end if;

  insert into public.ownership_history (candidate_id, from_owner, to_owner, changed_by, reason)
  values (p_candidate, null, p_owner, v_me, case when p_owner = v_me then 'claimed' else 'assigned' end);
  insert into public.activity_log (actor_id, action, entity_type, entity_id, details)
  values (v_me, case when p_owner = v_me then 'candidate.claimed' else 'candidate.assigned' end,
          'candidate', p_candidate, jsonb_build_object('to', p_owner));
  return true;
end;
$$;
revoke all on function public.assign_unclaimed(uuid, uuid) from public, anon;
grant execute on function public.assign_unclaimed(uuid, uuid) to authenticated;

-- Admin reassign/release: managers are valid owners too.
create or replace function public.assign_candidate(p_candidate uuid, p_new_owner uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me  uuid := auth.uid();
  v_old uuid;
begin
  if public.auth_role() is distinct from 'admin' then
    raise exception 'Only admins can reassign candidates' using errcode = '42501';
  end if;
  if p_new_owner is not null and not exists (
    select 1 from public.profiles where id = p_new_owner and role in ('recruiter', 'manager') and status = 'active'
  ) then
    raise exception 'New owner must be an active recruiter or manager';
  end if;

  select owner_id into v_old from public.candidates where id = p_candidate for update;
  if not found then
    raise exception 'Candidate not found';
  end if;
  if v_old is not distinct from p_new_owner then
    return;
  end if;

  update public.candidates
     set owner_id = p_new_owner,
         claimed_at = case when p_new_owner is null then null else now() end
   where id = p_candidate;

  insert into public.ownership_history (candidate_id, from_owner, to_owner, changed_by, reason)
  values (p_candidate, v_old, p_new_owner, v_me,
          coalesce(nullif(trim(p_reason), ''), case when p_new_owner is null then 'released' else 'reassigned' end));
  insert into public.activity_log (actor_id, action, entity_type, entity_id, details)
  values (v_me, case when p_new_owner is null then 'candidate.released' else 'candidate.reassigned' end,
          'candidate', p_candidate, jsonb_build_object('from', v_old, 'to', p_new_owner, 'reason', p_reason));
end;
$$;
