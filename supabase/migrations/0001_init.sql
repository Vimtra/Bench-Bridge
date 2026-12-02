-- =============================================================================
-- BenchBridge — initial schema (Phase 1)
-- Run this once in the Supabase SQL editor (or `supabase db push`).
-- =============================================================================

-- ---------- Enums -------------------------------------------------------------
create type public.user_role as enum ('admin', 'recruiter', 'vendor', 'candidate');
create type public.account_status as enum ('active', 'blocked');
create type public.job_status as enum ('open', 'on_hold', 'filled', 'closed');
create type public.work_mode as enum ('remote', 'hybrid', 'onsite');
create type public.application_status as enum ('applied', 'reviewed', 'converted', 'declined');
create type public.submission_status as enum (
  'rtr_pending', 'rtr_declined', 'submitted', 'interview', 'selected', 'rejected', 'withdrawn'
);
create type public.rtr_status as enum ('pending', 'accepted', 'declined', 'uploaded');
create type public.candidate_source as enum ('self', 'recruiter');

-- ---------- updated_at helper -------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- Tables ------------------------------------------------------------
create table public.vendor_companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  website     text,
  status      public.account_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  role               public.user_role not null,
  full_name          text not null default '',
  email              text not null,
  phone              text,
  status             public.account_status not null default 'active',
  vendor_company_id  uuid references public.vendor_companies (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint vendor_has_company check (role <> 'vendor' or vendor_company_id is not null)
);
create index profiles_role_idx on public.profiles (role);
create index profiles_vendor_company_idx on public.profiles (vendor_company_id);

create table public.candidates (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid unique references auth.users (id) on delete set null,
  owner_id             uuid references public.profiles (id) on delete set null,
  first_name           text not null default '',
  last_name            text not null default '',
  email                text,
  phone                text,
  linkedin_url         text,
  -- normalized keys for duplicate detection (spec §2.2)
  email_norm           text generated always as (nullif(lower(trim(email)), '')) stored,
  phone_norm           text generated always as (
                         nullif(right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10), '')
                       ) stored,
  linkedin_norm        text generated always as (
                         nullif(lower(substring(coalesce(linkedin_url, '') from '/in/([^/?#]+)')), '')
                       ) stored,
  location             text,
  willing_to_relocate  boolean not null default false,
  visa                 text,
  work_types           text[] not null default '{}',
  experience_years     numeric(4, 1),
  primary_skill        text,
  skills               text[] not null default '{}',
  expected_rate        numeric(8, 2),
  available_from       date,
  summary              text,
  resume_path          text,
  parsed_json          jsonb,
  source               public.candidate_source not null default 'self',
  claimed_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index candidates_email_norm_uq on public.candidates (email_norm) where email_norm is not null;
create unique index candidates_phone_norm_uq on public.candidates (phone_norm) where phone_norm is not null;
create unique index candidates_linkedin_norm_uq on public.candidates (linkedin_norm) where linkedin_norm is not null;
create index candidates_owner_idx on public.candidates (owner_id);

create table public.ownership_history (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.candidates (id) on delete cascade,
  from_owner    uuid references public.profiles (id) on delete set null,
  to_owner      uuid references public.profiles (id) on delete set null,
  changed_by    uuid references public.profiles (id) on delete set null,
  reason        text,
  created_at    timestamptz not null default now()
);
create index ownership_history_candidate_idx on public.ownership_history (candidate_id);

