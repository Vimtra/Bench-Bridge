# BenchBridge — Product Spec (v1)

Internal bench sales portal for one company. No payments. Functionality first, design secondary.

---

## 1. Roles

| Role | How the account is created | Summary |
|---|---|---|
| **Admin** | Seeded at setup | Sees and controls everything |
| **Bench Sales Manager** | Created (or promoted from recruiter) by Admin | Everything a recruiter can do, **plus** the unclaimed queue: claims candidates for themselves or assigns them to recruiters/managers |
| **Bench Sales Recruiter** | Created by Admin only | Owns candidates, markets them, submits them to vendors |
| **Vendor** | Self sign-up + email verification (no approval). Multiple users per vendor company | Posts jobs, sees only their own jobs + status + submission counts |
| **Candidate** | Self sign-up + email verification (recruiters can also add candidates) | Builds profile, uploads resume, browses masked jobs, applies, tracks status |

**Naming:** publicly (landing page, sign-up, and the vendor's own portal) vendors are called **"Recruiters"** and sign up at `/signup/recruiter`; our own staff is called the **"bench sales team"**. Only the internal team (recruiters, managers, admin) sees the word **"Vendor"**. In code and the database the role stays `vendor`.

Recruiters are equal to each other; managers additionally control the unclaimed queue. Admin can block any user or vendor company, and promote/demote recruiters ↔ managers.

---

## 2. Core rules

### 2.1 Candidate ownership
- Every candidate has **0 or 1 owning recruiter**.
- **Owned candidate applies to a job** → only the owner is notified.
- **Unowned candidate applies / signs up** → **bench sales managers** are notified (admins if there are no managers). Only **managers and admins** see the unclaimed queue: a **masked preview** (skills, experience, visa, location — no name, email, phone, LinkedIn, or resume). A manager can **Claim for me** or **Assign to** any active recruiter/manager; an admin can assign. First assignment wins. Regular recruiters never see unclaimed candidates.
- **Shared job links:** a recruiter's or manager's share link is tagged with their id (`/jobs/<id>?ref=<them>`). An **unowned** candidate who opens it and reaches the apply step (signed in) is **assigned to that recruiter automatically**, even before the profile is complete, so they can follow up. The recruiter and the candidate are notified, managers aren't, and the ownership history reason is `shared_link`. Already-owned candidates are never moved; blocked or non-staff referrers are ignored.
- Non-owners **never** see an owned candidate's details.
- **Ownership never auto-releases.** Only Admin can reassign or release a candidate. Every ownership change is recorded in the ownership history.

### 2.2 Duplicate detection
Email, phone, LinkedIn URL and at least one employment type are **required** on every candidate profile.

A candidate is the same person if any of these match (normalized): **email**, **phone** (digits only), **LinkedIn URL** (profile slug). A **name match in either order** ("Nikhil Akula" = "Akula Nikhil") is a soft duplicate: the recruiter sees who holds that candidate and must confirm "This is a different person" to add them anyway. These checks also run right after a resume is auto-filled.
- A recruiter adding a candidate who already exists:
  - owned by someone else → blocked: "This candidate is owned by **<Recruiter Name>**." No details shown.
  - unowned → offered "Claim existing candidate" instead of creating a duplicate.
- A candidate signing up with an email/phone that a recruiter already added → their account is linked to the existing profile (ownership kept).

### 2.3 What each role can see

| Data | Admin | Recruiter | Vendor | Candidate |
|---|---|---|---|---|
| Vendor company / contact / end client on a job | ✅ | ✅ | own only | ❌ |
| Job title, skills, location, mode, duration, visa, type | ✅ | ✅ | own only | ✅ |
| Max bill rate | ✅ | ✅ | own only | ❌ |
| Candidate-facing pay rate | ✅ | ✅ | ❌ | ✅ |
| Candidate full profile | ✅ | owner only | ❌ never | self |
| Masked candidate preview | ✅ | unowned only | ❌ | — |
| Submissions (who, rates, margin) | ✅ | own submissions | ❌ (count only) | own status only |
| Margin | ✅ | own submissions | ❌ | ❌ |
| Activity log | ✅ all | own actions | ❌ | ❌ |

**Enforcement:** All of this is enforced server-side (Next.js server actions + Supabase Row Level Security). Restricted columns such as vendor name, end client, bill rate, and margin are never sent to a browser that isn't allowed to see them.

### 2.4 Vendor view (Option B)
Vendors never see candidates in the portal. For each of their jobs they see:
- Job details + status: **Open / On Hold / Filled / Closed**
- **Submission counts:** submitted, interviewing, selected

The vendor can edit, put on hold, mark filled, or close their jobs. A job becomes **Filled** automatically when a recruiter marks a candidate **Selected** on it. The vendor sees "Filled".

### 2.5 Submission flow
1. Recruiter picks one of their owned candidates and a job (or converts a candidate's application). The recruiter enters the **pay rate** and **submitted bill rate**, and **margin** is calculated automatically.
2. **Duplicate checks:**
   - same candidate + same job → **blocked**
   - same candidate + same **end client** via a different vendor within 90 days → **warning** (recruiter can override, override is logged)
3. **RTR:** candidate receives email + in-portal request: *"Authorize <Company> to represent you for <Job title> at $X/hr."*
   - **Accept** → timestamp + IP logged
   - **Decline** → submission cancelled
   - Recruiter may instead **upload a signed RTR PDF** (logged as manual RTR)
4. Once RTR is accepted, a **"Send to vendor"** button appears:
   - downloads the candidate's resume file
   - opens a **Gmail compose draft** in a new tab (`mail.google.com/mail/?view=cm&to=…&su=…&body=…`) prefilled with the vendor contact email, a subject (job title + candidate name), and a body (summary, rate, availability, visa)
   - recruiter drags the downloaded resume into the draft and sends from their own Gmail
   - a "Use default mail app" option falls back to `mailto:` for people who don't use Gmail
5. Recruiter confirms "Sent", and the submission is marked **Submitted** with a timestamp.
6. Recruiter updates the status manually as the vendor responds.

### 2.6 Pipelines

**Submission status (internal):**
`RTR Pending → Submitted → Interview → Selected / Rejected / Withdrawn` (+ `RTR Declined`)

**Candidate-visible status (per job):**
| Internal state | Candidate sees |
|---|---|
| Applied, not yet reviewed | Applied |
| Owner viewed / RTR pending | Under Review |
| Submitted | Submitted |
| Interview | Interview |
| Selected | Selected |
| Rejected / Withdrawn / application declined | Not Selected |

**Job status:** `Open → On Hold → Filled / Closed`

---

## 3. Features by role

### Candidate
- Sign up, verify email, log in, reset password
- Profile: name, email, phone, LinkedIn, current location, relocation (Y/N), visa (USC, GC, GC-EAD, H1B, H4-EAD, L2-EAD, OPT, STEM-OPT, CPT, TN, Other), work types (C2C/W2/1099), experience, primary skill, skills, expected rate, availability date, summary
- **Resume upload (PDF/DOCX) + AI parsing** auto-fills the profile, and the candidate reviews and confirms before saving
- Browse jobs (masked), search/filter, see match score, apply (one click)
- My applications with candidate-visible status
- RTR requests: accept / decline
- Notifications (in-app + email)

### Recruiter
- Dashboard: my bench count, pending RTRs, today's interviews, reminders, new applications, unclaimed candidates
- **Unclaimed queue:** masked previews + Claim
- **My bench:** owned candidates (full profiles), add candidate (resume upload + AI parse + duplicate check), edit, notes
- **Applications inbox:** applications from my candidates. I can convert one to a submission or decline it
- **Jobs:** all jobs with full details, filter, **suggested candidates from my bench** (matching)
- **Submissions:** create, RTR, Send to vendor (Gmail draft), status updates, interviews, placements
- **Share a job (e.g. on LinkedIn):** each job page has a public apply link (`/jobs/<id>`, no vendor/client names or bill rate). A visitor clicks **Apply now** → signs in or creates a candidate account → completes their profile → the application is sent automatically. Every application requires a complete profile (resume and all fields except "willing to relocate").
- **Hotlist generator:** select bench candidates and generate a formatted hotlist with no names or contact details (skills, experience, visa, location, rate, availability). Copy it or open it as a Gmail draft
- Notes + follow-up reminders on candidates, jobs, and submissions
- My stats: submissions, interviews, placements (week/month)

### Vendor
- Sign up (company name, your name, email, phone), verify email, log in
- Company users: invite colleagues from the same vendor company
- Post / edit jobs: title, description, end client (hidden from candidates), skills, experience, location, mode (Remote/Hybrid/Onsite), employment types (C2C/W2/1099), visa accepted, duration, max bill rate, contact email for submissions, number of positions
- My jobs: status + submission counts. Change status (Open / On Hold / Filled / Closed)

### Admin
- Dashboard: totals and trends (candidates, owned/unowned, jobs by status, submissions, interviews, placements), per-recruiter leaderboard, top vendors
- Users: create/deactivate recruiters, block/unblock vendors and candidates, reset access
- Candidates: see all, **reassign/release ownership**, ownership history
- Jobs: see/edit all, set candidate-facing pay rate
- Submissions/interviews/placements: see all, with rates and margin
- **Activity log:** every action (who, what, when), filterable
- **Export to Excel/CSV:** candidates, jobs, submissions, placements
- Settings: company name, email templates, duplicate-client window (default 90 days)

### Shared
- Interviews per submission: round, date/time, mode, interviewer, feedback, result
- Placements when Selected: start date, end date, pay rate, bill rate, margin
- Notifications: in-app bell + email
- Global search (scoped to what each role is allowed to see)

---

## 4. Notifications

| Event | Who is notified |
|---|---|
| Candidate (owned) applies | Owner |
| Candidate (unowned) signs up / applies | All recruiters |
| Candidate claimed | Candidate ("A recruiter is reviewing your profile") |
| RTR requested | Candidate |
| RTR accepted / declined | Owner |
| Submission status change | Candidate (mapped status) |
| New job posted | All recruiters + matching candidates |
| Job status changed | All recruiters |
| Interview scheduled | Candidate + owner |
| Reminder due | Recruiter |
| Ownership reassigned | Old owner, new owner |

Email: development uses a test inbox (no real sending). Production will use a real sending domain later.

---

## 5. Matching & AI parsing
- **AI resume parsing:** Claude API (`claude-haiku-5-5` for low cost) extracts name, contacts, location, skills, experience years, visa (if stated), and a summary as structured JSON. The user reviews the result before saving. If the API key is missing or the call fails, the user fills the form manually.
- **Match score (0–100):** skills overlap (60%), visa accepted (15%), employment type (10%), location/mode fit (10%), experience (5%). Rule-based, so there's no per-match AI cost.

---

## 6. Data model (PostgreSQL / Supabase)

- `profiles` — id (auth user), role, full_name, email, phone, status (active/blocked), vendor_company_id?
- `vendor_companies` — id, name, website, status
- `candidates` — id, user_id?, owner_id?, names, email, phone, linkedin, location, relocate, visa, work_types[], experience_years, primary_skill, skills[], expected_rate, available_from, summary, resume_path, parsed_json, source (self/recruiter), normalized email/phone/linkedin (unique indexes)
- `ownership_history` — candidate_id, from_owner, to_owner, changed_by, reason, at
- `jobs` — id, vendor_company_id, posted_by, title, description, end_client, skills[], experience_min, location, work_mode, employment_types[], visa_allowed[], duration, positions, max_bill_rate, candidate_pay_rate?, contact_email, status, timestamps
- `applications` — id, candidate_id, job_id, status (applied/reviewed/converted/declined), at
- `submissions` — id, candidate_id, job_id, recruiter_id, application_id?, pay_rate, bill_rate, margin, status, rtr_status, rtr_at, rtr_ip, rtr_file_path, dup_override_reason?, submitted_at, timestamps
- `interviews` — id, submission_id, round, scheduled_at, mode, interviewer, feedback, result
- `placements` — id, submission_id, start_date, end_date, pay_rate, bill_rate, margin
- `notes` — id, entity_type, entity_id, author_id, body, remind_at?, done
- `notifications` — id, user_id, type, title, link, read_at
- `activity_log` — id, actor_id, action, entity_type, entity_id, details (json), at
- `settings` — key/value

Storage: private `resumes` and `rtr` buckets. Files are served only through short-lived signed URLs to allowed roles.

---

## 7. Tech stack
- **Next.js (App Router, TypeScript)** + **Tailwind CSS**
- **Supabase:** Postgres, Auth (email/password + verification), Storage, Row Level Security
- **Claude API** for resume parsing
- Email: test inbox in development, a real provider later
- Hosting later: Vercel + Supabase

---

## 8. Build phases
1. Project setup, database schema, auth, role-based routing, admin seed
2. Vendor: sign-up, company, job CRUD, vendor dashboard
3. Candidate: sign-up, profile, resume upload + AI parsing, masked job board, apply
4. Recruiter: unclaimed queue, claim, ownership, duplicate detection, my bench, applications inbox
5. Submissions: duplicate rules, RTR, Gmail draft send, pipeline, interviews, placements, job auto-fill
6. Notifications (in-app + email), notes & reminders
7. Admin: dashboard, users, reassignment, activity log, exports, settings
8. Extras: matching, hotlist generator, recruiter stats
