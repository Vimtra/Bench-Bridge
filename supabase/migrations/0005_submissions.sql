-- =============================================================================
-- BenchBridge — Phase 5: submissions, RTR, pipeline
--   * guard trigger: RTR must be accepted (by the candidate) or uploaded (signed PDF)
--     before a submission can move to Submitted / Interview / Selected / Rejected.
--     Recruiters can never mark an RTR "accepted"/"declined" themselves.
--   * respond_rtr()            candidate accepts/declines (timestamp + IP logged)
--   * my_rtr_requests          candidate's pending representation requests (no bill rate)
--   * client_conflicts()       same candidate → same end client within N days (any recruiter)
-- Run in the Supabase SQL editor (role: postgres, primary database).
-- =============================================================================

create or replace function public.submissions_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := public.auth_role();
begin
  -- Only apply rules to signed-in app users; server/maintenance code (no JWT) is trusted.
  if v_role is null then
    if tg_op = 'UPDATE' and new.status = 'submitted' and old.status is distinct from 'submitted' and new.submitted_at is null then
      new.submitted_at := now();
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if v_role = 'recruiter' and (new.status <> 'rtr_pending' or new.rtr_status <> 'pending') then
      raise exception 'New submissions start as RTR pending' using errcode = '42501';
    end if;
    return new;
  end if;

  -- RTR answer only via respond_rtr() (runs as the candidate).
  if new.rtr_status is distinct from old.rtr_status then
    if new.rtr_status in ('accepted', 'declined') and v_role <> 'candidate' then
      raise exception 'Only the candidate can accept or decline an RTR' using errcode = '42501';
    end if;
    if new.rtr_status = 'uploaded' then
      if new.rtr_file_path is null then
        raise exception 'Upload the signed RTR first' using errcode = '42501';
      end if;
      new.rtr_at := now();
    end if;
    if new.rtr_status = 'pending' and old.rtr_status in ('accepted', 'uploaded') then
      raise exception 'RTR cannot be reset once given' using errcode = '42501';
    end if;
  end if;
  if new.rtr_at is distinct from old.rtr_at and new.rtr_status = old.rtr_status and v_role <> 'candidate' then
    new.rtr_at := old.rtr_at;  -- not editable by hand
  end if;

  if new.status is distinct from old.status then
    if new.status in ('submitted', 'interview', 'selected', 'rejected')
       and new.rtr_status not in ('accepted', 'uploaded') then
      raise exception 'RTR is required before sending this candidate' using errcode = '42501';
    end if;
    if new.status = 'rtr_declined' and v_role <> 'candidate' then
      raise exception 'Only the candidate can decline an RTR' using errcode = '42501';
    end if;
    if new.status = 'rtr_pending' and old.status <> 'rtr_pending' then
      raise exception 'A sent submission cannot go back to RTR pending' using errcode = '42501';
    end if;
    if new.status = 'submitted' and new.submitted_at is null then
      new.submitted_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger t_submissions_guard
  before insert or update on public.submissions
  for each row execute function public.submissions_guard();

-- ---------- Candidate answers an RTR ------------------------------------------
create or replace function public.respond_rtr(p_submission uuid, p_accept boolean, p_ip text default null)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_cand uuid := public.auth_candidate_id();
begin
  if public.auth_role() is distinct from 'candidate' or v_cand is null then
    raise exception 'Only candidates can answer RTR requests' using errcode = '42501';
  end if;

  update public.submissions
     set rtr_status = case when p_accept then 'accepted'::public.rtr_status else 'declined'::public.rtr_status end,
         status     = case when p_accept then status else 'rtr_declined'::public.submission_status end,
         rtr_at     = now(),
         rtr_ip     = left(p_ip, 100)
   where id = p_submission
     and candidate_id = v_cand
     and status = 'rtr_pending'
     and rtr_status = 'pending';
  if not found then
    return false;
  end if;

  insert into public.activity_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), case when p_accept then 'rtr.accepted' else 'rtr.declined' end,
          'submission', p_submission, jsonb_build_object('ip', left(p_ip, 100)));
  return true;
end;
$$;
revoke all on function public.respond_rtr(uuid, boolean, text) from public, anon;
grant execute on function public.respond_rtr(uuid, boolean, text) to authenticated;

-- ---------- Candidate's pending RTR requests ----------------------------------
create or replace view public.my_rtr_requests as
  select
    s.id as submission_id,
    j.id as job_id,
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Vendor]') as title,
    j.location,
    j.work_mode,
    j.duration,
    j.employment_types,
    s.pay_rate,
    p.full_name as recruiter_name,
    s.created_at
  from public.submissions s
  join public.jobs j on j.id = s.job_id
  join public.vendor_companies vc on vc.id = j.vendor_company_id
  left join public.profiles p on p.id = s.recruiter_id
  where s.candidate_id = public.auth_candidate_id()
    and s.status = 'rtr_pending'
    and s.rtr_status = 'pending'
    and public.auth_role() = 'candidate';

revoke all on public.my_rtr_requests from anon, public;
grant select on public.my_rtr_requests to authenticated;

-- ---------- Same end client, different job, recently --------------------------
-- Checks ALL submissions of the candidate (including ones by a previous owner),
-- but only returns minimal info. Caller must own the candidate (or be admin).
create or replace function public.client_conflicts(p_candidate uuid, p_job uuid, p_days integer default 90)
returns table (submission_id uuid, job_title text, vendor_name text, end_client text, submitted_at timestamptz, status public.submission_status)
language sql stable security definer set search_path = ''
as $$
  select s.id, j.title, vc.name, j.end_client, coalesce(s.submitted_at, s.created_at), s.status
  from public.jobs target
  join public.jobs j
    on j.id <> target.id
   and nullif(lower(trim(j.end_client)), '') = nullif(lower(trim(target.end_client)), '')
  join public.submissions s on s.job_id = j.id and s.candidate_id = p_candidate
  join public.vendor_companies vc on vc.id = j.vendor_company_id
  where target.id = p_job
    and s.status not in ('rtr_declined', 'withdrawn')
    and coalesce(s.submitted_at, s.created_at) > now() - make_interval(days => greatest(p_days, 0))
    and (
      public.auth_role() = 'admin'
      or (public.auth_role() = 'recruiter'
          and exists (select 1 from public.candidates c where c.id = p_candidate and c.owner_id = auth.uid()))
    )
  order by 5 desc;
$$;
revoke all on function public.client_conflicts(uuid, uuid, integer) from public, anon;
grant execute on function public.client_conflicts(uuid, uuid, integer) to authenticated;

-- ---------- File paths must live in the record's own storage folder ---------------
-- Users can update these columns, so pin them: nobody can point their record at
-- someone else's file (e.g. a resume they saw before a reassignment).
alter table public.candidates
  add constraint resume_path_own_folder check (resume_path is null or resume_path like id::text || '/%');
alter table public.submissions
  add constraint rtr_file_own_folder check (rtr_file_path is null or rtr_file_path like id::text || '/%');

-- rtr_ip is set only by respond_rtr(); recruiters keep their existing column grants.
