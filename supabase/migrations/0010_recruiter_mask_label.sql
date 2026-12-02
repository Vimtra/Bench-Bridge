-- =============================================================================
-- 0010: public naming. Vendors are called "Recruiters" outside the internal team,
-- so a vendor name typed into a job title/description is masked as "[Recruiter]"
-- (was "[Vendor]") in every candidate-facing view. Same columns, same filters.
-- Run in the Supabase SQL editor (role: postgres, primary database).
-- =============================================================================

create or replace view public.job_board as
  select
    j.id,
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Recruiter]') as title,
    public.mask_term(public.mask_term(j.description, j.end_client, '[Client]'), vc.name, '[Recruiter]') as description,
    j.skills, j.experience_min, j.location, j.work_mode,
    j.employment_types, j.visa_allowed, j.duration, j.positions, j.candidate_pay_rate,
    j.created_at
  from public.jobs j
  join public.vendor_companies vc on vc.id = j.vendor_company_id
  where j.status = 'open'
    and public.auth_role() in ('candidate', 'recruiter', 'admin');

revoke all on public.job_board from anon, public;
grant select on public.job_board to authenticated;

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
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Recruiter]') as title,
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

-- ---------- Candidate's pending RTR requests ----------------------------------
create or replace view public.my_rtr_requests as
  select
    s.id as submission_id,
    j.id as job_id,
    public.mask_term(public.mask_term(j.title, j.end_client, '[Client]'), vc.name, '[Recruiter]') as title,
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