create table public.jobs (
  id                  uuid primary key default gen_random_uuid(),
  vendor_company_id   uuid not null references public.vendor_companies (id) on delete cascade,
  posted_by           uuid references public.profiles (id) on delete set null,
  title               text not null,
  description         text not null default '',
  end_client          text,
  skills              text[] not null default '{}',
  experience_min      numeric(4, 1),
  location            text,
  work_mode           public.work_mode not null default 'onsite',
  employment_types    text[] not null default '{}',
  visa_allowed        text[] not null default '{}',
  duration            text,
  positions           integer not null default 1 check (positions > 0),
  max_bill_rate       numeric(8, 2),
  candidate_pay_rate  numeric(8, 2),
  contact_email       text,
  status              public.job_status not null default 'open',
  filled_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index jobs_vendor_company_idx on public.jobs (vendor_company_id);
create index jobs_status_idx on public.jobs (status);

create table public.applications (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.candidates (id) on delete cascade,
  job_id        uuid not null references public.jobs (id) on delete cascade,
  status        public.application_status not null default 'applied',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (candidate_id, job_id)
);
create index applications_job_idx on public.applications (job_id);

create table public.submissions (
  id                   uuid primary key default gen_random_uuid(),
  candidate_id         uuid not null references public.candidates (id) on delete cascade,
  job_id               uuid not null references public.jobs (id) on delete cascade,
  recruiter_id         uuid not null references public.profiles (id),
  application_id       uuid references public.applications (id) on delete set null,
  pay_rate             numeric(8, 2),
  bill_rate            numeric(8, 2),
  margin               numeric(8, 2) generated always as (bill_rate - pay_rate) stored,
  status               public.submission_status not null default 'rtr_pending',
  rtr_status           public.rtr_status not null default 'pending',
  rtr_at               timestamptz,
  rtr_ip               text,
  rtr_file_path        text,
  dup_override_reason  text,
  submitted_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
-- same candidate + same job is blocked, unless the earlier one was declined/withdrawn
create unique index submissions_active_uq on public.submissions (candidate_id, job_id)
  where status not in ('rtr_declined', 'withdrawn');
create index submissions_recruiter_idx on public.submissions (recruiter_id);
create index submissions_job_idx on public.submissions (job_id);

create table public.interviews (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.submissions (id) on delete cascade,
  round          integer not null default 1,
  scheduled_at   timestamptz,
  mode           text,
  interviewer    text,
  feedback       text,
  result         text not null default 'pending'
                 check (result in ('pending', 'passed', 'failed', 'no_show', 'cancelled')),
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index interviews_submission_idx on public.interviews (submission_id);

create table public.placements (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null unique references public.submissions (id) on delete cascade,
  start_date     date,
  end_date       date,
  pay_rate       numeric(8, 2),
  bill_rate      numeric(8, 2),
  margin         numeric(8, 2) generated always as (bill_rate - pay_rate) stored,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.notes (
  id           uuid primary key default gen_random_uuid(),
  entity_type  text not null check (entity_type in ('candidate', 'job', 'submission')),
  entity_id    uuid not null,
  author_id    uuid not null references public.profiles (id) on delete cascade,
  body         text not null,
  remind_at    timestamptz,
  done         boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index notes_entity_idx on public.notes (entity_type, entity_id);
create index notes_reminders_idx on public.notes (author_id, remind_at) where done = false;

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.activity_log (
  id           bigserial primary key,
  actor_id     uuid references public.profiles (id) on delete set null,
  action       text not null,
  entity_type  text,
  entity_id    uuid,
  details      jsonb not null default '{}',
  created_at   timestamptz not null default now()
);
create index activity_log_created_idx on public.activity_log (created_at desc);
create index activity_log_actor_idx on public.activity_log (actor_id);

create table public.settings (
  key    text primary key,
  value  jsonb not null
);
insert into public.settings (key, value) values
  ('company_name', '"BenchBridge"'),
  ('duplicate_client_window_days', '90');

-- updated_at triggers
create trigger t_vendor_companies_updated before update on public.vendor_companies for each row execute function public.set_updated_at();
create trigger t_profiles_updated         before update on public.profiles         for each row execute function public.set_updated_at();
create trigger t_candidates_updated       before update on public.candidates       for each row execute function public.set_updated_at();
create trigger t_jobs_updated             before update on public.jobs             for each row execute function public.set_updated_at();
create trigger t_applications_updated     before update on public.applications     for each row execute function public.set_updated_at();
create trigger t_submissions_updated      before update on public.submissions      for each row execute function public.set_updated_at();
create trigger t_interviews_updated       before update on public.interviews       for each row execute function public.set_updated_at();
create trigger t_placements_updated       before update on public.placements       for each row execute function public.set_updated_at();
create trigger t_notes_updated            before update on public.notes            for each row execute function public.set_updated_at();

-- ---------- Auth helpers used by RLS -----------------------------------------
-- Role of the signed-in user, or NULL when signed out / blocked.
create or replace function public.auth_role()
returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.status = 'active';
$$;

create or replace function public.auth_vendor_company()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.vendor_company_id from public.profiles p
  join public.vendor_companies c on c.id = p.vendor_company_id
  where p.id = auth.uid() and p.status = 'active' and c.status = 'active';
$$;

create or replace function public.auth_candidate_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.id from public.candidates c
  join public.profiles p on p.id = c.user_id
  where c.user_id = auth.uid() and p.status = 'active';
$$;

-- ---------- New user → profile (+ vendor company / candidate record) ---------
-- Role rules:
--   * admin / recruiter only via app_metadata (settable only with the service role)
--   * self sign-up may request 'vendor'; anything else becomes 'candidate'
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_app_role  text := new.raw_app_meta_data ->> 'role';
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
  elsif v_req_role = 'vendor' then
    v_role := 'vendor';
  else
    v_role := 'candidate';
  end if;

  if v_role = 'vendor' then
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security -----------------------------------------------
alter table public.vendor_companies  enable row level security;
alter table public.profiles          enable row level security;
alter table public.candidates        enable row level security;
alter table public.ownership_history enable row level security;
alter table public.jobs              enable row level security;
alter table public.applications      enable row level security;
alter table public.submissions       enable row level security;
alter table public.interviews        enable row level security;
alter table public.placements        enable row level security;
alter table public.notes             enable row level security;
alter table public.notifications     enable row level security;
alter table public.activity_log      enable row level security;
alter table public.settings          enable row level security;

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- profiles
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and role in ('recruiter', 'admin'))
  or ((select public.auth_role()) = 'vendor' and vendor_company_id = (select public.auth_vendor_company()))
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- vendor_companies
create policy vendor_companies_select on public.vendor_companies for select to authenticated using (
  (select public.auth_role()) in ('admin', 'recruiter')
  or id = (select public.auth_vendor_company())
);
create policy vendor_companies_update_own on public.vendor_companies for update to authenticated
  using (id = (select public.auth_vendor_company()))
  with check (id = (select public.auth_vendor_company()));
revoke insert, update, delete on public.vendor_companies from authenticated;
grant update (name, website) on public.vendor_companies to authenticated;

-- candidates: admin all, recruiter only owned, candidate only self
create policy candidates_select on public.candidates for select to authenticated using (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and owner_id = auth.uid())
  or ((select public.auth_role()) = 'candidate' and user_id = auth.uid())
);
create policy candidates_insert_recruiter on public.candidates for insert to authenticated with check (
  (select public.auth_role()) = 'recruiter' and owner_id = auth.uid() and source = 'recruiter' and user_id is null
);
create policy candidates_update on public.candidates for update to authenticated using (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and owner_id = auth.uid())
  or ((select public.auth_role()) = 'candidate' and user_id = auth.uid())
) with check (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and owner_id = auth.uid())
  or ((select public.auth_role()) = 'candidate' and user_id = auth.uid())
);
-- ownership / linkage can only change through server-side admin code or SQL functions
revoke update, delete on public.candidates from authenticated;
grant update (
  first_name, last_name, email, phone, linkedin_url, location, willing_to_relocate, visa,
  work_types, experience_years, primary_skill, skills, expected_rate, available_from,
  summary, resume_path, parsed_json
) on public.candidates to authenticated;

-- ownership_history: read-only, admins + involved recruiters
create policy ownership_history_select on public.ownership_history for select to authenticated using (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and auth.uid() in (from_owner, to_owner))
);
revoke insert, update, delete on public.ownership_history from authenticated;

