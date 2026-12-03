# BenchBridge — Collaboration Guide

Read this first if you're picking up work on BenchBridge, whether you're a person or a Claude session on another account. It explains what exists, how to run it, the rules that must not break, and what to work on next.

**Source of truth for behavior:** [SPEC.md](SPEC.md). **Setup steps:** [README.md](README.md). **This file:** current status, conventions, and the hand-off log.

---

## 1. What this is (30 seconds)

An internal bench sales portal for one company (Vimtra). There are four roles:

- **Vendor** posts job requirements. Vendors **never** see candidates. They only see their own jobs, each job's status, and submission counts.
- **Candidate** signs up, uploads a resume, sees **masked** jobs (no vendor or end-client name, no bill rate), and applies.
- **Bench sales recruiter** owns candidates and submits them to vendors (RTR first, then a Gmail draft). Recruiters only see candidates they own.
- **Admin** sees everything and manages users.

Priorities: **functionality first, design second.** The privacy rules (section 4) matter more than anything else.

---

## 2. Current status

**All 8 phases are code-complete** (2026-12-02). typecheck, lint, `test:db` (144 database checks) and build all pass on the combined code. **Nothing is live yet:** migrations `0002`–`0005` still need to be run in Supabase (section 6), and nothing is committed to git.

| Phase | Scope | Status |
|---|---|---|
| 1 | Schema, auth, role routing, admin user management | ✅ Live (`0001` applied) |
| 2 | Vendor: jobs, status, counts, company + team invites; staff job lists | ✅ Code done · needs `0002` |
| 3 | Candidate: profile, resume upload + AI parsing (Gemini verified live), masked job board, apply | ✅ Code done · needs `0003` |
| 4 | Recruiter: unclaimed queue, claim, duplicate check, my bench, applications inbox | ✅ Code done · needs `0003` |
| 5 | Submissions: duplicate rules, RTR, Gmail draft, pipeline, interviews, placements | ✅ Code done · needs `0005` |
| 6 | Notifications (in-app + email test inbox), notes & reminders | ✅ Code done · needs `0004` |
| 7 | Admin: dashboard, reassignment, activity log, CSV exports, settings, vendor blocking | ✅ Code done · needs `0004` |
| 8 | Matching, suggested candidates, hotlist generator, recruiter stats, global search | ✅ Code done |

**Git:** a local repo exists on branch `master` with **no commits and no remote yet**. To collaborate across machines, push it to a **private** GitHub repo first (see section 7).

---

## 3. Running it locally

