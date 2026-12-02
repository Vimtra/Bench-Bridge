-- =============================================================================
-- BenchBridge — Phase 2: vendor jobs
--   * job_submission_counts(): counts per job, never candidate details
--   * filled_at kept in step with job status
--   * auto-fill: job becomes Filled once enough submissions are Selected
--   * vendor team invites: app_metadata.vendor_company_id joins an existing company
-- Run once in the Supabase SQL editor (role postgres, primary database).
-- =============================================================================

-- ---------- Submission counts per job ----------------------------------------
-- Vendors never read submissions (they hold candidate + rate data), so they get
-- counts through this function instead. Staff get counts for every job; vendors
-- only for their own company's jobs; everyone else gets no rows.
-- "submitted" = actually sent to the vendor (RTR-pending/declined and withdrawn don't count).
create or replace function public.job_submission_counts()
returns table (job_id uuid, submitted integer, interviewing integer, selected integer)
language sql stable security definer set search_path = ''
as $$
  select
    j.id,
    (count(s.id) filter (where s.status in ('submitted', 'interview', 'selected', 'rejected')))::integer,
    (count(s.id) filter (where s.status = 'interview'))::integer,
    (count(s.id) filter (where s.status = 'selected'))::integer
  from public.jobs j
  left join public.submissions s on s.job_id = j.id
  where (select public.auth_role()) in ('admin', 'recruiter')
     or ((select public.auth_role()) = 'vendor'
         and j.vendor_company_id = (select public.auth_vendor_company()))
  group by j.id;
$$;
revoke all on function public.job_submission_counts() from public, anon;
grant execute on function public.job_submission_counts() to authenticated;

-- ---------- filled_at follows status ------------------------------------------
-- Set when a job becomes Filled, cleared when it leaves Filled. Callers can't fake it.
create or replace function public.jobs_set_filled_at()
returns trigger language plpgsql as $$
begin
  if new.status = 'filled' then
    if tg_op = 'INSERT' or old.status is distinct from 'filled' then
      new.filled_at := now();
    else
      new.filled_at := old.filled_at;
    end if;
  else
    new.filled_at := null;
  end if;
  return new;
end;
$$;
create trigger t_jobs_filled_at
  before insert or update on public.jobs
  for each row execute function public.jobs_set_filled_at();

-- ---------- Auto-fill when enough candidates are Selected --------------------
-- Runs as the table owner so a recruiter's status change can update the vendor's job.
-- Only moves Open / On Hold jobs; a job the vendor already Closed stays Closed.
create or replace function public.submissions_auto_fill_job()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'selected' and (tg_op = 'INSERT' or old.status is distinct from 'selected') then
    update public.jobs j
       set status = 'filled'
     where j.id = new.job_id
       and j.status in ('open', 'on_hold')
       and (select count(*) from public.submissions s
             where s.job_id = j.id and s.status = 'selected') >= j.positions;
  end if;
  return null;
end;
$$;
revoke all on function public.submissions_auto_fill_job() from public, anon, authenticated;
create trigger t_submissions_auto_fill
  after insert or update of status on public.submissions
  for each row execute function public.submissions_auto_fill_job();

-- ---------- New user → profile (adds vendor team invites) ---------------------
-- Role rules:
--   * admin / recruiter only via app_metadata (settable only with the secret key)
--   * app_metadata.vendor_company_id (also secret-key only) → vendor in that EXISTING company
--   * self sign-up may request 'vendor' (creates a new company); anything else becomes 'candidate'
-- user_metadata is user-controlled, so vendor_company_id there is ignored.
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
  if v_app_role in ('admin', 'recruiter') then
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