-- jobs: staff see all, vendors see own company. Candidates use a masked view (Phase 3).
create policy jobs_select on public.jobs for select to authenticated using (
  (select public.auth_role()) in ('admin', 'recruiter')
  or ((select public.auth_role()) = 'vendor' and vendor_company_id = (select public.auth_vendor_company()))
);
create policy jobs_insert_vendor on public.jobs for insert to authenticated with check (
  (select public.auth_role()) = 'vendor'
  and vendor_company_id = (select public.auth_vendor_company())
  and posted_by = auth.uid()
);
create policy jobs_update_vendor on public.jobs for update to authenticated
  using ((select public.auth_role()) = 'vendor' and vendor_company_id = (select public.auth_vendor_company()))
  with check ((select public.auth_role()) = 'vendor' and vendor_company_id = (select public.auth_vendor_company()));
revoke update, delete on public.jobs from authenticated;
grant update (
  title, description, end_client, skills, experience_min, location, work_mode, employment_types,
  visa_allowed, duration, positions, max_bill_rate, contact_email, status, filled_at
) on public.jobs to authenticated;

-- applications
create policy applications_select on public.applications for select to authenticated using (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'candidate' and candidate_id = (select public.auth_candidate_id()))
  or ((select public.auth_role()) = 'recruiter' and exists (
        select 1 from public.candidates c where c.id = candidate_id and c.owner_id = auth.uid()))
);
create policy applications_insert_candidate on public.applications for insert to authenticated with check (
  (select public.auth_role()) = 'candidate'
  and candidate_id = (select public.auth_candidate_id())
  and status = 'applied'
);
create policy applications_update_recruiter on public.applications for update to authenticated
  using ((select public.auth_role()) = 'recruiter' and exists (
        select 1 from public.candidates c where c.id = candidate_id and c.owner_id = auth.uid()))
  with check ((select public.auth_role()) = 'recruiter' and exists (
        select 1 from public.candidates c where c.id = candidate_id and c.owner_id = auth.uid()));
