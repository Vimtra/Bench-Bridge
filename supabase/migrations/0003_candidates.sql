-- =============================================================================
-- BenchBridge — Phases 3 + 4: candidates, job board, ownership
--   * job_board               masked jobs for candidates (no vendor / client / bill rate)
--   * unclaimed_candidates    masked previews of unowned candidates for recruiters
--   * my_applications         candidate-visible status per job
--   * claim_candidate()       first recruiter to claim becomes owner
--   * find_candidate_duplicate()  "owned by X" check without leaking details
--   * assign_candidate()      admin reassign / release (ownership never auto-releases)
--   * applications only to open jobs
-- Resumes live in the private `resumes` bucket. All file access goes through
-- server code (secret key) after a role check, so no storage policies are added.
-- Run in the Supabase SQL editor (role: postgres, primary database).
-- =============================================================================

-- ---------- helpers ----------------------------------------------------------
create or replace function public.norm_email(p text) returns text
language sql immutable as $$ select nullif(lower(trim(coalesce(p, ''))), '') $$;

create or replace function public.norm_phone(p text) returns text
language sql immutable as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '')
$$;

create or replace function public.norm_linkedin(p text) returns text
language sql immutable as $$
  select nullif(lower(substring(coalesce(p, '') from '/in/([^/?#]+)')), '')
$$;

-- Is this job open? (candidates can't read `jobs` directly, so policies use this)
create or replace function public.job_is_open(p_job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs where id = p_job and status = 'open')
$$;

-- Replace every case-insensitive whole-word occurrence of `needle` in `txt`.
create or replace function public.mask_term(txt text, needle text, replacement text) returns text
language sql immutable as $$
  select case
    when txt is null or length(trim(coalesce(needle, ''))) < 2 then txt
    else regexp_replace(
      txt,
      '\m' || regexp_replace(trim(needle), '([.*+?^${}()|\[\]\\])', '\\\1', 'g') || '\M',
      replacement, 'gi')
  end
$$;

-- ---------- Job board (candidate-safe columns only) ---------------------------
-- Vendors sometimes type the client or their own name into the title/description:
-- those are masked so candidates never see who the vendor or end client is.
create or replace view public.job_board as
  select
    j.id,
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Vendor]') as title,
    public.mask_term(public.mask_term(j.description, j.end_client, '[Client]'), vc.name, '[Vendor]') as description,
    j.skills, j.experience_min, j.location, j.work_mode,
    j.employment_types, j.visa_allowed, j.duration, j.positions, j.candidate_pay_rate,
    j.created_at
  from public.jobs j
  join public.vendor_companies vc on vc.id = j.vendor_company_id
  where j.status = 'open'
    and public.auth_role() in ('candidate', 'recruiter', 'admin');

revoke all on public.job_board from anon, public;
grant select on public.job_board to authenticated;

-- ---------- Unclaimed candidates (masked preview for recruiters) --------------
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
    and (c.user_id is null or p.status = 'active')   -- hide blocked candidates
    and public.auth_role() in ('recruiter', 'admin');

revoke all on public.unclaimed_candidates from anon, public;
grant select on public.unclaimed_candidates to authenticated;

-- ---------- Candidate's own applications with candidate-visible status ---------
-- Covers jobs the candidate applied to AND jobs a recruiter submitted them to.
create or replace view public.my_applications as
  with me as (select public.auth_candidate_id() as cid),
  latest_sub as (
    select distinct on (s.job_id) s.job_id, s.id as submission_id, s.status, s.rtr_status, s.updated_at
    from public.submissions s, me
    where s.candidate_id = me.cid
    order by s.job_id, s.created_at desc
  ),
  apps as (
    select a.job_id, a.id as application_id, a.status, a.created_at
    from public.applications a, me
    where a.candidate_id = me.cid
  ),
  jobs_for_me as (
    select job_id from apps union select job_id from latest_sub
  )
  select
    j.id as job_id,
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Vendor]') as title,
    j.location,
    j.work_mode,
    a.application_id,
    a.created_at as applied_at,
    ls.submission_id,
    ls.rtr_status,
    case
      when ls.status = 'rtr_pending'                          then 'Under Review'
      when ls.status = 'submitted'                            then 'Submitted'
      when ls.status = 'interview'                            then 'Interview'
      when ls.status = 'selected'                             then 'Selected'
      when ls.status in ('rejected', 'withdrawn', 'rtr_declined') then 'Not Selected'
      when a.status in ('reviewed', 'converted')              then 'Under Review'
      when a.status = 'declined'                              then 'Not Selected'
      else 'Applied'
    end as status,
    greatest(a.created_at, ls.updated_at) as last_update
  from jobs_for_me f
  join public.jobs j on j.id = f.job_id
  join public.vendor_companies vc on vc.id = j.vendor_company_id
  left join apps a on a.job_id = f.job_id
  left join latest_sub ls on ls.job_id = f.job_id
  where public.auth_role() = 'candidate';