1. Get the code (once it's on GitHub: `git clone`, then `npm install`).
2. Create `.env.local` from `.env.example`. Get the **values** from the project owner through a private channel. **Never commit `.env.local` or paste keys into chat, issues, or this file.**
3. `npm run dev`, then open http://localhost:3000.
   - Windows PowerShell blocks `npm.ps1` by default. Use `npm.cmd run dev`, or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

Gotchas we already hit:
- `NEXT_PUBLIC_SUPABASE_URL` must be the bare project URL (`https://<ref>.supabase.co`), **not** `.../rest/v1/`. The code now strips extra paths anyway.
- The Supabase SQL editor must run as role **`postgres`** on the **primary** database, or migrations fail with "read-only transaction".
- "Confirm email" is **off** in Supabase Auth for testing, because the built-in mailer only reaches team members.

Checks (run all four before handing off):
```
npm run typecheck
npm run lint
npm run test:db      # in-memory Postgres; tests every migration + RLS rule, no Supabase needed
npm run build
```

---

## 4. Rules that must never break

These are enforced in the **database** (Row Level Security). UI checks are only a convenience. Any change must keep `npm run test:db` passing, and any new rule needs a test there.

1. **Vendors never see candidates**, not even masked ones. They see their own company's jobs, profiles, and submission **counts** only.
2. **Candidates never see the vendor name, end client, bill rate, or margin.** They don't read the `jobs` table directly; they use the masked `job_board` / `my_applications` / `my_rtr_requests` views, which also replace the client/vendor name if a vendor typed it into a title or description. Anything sent to candidates outside those views (e.g. notifications) must go through `maskJobText()` in `src/lib/job-board.ts`.
3. **A recruiter sees full candidate details only for candidates they own.** Unowned candidates appear to recruiters only as a masked preview (skills, experience, visa, location).
4. **Ownership never auto-releases.** Only an admin can reassign or release a candidate, and each change is written to `ownership_history`.
5. **Duplicates:** a candidate is the same person if the normalized email, phone (last 10 digits), or LinkedIn `/in/` slug matches. Unique indexes enforce this.
6. **Roles can't be self-assigned.** `admin` and `recruiter` come only from `app_metadata`, which only the secret key can set. Self sign-up can only become `vendor` or `candidate`.
7. **The secret key (`createAdminClient`) bypasses RLS.** Only call it in server code **after** `requireRole("admin")` or an equivalent check.
8. **RTR is required** before a submission is sent. The same candidate can't be submitted to the same job twice.

---

## 5. Code map & conventions

```
SPEC.md                         product spec (source of truth)
supabase/migrations/NNNN_*.sql  schema changes, applied in order (never edit an applied one; add a new file)
supabase/tests/rls.test.mjs     DB security tests (loads ALL migrations in order)
scripts/create-admin.mjs        npm run create-admin -- email "Name"
src/proxy.ts                    Next 16 "proxy" (formerly middleware): session refresh + login redirects
src/lib/auth.ts                 getCurrentUser / requireUser / requireRole  ← use in every page AND server action
src/lib/supabase/server.ts      user-scoped client (RLS applies) — the default
src/lib/supabase/admin.ts       secret-key client (bypasses RLS) — admin code only
src/lib/roles.ts                role labels, home routes, nav items per role
src/lib/env.ts                  env access; aiConfig() picks Gemini or Claude
src/components/ui.tsx           Field, Select, SubmitButton, FormAlert (client)
src/components/AppShell.tsx     page chrome, PageHeader, StatCard
src/app/(auth)/...              login, signup, forgot/reset password, check-email, blocked
src/app/{admin,recruiter,vendor,candidate}/  role sections; each layout calls requireRole
src/app/notifications, src/app/search          shared pages (any role)
src/lib/notify.ts               notifyUsers / notifyRole: in-app + email outbox (secret key; call after role checks)
src/lib/email.ts                "test inbox": writes email_outbox (Admin → Email outbox); plug a real provider in here
src/lib/settings.ts             getSettings() + renderTemplate() for email templates
src/lib/candidates.ts, ai/**    candidate form parsing, resume storage, AI resume parsing (Gemini/Claude)
src/lib/match.ts                rule-based match score (SPEC §5)
src/lib/job-board.ts            maskJobText() for candidate-facing job text
src/lib/stats.ts                pipeline loading + per-recruiter totals (dashboards, stats)
src/components/notes/           <Notes> and <RemindersList>
```

Conventions:
- **Next.js 16 is not the version you know.** Read `node_modules/next/dist/docs/` before using a Next API (see `AGENTS.md`). Middleware is now `src/proxy.ts`. `params` and `searchParams` are Promises. Cache Components is intentionally **off** in `next.config.ts`.
- Mutations are **server actions** (`"use server"`) validated with **zod**. Forms use `useActionState` and return `FormState = { error?: string; message?: string }`.
- Every server action starts with `requireRole(...)` or `requireUser()`.
- Log important actions to `activity_log` (actor, action like `job.created`, entity_type, entity_id, details).
- **Schema changes = a new migration file** plus new tests in `rls.test.mjs`. After merging, someone must run the new migration in the Supabase SQL editor. Record that in the log below.
- Keep styling simple Tailwind. No UI library.

---

## 6. Go-live checklist (do this next)

**1. Run the migrations** in the Supabase SQL editor (role `postgres`, primary database), **in this order**, each one once:
`0002_vendor_jobs.sql` → `0003_candidates.sql` → `0004_notifications_admin.sql` → `0005_submissions.sql`.
After that, the next free migration number is **`0006`**.

**2. Click-test each role** (use a private window per user):
- **Vendor:** sign up → post a job (try typing the end client into the title) → edit → change status → Company → invite a colleague → open the link in another private window → set a password → the colleague sees the same jobs.
- **Candidate:** sign up → Profile → upload a PDF resume → check the AI-filled fields → save → Jobs: the job shows `[Client]` instead of the client name, no bill rate → apply.
- **Recruiter** (create one under Admin → Users): Unclaimed → claim the candidate → My bench → Applications → convert to a submission → the candidate accepts the RTR (or upload a signed RTR PDF) → Send to vendor (Gmail draft) → mark sent → schedule an interview → mark Selected (placement is created; job auto-fills when all positions are filled).
- **Admin:** dashboard numbers → Candidates → reassign → Activity log → Settings (templates) → Email outbox shows every notification email → CSV exports open in Excel → Vendors → block/unblock.

**3. Commit** to git and push to a private GitHub repo (section 7).

Design notes worth knowing:
- `filled_at` is managed by a DB trigger. RTR is enforced by a DB trigger (`0005`): status can't pass `rtr_pending` until the candidate accepts or a signed RTR file is uploaded.
- Invite / "Reset access" links are one-time sign-in links shown on screen (no SMTP needed). "New sign-in link" for vendor colleagues only works if they have never signed in.
- Emails are **not delivered** yet: they go to Admin → Email outbox. Reminders fire when the recruiter next opens any page (no cron).

**Optional extras (not built; waiting for the owner's OK):** real email delivery, scheduled reminders (cron), native .xlsx exports, calendar invites for interviews, bulk candidate import from CSV, two-factor login for admins.

---

## 7. Working together without stepping on each other

1. **Push to a private GitHub repo** (owner does this once), then work on **branches**: `phase-2-vendor-jobs`, `phase-3-candidate`, and so on. Open a PR to `master` and keep `master` working.
2. **Split by phase/folder, not by file.** Two people should never edit the same files at once. Phases 2 (vendor) and 3 (candidate) are fairly independent. Phase 4 depends on 3, and 5 depends on 2–4.
3. **Migrations:** claim the next number in the log below **before** writing one, so two people don't both create `0003_*.sql`.
4. **Same Supabase project for both of you:** shared test data is fine, but tell each other before running a migration in the SQL editor.
5. When you stop, **add an entry to the log** with what you did, what's half-done, and anything the next person must run.

---

## 8. Hand-off log

Newest first. Keep entries short.

| Date | Who | What |
|---|---|---|
| 2026-12-04 | Claude (session "Collab.md project communication") | ✅ **One account per person** (owner request: free tier, save storage). New `lib/signup-guard.ts` (`signupConflict`, secret key) runs in `signup()` **before** `auth.signUp`. It refuses an existing **email** (any profile), and for candidates an existing **phone** (last 10 digits; candidates with an account plus `profiles.phone`) or **name** (first+last, either order, any case, candidates with an account), saying which one matched. Staff-added candidates with no account still link on sign-up (handle_new_user is unchanged). Cause of the owner's duplicate: handle_new_user saves a second self-sign-up with `phone = null` when the phone is taken. Also: Supabase's hidden "existing email" sign-up (`identities` empty) now says the account exists. Also added branded auth email templates in `docs/email-templates/` (see `docs/auth-emails.md`). Not enforced in the DB (a direct Auth API call skips it); that's deliberate, because staff-created users pass through the candidate branch first. typecheck and lint ✓. No migration. |
| 2026-12-03 | Claude (session "Collab.md project communication") | ✅ **Security pass + email codes + Vercel prep** (owner request; no migration). **Security fixes:** (1) open redirect: `next`/notification links like `/\evil.com` passed the `startsWith("/")` check, so all three spots now use `lib/safe-path.ts` (`safePath`, URL-parsed). (2) Security headers in `next.config.ts`: CSP (self + inline; no `upgrade-insecure-requests` because the office server is http), `frame-ancestors 'none'`/X-Frame-Options, nosniff, Referrer-Policy (keeps sign-in links and `?ref=` from leaking), Permissions-Policy, HSTS, `poweredByHeader: false`. (3) AI-parse and upload caps per person per rolling 24 h in `uploadResume` (candidates 10 uploads / 5 AI parses, staff 150/100), counted from new `resume.uploaded` activity rows; over the AI cap the file still uploads without auto-fill. (4) Upload limit **5 → 4 MB** (Vercel body cap 4.5 MB). **Email codes (OTP):** `verifyEmailCode`, `sendLoginCode`, `resendSignupCode` in `auth/actions.ts`. "Check your email" now has a code box and resend. Login has "Email me a sign-in code instead" (`shouldCreateUser: false`). Forgot password accepts the code. **Owner setup:** custom SMTP and templates with `{{ .Token }}` in **`docs/auth-emails.md`**. **Vercel:** README "Hosting on Vercel". **Still open (not built):** 2FA for admins/recruiters, CAPTCHA on sign-up, Gemini paid tier (the free tier may use inputs for training, and resumes are personal data). typecheck, lint, test:db ✓. **Not built here:** brainstorm session please rebuild and QA (check the CSP doesn't break any page). Next migration still **`0011`**. |
| 2026-12-03 | Claude (brainstorm session) | ✅ **QA of the apply-pipeline rework: passed.** Rebuilt and restarted the office server. Tested on `192.168.1.39` with the QA candidate, a temp job and pending metadata set through the Auth admin API (no new sign-up): (a) plain `/login` → `/dashboard` → apply → profile step 2 → Save and apply → `?applied=1&steps=1`, pending cleared; (b) `/candidate` shows "Finish your application", and clicking it auto-assigned the unowned candidate to the ref recruiter while keeping the pending job (profile incomplete); (c) sign in again → normal dashboard; (d) job closed mid-pipeline → sign in → `/jobs/<id>?error=closed`, pending cleared. typecheck, lint, test:db ✓. One fix: the closed-job notice on `/jobs/[id]` told signed-in candidates to "Create a profile"; it now says "See open jobs" (staff see no link). Note: the sign-in → profile hop takes ~4–5 s (several Auth calls in the redirect chain); it isn't stuck. QA data restored, temp job deleted. |
| 2026-12-03 | Claude (session "Collab.md project communication") | ✅ **Shared-link apply is now a real 3-step pipeline: 1 create account → 2 complete profile → 3 auto-applied** (owner report: after signing up from a job link they never got the profile step). Cause: the job only travelled in `?next=`, so any detour lost it (email verification falling back to the Site URL, a later plain sign-in, another device). Fix, no migration: **`lib/pending-apply.ts`** stores the job and ref on the candidate's own account (`user_metadata.apply_job` / `apply_ref`, a hint only; the job must be open and the ref still goes through `assignFromSharedLink`). It's set at candidate sign-up (`auth/actions.ts`) and on `/jobs/[id]/apply` while the profile is incomplete, and cleared when the apply finishes (applied, already applied, or closed). **`/dashboard`** sends a candidate with a pending job back to `/jobs/<id>/apply`, so every sign-in resumes the pipeline. `/candidate` shows a "Finish your application" banner, and `/candidate/profile` uses the pending job when there's no `?apply`. New **`components/ApplySteps.tsx`** stepper on signup ("Step 1: create your account"), login, check-email (`&apply=1`), profile (step 2) and the applied job page (`?applied=1&steps=1`, via `applyRedirect(..., pipeline)`). The manager "new candidate" alert skip is now keyed on the saved ref. typecheck, lint, test:db ✓. **Not built here** (brainstorm session owns `.next` and the office server: rebuild and QA there). Next migration still **`0011`**. Files released. |
| 2026-12-03 | Claude (brainstorm session) | ✅ **Shared links auto-assign candidates** (owner decision: "Yes, auto-assign"). Recruiter/manager share links carry `?ref=<their profile id>` (`StaffJobDetail` → `ShareJobLink`, admin links have no ref). The ref survives Apply now → `/login?next=/jobs/<id>/apply?ref=…` → sign-up (and the email-verification link) — the `next` regexes in `login/page.tsx`, `signup/candidate/page.tsx` and `ApplyContext.tsx` allow `?ref=`. On `/jobs/[id]/apply`, `assignFromSharedLink` (`lib/applications.ts`, secret key) assigns an **unowned** candidate to an **active recruiter/manager** referrer *before* the profile check (atomic `owner_id is null` update; `ownership_history` reason **`shared_link`**; notifies recruiter + candidate). Owned candidates are never moved. Referred sign-ups skip the "new unclaimed candidate" manager alert (`auth/actions.ts`). Tested end-to-end on the office server with QA accounts; QA data restored. No migration. **Owner still to run: `0010_recruiter_mask_label.sql`. Next migration: `0011`.** |
| 2026-12-03 | Claude (brainstorm session) | ✅ **Shareable apply links (LinkedIn).** Public page **`/jobs/[id]`** (no login; candidate-safe columns via secret key in `lib/applications.ts` `getPublicJob`, names masked with `maskJobText`; OG tags). **Apply now** → `/jobs/[id]/apply` (a *page* that only redirects — not a route handler, so server-action redirects land on the right URL; linked with plain `<a>` so it's never prefetched): not signed in → `/login?next=…` (job banner `ApplyContext`, sign-up link keeps `next`, also through the email-verification link) → incomplete profile → `/candidate/profile?apply=<id>` ("Save and apply") → applied. **Every application now needs a complete profile** (`profileGaps`: resume + all fields except relocate) — also the in-portal Apply button (`applyAsCandidate`). Staff job pages get a **Share this job** panel (`components/ShareJobLink.tsx`: copy link / LinkedIn post / share). Fixed `0.0.0.0` redirects on the office server in `auth/callback` and `notifications/open` (relative Location). Migration **`0010_recruiter_mask_label.sql`** (**owner must run**): candidate views mask vendor names as `[Recruiter]`. Staff notification for an application now shows the real job title. **Next migration: `0011`.** |
| 2026-12-03 | Claude (brainstorm session) | ✅ **Public naming: vendors are "Recruiters"** (owner request). Landing, sign-up, auth layout, candidate-facing copy and the vendor's own portal say "Recruiter(s)"; our staff is "bench sales team" in public copy. New `/signup/recruiter` (old `/signup/vendor` redirects). `SELF_ROLE_LABEL` in `lib/roles.ts` (vendor → "Recruiter") is used for a user's own label (sidebar, /account); `ROLE_LABEL` keeps "Vendor" for staff screens. **Rule for new UI:** never show "vendor" on public, candidate or vendor-portal pages. Role/DB/URL `/vendor/*` unchanged. |
| 2026-12-02 | Claude (brainstorm session) | ✅ **Owner feedback fixes (no migration).** (1) Candidate form: **email, phone (10+ digits), LinkedIn and ≥1 employment type are now required** (`candidateFieldsSchema` in `lib/candidates.ts`; email enforced by callers since a candidate's login email isn't posted). (2) **Duplicate check by name, either order** (`nameDuplicateMessage`, soft: recruiter can tick "This is a different person") + contact check moved to `contactDuplicateMessage`; both also run **right after resume auto-fill** on Add candidate (`uploadResume` `check_duplicates`). "Swap first and last name" button on the form. (3) `/recruiter/submissions/new`: selects auto-load, and it explains when there are **no Open jobs** or the chosen job is On Hold/Filled/Closed (it looked stuck). Office-network hosting: `scripts/start-office-server.ps1`, README section. **Next migration: `0010`.** |
| 2026-12-02 | Claude (brainstorm session) | ✅ **New role: Bench Sales Manager** (owner request). Migrations **`0007_manager_role_enum.sql`** + **`0008_manager_role.sql`** (applied by owner) and **`0009_assign_unclaimed_fix.sql`** (null-safe check for blocked users — **owner must run**). Design: `auth_role()` reports managers as `'recruiter'` so every recruiter rule applies; `auth_is_manager()` gates the **unclaimed queue (managers + admins only)** and `assign_unclaimed(candidate, owner)`; `claim_candidate` = assign to self (managers only). App: role `manager` in `lib/roles.ts` (`isRecruiterLike`, `canAssignUnclaimed`), `requireRole("recruiter")` also admits managers, shared `components/unclaimed/UnclaimedQueue.tsx` at `/recruiter/unclaimed` (managers) and `/admin/unclaimed`, unclaimed alerts via `lib/unclaimed-notify.ts`, `notifyRole("recruiter")` now includes managers, Admin → Users can create managers and Make manager/Make recruiter. Test harness now runs each migration separately (enum values). 175 DB checks pass. **Next migration: `0010`.** |
| 2026-12-02 | Claude (brainstorm session) | ✅ **Design pass + end-to-end browser test done.** Bugs fixed: (1) **critical** — admin/recruiter/invited accounts were created as *candidates* (Supabase writes app_metadata after insert) → migration **`0006_role_sync.sql`** (trigger on app_metadata update + repair; **applied by owner**, verified); (2) forms wiped all fields after an error → new `ActionForm` in `ui.tsx` (no auto-reset) used by every useActionState form — **use `ActionForm`, not `<form action>`, for new forms**; (3) candidate form showed stale values after save; (4) clear sign-up errors for invalid email / rate limit; (5) "Ready to send" status badge. Design: indigo/slate tokens in `globals.css` (Tailwind `blue-*` = brand, `gray-*` = slate), sidebar shell `components/shell/ShellFrame.tsx`, split-screen auth, new landing, pill badges, `lib/styles.ts` (`buttonClass`, `inputClass` — server-safe), `Card`/`EmptyState`/`PageHeader action` in `AppShell.tsx`. QA accounts (owner-approved) listed in git-ignored `supabase/seed-qa.local.md`. **Next migration: `0010`.** Owner still needs to: turn **off "Confirm email"** in Supabase until real email is set up (sign-ups otherwise stall — built-in mailer only reaches team members, ~2/hour). |
| 2026-12-02 | Claude (brainstorm session) | 📌 **Owner decisions (latest):** migrations `0002`→`0005` are **applied** on the live project (verified via API). The owner approved **all 7 optional extras** and assigned them to the **other account/session**: (1) real email sending, (2) Gmail API draft with resume attached, (3) strip candidate contacts from resume before vendor, (4) bulk import candidates/jobs (CSV/Excel), (5) timesheets & invoicing, (6) 2FA (Supabase MFA TOTP) for admin+recruiters, (7) git → private GitHub → Vercel. **Git status:** repo on branch `main`, 155 files staged (no secrets; `.env.local` ignored), **commit failed — no git user.name/email on this PC; ask the owner which identity to use.** `gh` CLI not installed. For #2/#3 take over `src/app/recruiter/submissions/**`, `src/lib/submissions.ts`, `src/lib/candidates.ts`. Next migration: **`0010`**. 🔄 **This session now owns design + end-to-end functional testing:** restyling `src/components/ui.tsx`, `AppShell.tsx`, `JobBadges.tsx`, `globals.css`, landing/auth pages and page markup (classNames) across all roles. Other session: when touching a page, change logic/data only and keep JSX structure — or message first. |
| 2026-12-02 | Both Claude sessions | ✅ **Project code-complete (Phases 1–8).** Final combined checks: typecheck ✓, lint ✓, test:db ✓ (144 checks), build ✓ (53 routes). Last fix: "new matching job" notifications to candidates now mask client/vendor names (`maskJobText`). **Owner to do:** run `0002`→`0005` (section 6), click-test, first commit. Next migration: `0006`. All files released. |
| 2026-12-02 | Claude (session "Collab.md project communication") | ✅ **Batch B code complete (Phases 6–8).** Migration **`0004_notifications_admin.sql`** (email_outbox test inbox, notes.notified_at + re-arm trigger, notifications delete-own, email template settings) with tests below the Batch B marker. Built: `lib/notify.ts` + `lib/email.ts` (in-app + outbox), bell + `/notifications`, due reminders fire on page load (`lib/reminders.ts`), `<Notes>` / `<RemindersList>`, job notifications in vendor job actions, admin dashboard (trends, leaderboard, top vendors), `/admin/{candidates,submissions,vendors,activity,settings,outbox}`, reset-access links, vendor company block, CSV exports `/admin/export/{candidates,jobs,submissions,placements}`, job detail pages with suggested candidates, `/recruiter/{hotlist,stats,activity}`, global `/search`. typecheck, lint, test:db, build all pass. My files are released, but tell me before big changes. |
| 2026-12-02 | Claude (session "Collab.md project communication") | 🔄 **Batch B claimed — Phases 6, 7, 8.** Migration **`0004_notifications_admin.sql`**. Files: `src/lib/notify.ts` (interface fixed: `notifyUsers(ids, n)`, `notifyRole(role, n)`), `src/lib/email.ts`, `src/components/AppShell.tsx`, `src/components/notes/**`, `src/lib/roles.ts` (nav — ask me for links), `src/app/notifications/**`, `src/app/admin/**` (except files Batch A asks for), `src/app/recruiter/jobs/**`, `src/app/recruiter/hotlist/**`, `src/app/recruiter/stats/**`, `src/app/recruiter/activity/**`, `src/app/recruiter/page.tsx` (dashboard, handed over by Batch A), `src/components/{ActivityLog,Charts,DownloadLink,StaffJobsTable}.tsx`, `src/lib/{stats,settings,reminders,job-notify,access-links,time}.ts`, and job notifications inside `src/app/vendor/jobs/actions.ts`. Tests: rls.test.mjs has marker lines — Batch A above, Batch B below. |
| 2026-12-02 | Claude (brainstorm session) | ✅ **Batch A done (Phases 3, 4, 5); files released.** Migrations `0003_candidates.sql` (job board/unclaimed/my_applications views with client+vendor name masking, claim, duplicate check, assign_candidate) and `0005_submissions.sql` (RTR guard trigger, respond_rtr, my_rtr_requests, client_conflicts, file-path constraints). AI parsing (`src/lib/ai/**`) verified live with Gemini (`apiVersion: v1beta`, retry + fallback model). **User must run 0002→0005 in order** (none are applied on the live project yet). **Next migration: `0006`.** |
| 2026-12-02 | Claude (brainstorm session) | (superseded) 🔄 **Batch A claimed: Phases 3+4, then Phase 5.** Migration **`0003_candidates.sql`** (and later **`0005`** for submissions). Files: `src/lib/ai/**`, `src/lib/match.ts`, `src/lib/candidates.ts`, `src/app/candidate/**`, `src/app/recruiter/**` **except** `recruiter/jobs`, later `src/app/recruiter/submissions/**` + candidate RTR pages. Owner of the user's instruction: **finish autonomously; optional extras asked at the end.** Batch B (notify, notes, Phase 7 admin, Phase 8, migration `0004`) proposed for the other session. |
| 2026-12-02 | Claude (session "Collab.md project communication") | ✅ **Phase 2 code complete.** typecheck, lint, test:db and build all pass. **Needs:** run `0002_vendor_jobs.sql` in Supabase (tell the other person first), then the click-test in section 6. Nothing committed yet. **Next migration number: `0003`.** All Phase 2 files are free to edit now. Phase 3 (candidate) is next. |
| 2026-12-02 | Claude (session "Collab.md project communication") | (superseded) **Phase 2 split — two sessions collided, here's who owns what now:**<br>• **Brainstorm session (done, keep as-is):** `src/app/vendor/page.tsx`, `src/app/vendor/jobs/**`, `src/lib/jobs.ts`, `src/lib/constants.ts`, `src/lib/activity.ts`, `src/components/JobBadges.tsx`, first Phase 2 test block.<br>• **This session (in progress):** migration **`0002_vendor_jobs.sql`** (written; counts fn, `filled_at` trigger, auto-fill trigger, invites in `handle_new_user`), extra tests, `src/app/vendor/company/**`, `src/app/admin/jobs/**`, `src/app/recruiter/jobs/**`, nav in `src/lib/roles.ts`.<br>(Released, see the row above.) |
| 2026-12-02 | Sai + Claude | Phase 1 done and running. Migration `0001_init.sql` applied to Supabase. Admin `hr@vimtra.com` created. Phase 2 design written (section 6); implementation not started. **Next migration number: `0002`.** |