revoke update, delete on public.applications from authenticated;
grant update (status) on public.applications to authenticated;

-- submissions: recruiter only own submissions of owned candidates; admin all
create policy submissions_select on public.submissions for select to authenticated using (
  (select public.auth_role()) = 'admin'
  or ((select public.auth_role()) = 'recruiter' and recruiter_id = auth.uid())
);
create policy submissions_insert_recruiter on public.submissions for insert to authenticated with check (
  (select public.auth_role()) = 'recruiter'
  and recruiter_id = auth.uid()
  and exists (select 1 from public.candidates c where c.id = candidate_id and c.owner_id = auth.uid())
);
create policy submissions_update_recruiter on public.submissions for update to authenticated
  using ((select public.auth_role()) = 'recruiter' and recruiter_id = auth.uid())
  with check ((select public.auth_role()) = 'recruiter' and recruiter_id = auth.uid());
revoke update, delete on public.submissions from authenticated;
-- candidate/job/recruiter can never be changed after creation.
-- (RTR acceptance by the candidate is handled by a SECURITY DEFINER function in Phase 5.)
grant update (
  pay_rate, bill_rate, status, rtr_status, rtr_file_path, dup_override_reason, submitted_at
) on public.submissions to authenticated;

-- interviews / placements follow their submission
create policy interviews_all on public.interviews for all to authenticated using (
  (select public.auth_role()) = 'admin'
  or exists (select 1 from public.submissions s where s.id = submission_id and s.recruiter_id = auth.uid()
             and (select public.auth_role()) = 'recruiter')
) with check (
  (select public.auth_role()) = 'admin'
  or exists (select 1 from public.submissions s where s.id = submission_id and s.recruiter_id = auth.uid()
             and (select public.auth_role()) = 'recruiter')
);
create policy placements_all on public.placements for all to authenticated using (
  (select public.auth_role()) = 'admin'
  or exists (select 1 from public.submissions s where s.id = submission_id and s.recruiter_id = auth.uid()
             and (select public.auth_role()) = 'recruiter')
) with check (
  (select public.auth_role()) = 'admin'
  or exists (select 1 from public.submissions s where s.id = submission_id and s.recruiter_id = auth.uid()
             and (select public.auth_role()) = 'recruiter')
);

-- notes: author (staff) or admin
create policy notes_all on public.notes for all to authenticated using (
  (select public.auth_role()) = 'admin'
  or (author_id = auth.uid() and (select public.auth_role()) = 'recruiter')
) with check (
  author_id = auth.uid() and (select public.auth_role()) in ('admin', 'recruiter')
);

-- notifications: own only; may only mark read
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- activity_log: admin reads all, users read own; users may append own actions
create policy activity_log_select on public.activity_log for select to authenticated using (
  (select public.auth_role()) = 'admin' or actor_id = auth.uid()
);
create policy activity_log_insert on public.activity_log for insert to authenticated with check (
  actor_id = auth.uid() and (select public.auth_role()) is not null
);
revoke update, delete on public.activity_log from authenticated;

-- settings: everyone signed in may read; changes go through admin server code
create policy settings_select on public.settings for select to authenticated using (true);
revoke insert, update, delete on public.settings from authenticated;

-- ---------- Storage buckets (private) -----------------------------------------
insert into storage.buckets (id, name, public) values
  ('resumes', 'resumes', false),
  ('rtr', 'rtr', false)
on conflict (id) do nothing;