revoke all on public.my_applications from anon, public;
grant select on public.my_applications to authenticated;

-- ---------- Applications: only to open jobs, once -----------------------------
drop policy if exists applications_insert_candidate on public.applications;
create policy applications_insert_candidate on public.applications for insert to authenticated with check (
  (select public.auth_role()) = 'candidate'
  and candidate_id = (select public.auth_candidate_id())
  and status = 'applied'
  and public.job_is_open(job_id)
);

-- ---------- Claim (first recruiter wins) --------------------------------------
create or replace function public.claim_candidate(p_candidate uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if public.auth_role() is distinct from 'recruiter' then
    raise exception 'Only recruiters can claim candidates' using errcode = '42501';
  end if;

  update public.candidates
     set owner_id = v_me, claimed_at = now()
   where id = p_candidate and owner_id is null;
  if not found then
    return false;  -- already owned (someone else was faster) or doesn't exist
  end if;

  insert into public.ownership_history (candidate_id, from_owner, to_owner, changed_by, reason)
  values (p_candidate, null, v_me, v_me, 'claimed');
  insert into public.activity_log (actor_id, action, entity_type, entity_id)
  values (v_me, 'candidate.claimed', 'candidate', p_candidate);
  return true;
end;
$$;
revoke all on function public.claim_candidate(uuid) from public, anon;
grant execute on function public.claim_candidate(uuid) to authenticated;

-- ---------- Duplicate check ---------------------------------------------------
-- Returns at most one row describing who holds a matching candidate.
--   relation = 'mine'      → candidate_id is returned (it's yours)
--   relation = 'unowned'   → candidate_id is returned (you may claim it)
--   relation = 'other'     → only the owner's name; candidate_id is NULL
create or replace function public.find_candidate_duplicate(
  p_email text default null, p_phone text default null, p_linkedin text default null
)
returns table (candidate_id uuid, relation text, owner_name text, matched_on text)
language sql stable security definer set search_path = ''
as $$
  with hit as (
    select c.id, c.owner_id,
      case
        when public.norm_email(p_email) is not null and c.email_norm = public.norm_email(p_email) then 'email'
        when public.norm_phone(p_phone) is not null and c.phone_norm = public.norm_phone(p_phone) then 'phone'
        else 'linkedin'
      end as matched_on
    from public.candidates c
    where public.auth_role() in ('recruiter', 'admin')
      and (
        (public.norm_email(p_email) is not null and c.email_norm = public.norm_email(p_email))
        or (public.norm_phone(p_phone) is not null and c.phone_norm = public.norm_phone(p_phone))
        or (public.norm_linkedin(p_linkedin) is not null and c.linkedin_norm = public.norm_linkedin(p_linkedin))
      )
    limit 1
  )
  select
    case when h.owner_id is null or h.owner_id = auth.uid() or public.auth_role() = 'admin'
         then h.id end,
    case when h.owner_id is null then 'unowned'
         when h.owner_id = auth.uid() then 'mine'
         else 'other' end,
    p.full_name,
    h.matched_on
  from hit h
  left join public.profiles p on p.id = h.owner_id;
$$;
revoke all on function public.find_candidate_duplicate(text, text, text) from public, anon;
grant execute on function public.find_candidate_duplicate(text, text, text) to authenticated;

-- ---------- Admin: reassign or release ----------------------------------------
-- p_new_owner NULL = release (all recruiters may claim again).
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
    select 1 from public.profiles where id = p_new_owner and role = 'recruiter' and status = 'active'
  ) then
    raise exception 'New owner must be an active recruiter';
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
revoke all on function public.assign_candidate(uuid, uuid, text) from public, anon;
grant execute on function public.assign_candidate(uuid, uuid, text) to authenticated;
