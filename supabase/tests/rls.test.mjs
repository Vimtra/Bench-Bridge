// Database security tests: applies every migration to an in-memory Postgres (PGlite)
// with minimal Supabase stand-ins (auth.users, auth.uid(), roles), then checks the
// role and privacy rules from SPEC.md. Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "migrations");
// Each file runs separately (like pasting them one at a time in the SQL editor):
// a new enum value can only be used after the migration that adds it has committed.
const migrations = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(dir, f), "utf8"));
const db = new PGlite();

// --- minimal Supabase stand-ins ---
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique,
    raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
`);

for (const m of migrations) await db.exec(m);
console.log(`✓ ${migrations.length} migrations applied`);

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✓" : "✗"} ${msg}`); if (!cond) failures++; };

async function newUser(email, app = {}, meta = {}) {
  const r = await db.query(
    `insert into auth.users (email, raw_app_meta_data, raw_user_meta_data) values ($1,$2,$3) returning id`,
    [email, app, meta]);
  return r.rows[0].id;
}
async function as(uid, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
async function tryQ(sql, params) {
  try { return { rows: (await db.query(sql, params)).rows }; } catch (e) { return { error: e.message }; }
}

const admin = await newUser("admin@co.com", { role: "admin" }, { full_name: "Ada Admin" });
const r1 = await newUser("r1@co.com", { role: "recruiter" }, { full_name: "Rita One" });
const r2 = await newUser("r2@co.com", { role: "recruiter" }, { full_name: "Raj Two" });
const v1 = await newUser("v1@vendor.com", {}, { role: "vendor", full_name: "Val", company_name: "Acme Staffing" });
const v2 = await newUser("v2@other.com", {}, { role: "vendor", full_name: "Vic", company_name: "Other Inc" });
await newUser("hacker@x.com", {}, { role: "admin", first_name: "H", last_name: "X" });
const c1 = await newUser("cand1@mail.com", {}, { role: "candidate", first_name: "Cara", last_name: "Lee", phone: "+1 (555) 111-2222" });

const roles = (await db.query(`select email, role from public.profiles order by email`)).rows;
const roleOf = (e) => roles.find((r) => r.email === e)?.role;
ok(roleOf("admin@co.com") === "admin", "admin role from app_metadata");
ok(roleOf("r1@co.com") === "recruiter", "recruiter role from app_metadata");
ok(roleOf("v1@vendor.com") === "vendor", "vendor self sign-up");
ok(roleOf("hacker@x.com") === "candidate", "user_metadata role=admin is NOT honored (becomes candidate)");
const cc = (await db.query(`select phone_norm, email_norm, source from public.candidates where user_id=$1`, [c1])).rows[0];
ok(cc?.phone_norm === "5551112222" && cc?.source === "self", "candidate row created with normalized phone");

// recruiter adds a candidate they own
const add = await as(r1, () => tryQ(
  `insert into public.candidates (owner_id, first_name, last_name, email, phone, linkedin_url, source)
   values ($1,'Bob','Ray','Bob@Mail.com','555-999-0000','https://www.linkedin.com/in/bobray/','recruiter') returning id, linkedin_norm`, [r1]));
ok(!add.error, "recruiter can add own candidate " + (add.error ?? ""));
ok(add.rows?.[0]?.linkedin_norm === "bobray", "linkedin normalized");
const bobId = add.rows?.[0]?.id;

ok((await as(r2, () => tryQ(`select * from public.candidates where id=$1`, [bobId]))).rows.length === 0, "other recruiter cannot see owned candidate");
ok((await as(r1, () => tryQ(`select * from public.candidates where id=$1`, [bobId]))).rows.length === 1, "owner sees own candidate");
ok((await as(admin, () => tryQ(`select count(*)::int n from public.candidates`))).rows[0].n === 3, "admin sees all candidates");
ok((await as(r1, () => tryQ(`select * from public.candidates where user_id=$1`, [c1]))).rows.length === 0, "recruiter cannot see unclaimed candidate full record");

const steal = await as(r2, () => tryQ(`insert into public.candidates (owner_id, email, source) values ($1,'bob@mail.com','recruiter')`, [r2]));
ok(Boolean(steal.error), "duplicate email blocked by unique index");

const chown = await as(r1, () => tryQ(`update public.candidates set owner_id=$1 where id=$2`, [r2, bobId]));
ok(Boolean(chown.error) && /permission denied/.test(chown.error), "recruiter cannot change owner_id");
const edit = await as(r1, () => tryQ(`update public.candidates set skills='{java,spring}' where id=$1 returning skills`, [bobId]));
ok(edit.rows?.length === 1, "owner can edit allowed columns");

// candidate sign-up links to recruiter-added record by email
const bobUser = await newUser("bob@mail.com", {}, { role: "candidate", first_name: "Bob", last_name: "Ray" });
const linked = (await db.query(`select id, owner_id from public.candidates where user_id=$1`, [bobUser])).rows[0];
ok(linked?.id === bobId && linked?.owner_id === r1, "candidate sign-up linked to existing owned record");

// sign-up with a phone already used by someone else should not fail
const dupPhone = await newUser("other@mail.com", {}, { role: "candidate", first_name: "O", last_name: "P", phone: "5551112222" }).catch((e) => e);
ok(typeof dupPhone === "string", "sign-up with existing phone links/creates without error");

// candidate self-update cannot touch owner_id
const candChown = await as(c1, () => tryQ(`update public.candidates set owner_id=$1 where user_id=$2`, [r1, c1]));
ok(Boolean(candChown.error), "candidate cannot set owner_id");

// jobs
const v1co = (await db.query(`select vendor_company_id from public.profiles where id=$1`, [v1])).rows[0].vendor_company_id;
const v2co = (await db.query(`select vendor_company_id from public.profiles where id=$1`, [v2])).rows[0].vendor_company_id;
const job = await as(v1, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, end_client, max_bill_rate)
  values ($1,$2,'Java Dev','Big Bank',80) returning id`, [v1co, v1]));
ok(!job.error, "vendor can post job for own company " + (job.error ?? ""));
const jobId = job.rows?.[0]?.id;
const badJob = await as(v1, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title) values ($1,$2,'x')`, [v2co, v1]));
ok(Boolean(badJob.error), "vendor cannot post for another company");
ok((await as(v2, () => tryQ(`select * from public.jobs`))).rows.length === 0, "vendor cannot see other vendor's jobs");
ok((await as(c1, () => tryQ(`select * from public.jobs`))).rows.length === 0, "candidate cannot read jobs table directly (vendor/end client hidden)");
ok((await as(r2, () => tryQ(`select * from public.jobs`))).rows.length === 1, "recruiter sees all jobs");
ok((await as(v1, () => tryQ(`select * from public.candidates`))).rows.length === 0, "vendor sees no candidates");
ok((await as(v1, () => tryQ(`select * from public.profiles`))).rows.every((p) => p.vendor_company_id === v1co), "vendor sees only own company profiles");

// applications & submissions
const c1cand = (await db.query(`select id from public.candidates where user_id=$1`, [c1])).rows[0].id;
const app = await as(c1, () => tryQ(`insert into public.applications (candidate_id, job_id) values ($1,$2) returning id`, [c1cand, jobId]));
ok(!app.error, "candidate can apply " + (app.error ?? ""));
const appOther = await as(c1, () => tryQ(`insert into public.applications (candidate_id, job_id) values ($1,$2)`, [bobId, jobId]));
ok(Boolean(appOther.error), "candidate cannot apply on behalf of someone else");

const sub = await as(r1, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id, pay_rate, bill_rate) values ($1,$2,$3,60,75) returning margin`, [bobId, jobId, r1]));
ok(sub.rows?.[0]?.margin == 15, "recruiter submits owned candidate, margin computed");
const sub2 = await as(r2, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id) values ($1,$2,$3)`, [bobId, jobId, r2]));
ok(Boolean(sub2.error), "recruiter cannot submit someone else's candidate");
const dupSub = await as(r1, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id) values ($1,$2,$3)`, [bobId, jobId, r1]));
ok(Boolean(dupSub.error), "duplicate submission same candidate+job blocked");
const subSwap = await as(r1, () => tryQ(`update public.submissions set candidate_id=$1`, [c1cand]));
ok(Boolean(subSwap.error), "submission candidate cannot be changed");
ok((await as(r2, () => tryQ(`select * from public.submissions`))).rows.length === 0, "other recruiter cannot see submissions");
ok((await as(c1, () => tryQ(`select * from public.submissions`))).rows.length === 0, "candidate cannot read submissions table (rates hidden)");

// ---------- Phase 2: counts, auto-fill, invites ----------
const countsFor = (uid) => as(uid, () => tryQ(`select * from public.job_submission_counts()`));
let v1Counts = await countsFor(v1);
ok(!v1Counts.error && v1Counts.rows.length === 1 && Number(v1Counts.rows[0].submitted) === 0,
  "vendor sees counts for own job; RTR-pending not counted " + (v1Counts.error ?? ""));
await db.query(`update public.submissions set rtr_status='accepted' where job_id=$1`, [jobId]); // RTR given (trusted path)
await as(r1, () => tryQ(`update public.submissions set status='submitted' where job_id=$1`, [jobId]));
v1Counts = await countsFor(v1);
ok(Number(v1Counts.rows[0].submitted) === 1, "submitted counted after send");
ok((await countsFor(v2)).rows.length === 0, "other vendor gets no counts for this job");
ok((await countsFor(c1)).rows.length === 0, "candidate gets no counts");
ok((await countsFor(r2)).rows.length === 1, "recruiter gets counts for all jobs");
ok(Object.keys(v1Counts.rows[0]).sort().join() === "interviewing,job_id,selected,submitted",
  "counts expose no candidate or rate data");

await as(r1, () => tryQ(`update public.submissions set status='selected' where job_id=$1`, [jobId]));
const filled = (await db.query(`select status, filled_at from public.jobs where id=$1`, [jobId])).rows[0];
ok(filled.status === "filled" && filled.filled_at, "job auto-filled when Selected reaches positions");

const job2 = (await db.query(`insert into public.jobs (vendor_company_id, title, positions) values ($1,'Two seats',2) returning id`, [v1co])).rows[0].id;
await db.query(`insert into public.submissions (candidate_id, job_id, recruiter_id, status) values ($1,$2,$3,'selected')`, [bobId, job2, r1]);
ok((await db.query(`select status from public.jobs where id=$1`, [job2])).rows[0].status === "open",
  "job with 2 positions stays open after 1 selection");

const invited = await newUser("teammate@vendor.com", { vendor_company_id: v1co }, { full_name: "Tia Teammate", role: "candidate" });
const invitedProfile = (await db.query(`select role, vendor_company_id from public.profiles where id=$1`, [invited])).rows[0];
ok(invitedProfile.role === "vendor" && invitedProfile.vendor_company_id === v1co, "invited user joins existing vendor company");
ok((await as(invited, () => tryQ(`select * from public.jobs`))).rows.length === 2, "invited teammate sees company jobs");
const companies = (await db.query(`select count(*)::int n from public.vendor_companies`)).rows[0].n;
ok(companies === 2, "invite did not create a new company");
const forgedCo = await newUser("sneaky@x.com", {}, { role: "vendor", vendor_company_id: v1co, company_name: "Sneaky" });
ok((await db.query(`select vendor_company_id from public.profiles where id=$1`, [forgedCo])).rows[0].vendor_company_id !== v1co,
  "vendor_company_id in user_metadata is ignored (no joining others' companies)");

await db.exec(`set role anon`);
const anonCounts = await tryQ(`select * from public.job_submission_counts()`);
await db.exec(`reset role`);
ok(Boolean(anonCounts.error), "anon cannot call counts function");

// ---------- Phase 2 (extra): filled_at, vendor edit limits, 2-seat auto-fill, closed jobs, bad invites ----------
const jobRow = async (id) => (await db.query(`select status, filled_at from public.jobs where id=$1`, [id])).rows[0];
const fakeFill = await as(v1, () => tryQ(`update public.jobs set status='filled', filled_at='2000-01-01' where id=$1 returning filled_at`, [job2]));
ok(fakeFill.rows?.length === 1 && new Date(fakeFill.rows[0].filled_at).getFullYear() > 2000,
  "vendor marks own job filled; filled_at is set by the DB, not the caller " + (fakeFill.error ?? ""));
const reopen = await as(v1, () => tryQ(`update public.jobs set status='open' where id=$1 returning filled_at`, [job2]));
ok(reopen.rows?.[0]?.filled_at === null, "reopening a job clears filled_at");
ok((await as(v2, () => tryQ(`update public.jobs set status='closed' where id=$1 returning id`, [jobId]))).rows?.length === 0,
  "other vendor cannot change this job");
const vendorPay = await as(v1, () => tryQ(`update public.jobs set candidate_pay_rate=50 where id=$1`, [jobId]));
ok(Boolean(vendorPay.error) && /permission denied/.test(vendorPay.error), "vendor cannot set candidate pay rate");

const carl = (await as(r1, () => tryQ(`insert into public.candidates (owner_id, first_name, email, source)
  values ($1,'Carl','carl@mail.com','recruiter') returning id`, [r1]))).rows[0].id;
const carlSub = (await as(r1, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id)
  values ($1,$2,$3) returning id`, [carl, job2, r1]))).rows[0].id;
await db.query(`update public.submissions set rtr_status='accepted' where id=$1`, [carlSub]); // candidate accepted RTR
await as(r1, () => tryQ(`update public.submissions set status='selected' where id=$1`, [carlSub]));
const job2Row = await jobRow(job2);
ok(job2Row.status === "filled" && job2Row.filled_at !== null, "2 of 2 selected (via recruiter update) → job auto-filled");
ok((await countsFor(v1)).rows.find((r) => r.job_id === job2)?.selected === 2, "vendor sees selected count");

const job3 = (await as(v1, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, status)
  values ($1,$2,'Closed one','closed') returning id`, [v1co, v1]))).rows[0].id;
await db.query(`insert into public.submissions (candidate_id, job_id, recruiter_id, status, rtr_status) values ($1,$2,$3,'selected','accepted')`, [carl, job3, r1]);
ok((await jobRow(job3)).status === "closed", "selecting on a closed job leaves it closed");

const badInvite = await newUser("ghost@x.com", { vendor_company_id: "00000000-0000-0000-0000-000000000000" }).catch((e) => e);
ok(badInvite instanceof Error, "invite to a non-existent company fails");

// ---------- Batch A / 0003: job board, unclaimed, claim, duplicates, applications ----------
{
  const admin3 = await newUser("a3-admin@co.com", { role: "admin" }, { full_name: "Admin Three" });
  const ra = await newUser("a3-ra@co.com", { role: "manager" }, { full_name: "Rec Alpha" }); // managers claim (0008)
  const rb = await newUser("a3-rb@co.com", { role: "manager" }, { full_name: "Rec Beta" });
  const ven = await newUser("a3-ven@v.com", {}, { role: "vendor", full_name: "Ven", company_name: "A3 Vendor Co" });
  const venCo = (await db.query(`select vendor_company_id from public.profiles where id=$1`, [ven])).rows[0].vendor_company_id;
  const cand = await newUser("a3-cand@mail.com", {}, { role: "candidate", first_name: "Cam", last_name: "Dee", phone: "214-555-0101" });
  const candId = (await db.query(`select id from public.candidates where user_id=$1`, [cand])).rows[0].id;

  const openJob = (await as(ven, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, end_client, max_bill_rate, candidate_pay_rate, skills)
    values ($1,$2,'A3 Data Engineer','Secret Client',90,65,'{python,spark}') returning id`, [venCo, ven]))).rows[0].id;
  const heldJob = (await as(ven, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, status)
    values ($1,$2,'A3 On hold','on_hold') returning id`, [venCo, ven]))).rows[0].id;

  // job board
  const board = await as(cand, () => tryQ(`select * from public.job_board where id in ($1,$2)`, [openJob, heldJob]));
  ok(!board.error && board.rows.length === 1, "candidate job board shows only open jobs " + (board.error ?? ""));
  const cols = Object.keys(board.rows[0] ?? {});
  ok(!cols.includes("end_client") && !cols.includes("max_bill_rate") && !cols.includes("vendor_company_id") && !cols.includes("contact_email"),
    "job board hides end client, bill rate, vendor, contact");
  ok(Number(board.rows[0]?.candidate_pay_rate) === 65, "job board shows candidate pay rate");

  // client / vendor names typed into title or description are masked for candidates
  const leaky = (await as(ven, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, end_client, description)
    values ($1,$2,'Java Dev for SECRET CLIENT','Secret Client','Work with secret client (via A3 Vendor Co) in C++ team') returning id`, [venCo, ven]))).rows[0].id;
  const masked = (await as(cand, () => tryQ(`select title, description from public.job_board where id=$1`, [leaky]))).rows[0];
  ok(masked?.title === "Java Dev for [Client]" && masked?.description === "Work with [Client] (via [Recruiter]) in C++ team",
    "client and vendor names are masked in title/description: " + JSON.stringify(masked));
  await db.query(`update public.jobs set status='closed' where id=$1`, [leaky]);
  ok((await as(ven, () => tryQ(`select * from public.job_board`))).rows.length === 0, "vendors get nothing from job board");

  // unclaimed queue (masked)
  const uq = await as(ra, () => tryQ(`select * from public.unclaimed_candidates where id=$1`, [candId]));
  ok(uq.rows?.length === 1, "recruiter sees unowned candidate in unclaimed queue " + (uq.error ?? ""));
  const ucols = Object.keys(uq.rows?.[0] ?? {});
  ok(!["first_name", "last_name", "email", "phone", "linkedin_url", "resume_path", "user_id"].some((c) => ucols.includes(c)),
    "unclaimed preview hides name, contact, resume");
  ok((await as(cand, () => tryQ(`select * from public.unclaimed_candidates`))).rows.length === 0, "candidates can't read unclaimed queue");
  ok((await as(ven, () => tryQ(`select * from public.unclaimed_candidates`))).rows.length === 0, "vendors can't read unclaimed queue");

  // applications
  const apply = await as(cand, () => tryQ(`insert into public.applications (candidate_id, job_id) values ($1,$2) returning id`, [candId, openJob]));
  ok(!apply.error, "candidate applies to open job " + (apply.error ?? ""));
  const applyHeld = await as(cand, () => tryQ(`insert into public.applications (candidate_id, job_id) values ($1,$2)`, [candId, heldJob]));
  ok(Boolean(applyHeld.error), "candidate cannot apply to a job that isn't open");
  const applyTwice = await as(cand, () => tryQ(`insert into public.applications (candidate_id, job_id) values ($1,$2)`, [candId, openJob]));
  ok(Boolean(applyTwice.error), "candidate cannot apply twice");
  const uq2 = await as(ra, () => tryQ(`select applied_job_titles from public.unclaimed_candidates where id=$1`, [candId]));
  ok(uq2.rows?.[0]?.applied_job_titles?.includes("A3 Data Engineer"), "unclaimed preview lists applied job titles");

  let mine = await as(cand, () => tryQ(`select * from public.my_applications`));
  ok(mine.rows?.length === 1 && mine.rows[0].status === "Applied", "my_applications shows Applied " + (mine.error ?? ""));
  ok(!Object.keys(mine.rows?.[0] ?? {}).some((c) => ["end_client", "pay_rate", "bill_rate", "margin", "recruiter_id"].includes(c)),
    "my_applications exposes no client, rates or recruiter");
  ok((await as(ra, () => tryQ(`select * from public.my_applications`))).rows.length === 0, "recruiter gets nothing from my_applications");

  // claim race: first wins
  const claimA = await as(ra, () => tryQ(`select public.claim_candidate($1) as ok`, [candId]));
  const claimB = await as(rb, () => tryQ(`select public.claim_candidate($1) as ok`, [candId]));
  ok(claimA.rows?.[0]?.ok === true && claimB.rows?.[0]?.ok === false, "first recruiter to claim wins, second gets false " + (claimA.error ?? ""));
  ok((await as(ra, () => tryQ(`select * from public.candidates where id=$1`, [candId]))).rows.length === 1, "claimer now sees full candidate");
  ok((await as(rb, () => tryQ(`select * from public.candidates where id=$1`, [candId]))).rows.length === 0, "loser still can't see candidate");
  ok((await as(ra, () => tryQ(`select * from public.unclaimed_candidates where id=$1`, [candId]))).rows.length === 0, "claimed candidate leaves the unclaimed queue");
  ok((await as(ra, () => tryQ(`select * from public.applications where candidate_id=$1`, [candId]))).rows.length === 1, "owner sees candidate's applications");
  const hist = (await db.query(`select * from public.ownership_history where candidate_id=$1`, [candId])).rows;
  ok(hist.length === 1 && hist[0].to_owner === ra && hist[0].reason === "claimed", "claim recorded in ownership history");
  ok(Boolean((await as(cand, () => tryQ(`select public.claim_candidate($1)`, [candId]))).error), "candidates cannot claim");

  // duplicates
  const dupOther = await as(rb, () => tryQ(`select * from public.find_candidate_duplicate($1,$2,$3)`, ["A3-CAND@mail.com ", null, null]));
  ok(dupOther.rows?.[0]?.relation === "other" && dupOther.rows[0].candidate_id === null && dupOther.rows[0].owner_name === "Rec Alpha",
    "duplicate owned by another recruiter → owner name only, no id " + (dupOther.error ?? ""));
  const dupPhone = await as(rb, () => tryQ(`select * from public.find_candidate_duplicate(null,$1,null)`, ["+1 (214) 555-0101"]));
  ok(dupPhone.rows?.[0]?.matched_on === "phone", "duplicate detected by normalized phone");
  const dupMine = await as(ra, () => tryQ(`select * from public.find_candidate_duplicate($1,null,null)`, ["a3-cand@mail.com"]));
  ok(dupMine.rows?.[0]?.relation === "mine" && dupMine.rows[0].candidate_id === candId, "duplicate of own candidate returns id");
  ok((await as(rb, () => tryQ(`select * from public.find_candidate_duplicate($1,null,null)`, ["nobody@x.com"]))).rows.length === 0, "no duplicate → no rows");
  ok((await as(cand, () => tryQ(`select * from public.find_candidate_duplicate($1,null,null)`, ["a3-cand@mail.com"]))).rows.length === 0,
    "candidates can't use the duplicate check");

  // admin reassign / release
  const notAdmin = await as(ra, () => tryQ(`select public.assign_candidate($1,$2,'x')`, [candId, rb]));
  ok(Boolean(notAdmin.error), "recruiter cannot reassign");
  const reassign = await as(admin3, () => tryQ(`select public.assign_candidate($1,$2,'coverage')`, [candId, rb]));
  ok(!reassign.error, "admin reassigns " + (reassign.error ?? ""));
  ok((await as(rb, () => tryQ(`select * from public.candidates where id=$1`, [candId]))).rows.length === 1, "new owner sees candidate");
  ok((await as(ra, () => tryQ(`select * from public.candidates where id=$1`, [candId]))).rows.length === 0, "old owner loses access");
  const toVendor = await as(admin3, () => tryQ(`select public.assign_candidate($1,$2,null)`, [candId, ven]));
  ok(Boolean(toVendor.error), "cannot assign a candidate to a non-recruiter");
  await as(admin3, () => tryQ(`select public.assign_candidate($1,null,null)`, [candId]));
  ok((await as(ra, () => tryQ(`select * from public.unclaimed_candidates where id=$1`, [candId]))).rows.length === 1, "released candidate is back in unclaimed queue");
  const hist2 = (await db.query(`select reason from public.ownership_history where candidate_id=$1 order by created_at`, [candId])).rows.map((r) => r.reason);
  ok(hist2.join() === "claimed,coverage,released", "reassign + release recorded in history");

  // my_applications reflects a submission's mapped status, incl. recruiter-initiated ones
  await as(ra, () => tryQ(`select public.claim_candidate($1)`, [candId]));
  const sub = await as(ra, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id, pay_rate, bill_rate) values ($1,$2,$3,60,80) returning id`, [candId, openJob, ra]));
  mine = await as(cand, () => tryQ(`select status from public.my_applications where job_id=$1`, [openJob]));
  ok(mine.rows?.[0]?.status === "Under Review", "RTR pending shows as Under Review " + (sub.error ?? ""));
  await db.query(`update public.submissions set rtr_status='accepted' where id=$1`, [sub.rows[0].id]);
  await as(ra, () => tryQ(`update public.submissions set status='interview' where id=$1`, [sub.rows[0].id]));
  mine = await as(cand, () => tryQ(`select status from public.my_applications where job_id=$1`, [openJob]));
  ok(mine.rows?.[0]?.status === "Interview", "interview status visible to candidate");
  const job2 = (await as(ven, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title) values ($1,$2,'A3 Second') returning id`, [venCo, ven]))).rows[0].id;
  await db.query(`insert into public.submissions (candidate_id, job_id, recruiter_id, status, rtr_status) values ($1,$2,$3,'rejected','accepted')`, [candId, job2, ra]);
  mine = await as(cand, () => tryQ(`select job_id, status, applied_at from public.my_applications order by title`));
  ok(mine.rows?.length === 2 && mine.rows.find((r) => r.job_id === job2)?.status === "Not Selected",
    "recruiter-initiated submission appears in candidate's list as Not Selected");
}

// ---------- Batch A / 0005: submissions, RTR guard, conflicts ----------
{
  const rx = await newUser("a5-rx@co.com", { role: "manager" }, { full_name: "Rec X" });
  const ry = await newUser("a5-ry@co.com", { role: "recruiter" }, { full_name: "Rec Y" });
  const vA = await newUser("a5-va@v.com", {}, { role: "vendor", full_name: "VA", company_name: "A5 Vendor A" });
  const vB = await newUser("a5-vb@v.com", {}, { role: "vendor", full_name: "VB", company_name: "A5 Vendor B" });
  const coOf = async (u) => (await db.query(`select vendor_company_id from public.profiles where id=$1`, [u])).rows[0].vendor_company_id;
  const coA = await coOf(vA);
  const coB = await coOf(vB);
  const candU = await newUser("a5-cand@mail.com", {}, { role: "candidate", first_name: "Rae", last_name: "Tee" });
  const otherU = await newUser("a5-other@mail.com", {}, { role: "candidate", first_name: "Oz", last_name: "Oh" });
  const cid = (await db.query(`select id from public.candidates where user_id=$1`, [candU])).rows[0].id;
  await as(rx, () => tryQ(`select public.claim_candidate($1)`, [cid]));

  const mkJob = async (vendor, co, title, client) =>
    (await as(vendor, () => tryQ(`insert into public.jobs (vendor_company_id, posted_by, title, end_client, max_bill_rate)
      values ($1,$2,$3,$4,95) returning id`, [co, vendor, title, client]))).rows[0].id;
  const jA = await mkJob(vA, coA, "A5 Java via A", "Big Bank");
  const jB = await mkJob(vB, coB, "A5 Java via B", " big bank ");
  const jC = await mkJob(vB, coB, "A5 Other client", "Retail Co");

  const badInsert = await as(rx, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id, status) values ($1,$2,$3,'submitted')`, [cid, jA, rx]));
  ok(Boolean(badInsert.error), "recruiter cannot create a submission already 'submitted' (RTR required)");
  const s1 = (await as(rx, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id, pay_rate, bill_rate) values ($1,$2,$3,60,85) returning id`, [cid, jA, rx]))).rows?.[0]?.id;
  ok(Boolean(s1), "recruiter creates RTR-pending submission");

  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set rtr_status='accepted' where id=$1`, [s1]))).error),
    "recruiter cannot mark RTR accepted");
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set status='submitted' where id=$1`, [s1]))).error),
    "recruiter cannot send before RTR");

  const req = await as(candU, () => tryQ(`select * from public.my_rtr_requests`));
  ok(req.rows?.length === 1 && Number(req.rows[0].pay_rate) === 60 && req.rows[0].recruiter_name === "Rec X",
    "candidate sees RTR request with pay rate and recruiter " + (req.error ?? ""));
  ok(!Object.keys(req.rows?.[0] ?? {}).some((k) => ["bill_rate", "margin", "end_client", "vendor_company_id"].includes(k)),
    "RTR request hides bill rate, margin, client, vendor");
  ok((await as(otherU, () => tryQ(`select * from public.my_rtr_requests`))).rows.length === 0, "other candidates see no request");
  ok((await as(otherU, () => tryQ(`select public.respond_rtr($1,true,'1.2.3.4') as ok`, [s1]))).rows?.[0]?.ok === false,
    "another candidate cannot accept someone else's RTR");
  ok(Boolean((await as(rx, () => tryQ(`select public.respond_rtr($1,true,null)`, [s1]))).error), "recruiter cannot call respond_rtr");

  const acc = await as(candU, () => tryQ(`select public.respond_rtr($1,true,'203.0.113.9') as ok`, [s1]));
  ok(acc.rows?.[0]?.ok === true, "candidate accepts RTR " + (acc.error ?? ""));
  const afterAcc = (await db.query(`select rtr_status, rtr_at, rtr_ip, status from public.submissions where id=$1`, [s1])).rows[0];
  ok(afterAcc.rtr_status === "accepted" && afterAcc.rtr_at && afterAcc.rtr_ip === "203.0.113.9" && afterAcc.status === "rtr_pending",
    "acceptance logged with time and IP; still awaiting send");
  ok((await as(candU, () => tryQ(`select public.respond_rtr($1,false,null) as ok`, [s1]))).rows?.[0]?.ok === false,
    "RTR can't be answered twice");
  ok((await as(candU, () => tryQ(`select * from public.my_rtr_requests`))).rows.length === 0, "answered request leaves the list");

  const send = await as(rx, () => tryQ(`update public.submissions set status='submitted' where id=$1 returning submitted_at`, [s1]));
  ok(!send.error && send.rows?.[0]?.submitted_at, "recruiter sends after RTR; submitted_at set by DB " + (send.error ?? ""));
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set status='rtr_pending' where id=$1`, [s1]))).error),
    "sent submission can't go back to RTR pending");
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set rtr_status='pending' where id=$1`, [s1]))).error),
    "given RTR can't be reset");
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set rtr_ip='x' where id=$1`, [s1]))).error),
    "recruiter can't forge the RTR IP");

  // decline path
  const s2 = (await as(rx, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id) values ($1,$2,$3) returning id`, [cid, jC, rx]))).rows[0].id;
  await as(candU, () => tryQ(`select public.respond_rtr($1,false,null)`, [s2]));
  ok((await db.query(`select status from public.submissions where id=$1`, [s2])).rows[0].status === "rtr_declined", "declined RTR → rtr_declined");
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set status='submitted' where id=$1`, [s2]))).error),
    "declined submission can't be sent");
  const resub = await as(rx, () => tryQ(`insert into public.submissions (candidate_id, job_id, recruiter_id) values ($1,$2,$3) returning id`, [cid, jC, rx]));
  ok(!resub.error, "after a decline the recruiter may ask again " + (resub.error ?? ""));

  // signed-PDF path
  const s3 = resub.rows[0].id;
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set rtr_status='uploaded' where id=$1`, [s3]))).error),
    "can't mark RTR uploaded without a file");
  ok(Boolean((await as(rx, () => tryQ(`update public.submissions set rtr_file_path=$2 where id=$1`, [s3, `${s1}/x.pdf`]))).error),
    "RTR file path must be in the submission's own folder");
  ok(Boolean((await as(rx, () => tryQ(`update public.candidates set resume_path='someone-else/x.pdf' where id=$1`, [cid]))).error),
    "resume path must be in the candidate's own folder");
  ok(!(await as(rx, () => tryQ(`update public.candidates set resume_path=$2 where id=$1`, [cid, `${cid}/r.pdf`]))).error,
    "resume path in own folder is fine");
  const up = await as(rx, () => tryQ(`update public.submissions set rtr_file_path=$2, rtr_status='uploaded' where id=$1 returning rtr_at`, [s3, `${s3}/rtr.pdf`]));
  ok(!up.error && up.rows?.[0]?.rtr_at, "signed RTR upload accepted and timestamped " + (up.error ?? ""));
  ok(!(await as(rx, () => tryQ(`update public.submissions set status='submitted' where id=$1`, [s3]))).error, "uploaded RTR allows sending");

  // same end client via another vendor
  const conf = await as(rx, () => tryQ(`select * from public.client_conflicts($1,$2,90)`, [cid, jB]));
  ok(conf.rows?.length === 1 && conf.rows[0].vendor_name === "A5 Vendor A", "client conflict found across vendors (case/space-insensitive) " + (conf.error ?? ""));
  ok((await as(rx, () => tryQ(`select * from public.client_conflicts($1,$2,90)`, [cid, jC]))).rows.length === 0, "different client → no conflict");
  ok((await as(ry, () => tryQ(`select * from public.client_conflicts($1,$2,90)`, [cid, jB]))).rows.length === 0,
    "non-owner gets no conflict info");
  await db.query(`update public.submissions set submitted_at = now() - interval '120 days' where id=$1`, [s1]);
  ok((await as(rx, () => tryQ(`select * from public.client_conflicts($1,$2,90)`, [cid, jB]))).rows.length === 0, "conflicts older than the window are ignored");
}

// ---------- 0006: role set after insert (how Supabase admin createUser works) ----------
{
  const later = async (email, app) => {
    const id = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1,'{"full_name":"Later"}') returning id`, [email])).rows[0].id;
    await db.query(`update auth.users set raw_app_meta_data = raw_app_meta_data || $2::jsonb where id=$1`, [id, JSON.stringify(app)]);
    return id;
  };
  const rLate = await later("a6-rec@co.com", { provider: "email", role: "recruiter" });
  const pr = (await db.query(`select role from public.profiles where id=$1`, [rLate])).rows[0];
  ok(pr.role === "recruiter", "recruiter role applied when app_metadata arrives after insert");
  ok((await db.query(`select count(*)::int n from public.candidates where user_id=$1`, [rLate])).rows[0].n === 0,
    "staff account has no stray candidate record");
  const aLate = await later("a6-admin@co.com", { role: "admin" });
  ok((await db.query(`select role from public.profiles where id=$1`, [aLate])).rows[0].role === "admin", "admin role applied after insert");

  const vend = await newUser("a6-v@v.com", {}, { role: "vendor", full_name: "V6", company_name: "A6 Co" });
  const co = (await db.query(`select vendor_company_id from public.profiles where id=$1`, [vend])).rows[0].vendor_company_id;
  const inv = await later("a6-invitee@v.com", { vendor_company_id: co });
  const ip = (await db.query(`select role, vendor_company_id from public.profiles where id=$1`, [inv])).rows[0];
  ok(ip.role === "vendor" && ip.vendor_company_id === co, "invited colleague becomes vendor of the inviting company");

  // a real candidate's own metadata change (no server role) leaves them a candidate
  const cand6 = await newUser("a6-cand@mail.com", {}, { role: "candidate", first_name: "C", last_name: "Six" });
  await db.query(`update auth.users set raw_app_meta_data = '{"provider":"email"}' where id=$1`, [cand6]);
  ok((await db.query(`select role from public.profiles where id=$1`, [cand6])).rows[0].role === "candidate", "provider-only metadata keeps candidates as candidates");
  ok((await db.query(`select count(*)::int n from public.candidates where user_id=$1`, [cand6])).rows[0].n === 1, "candidate record kept");
}

// ---------- 0007/0008: Bench Sales Manager ----------
{
  const mgr = await newUser("a8-mgr@co.com", { role: "manager" }, { full_name: "Maya Manager" });
  const rec = await newUser("a8-rec@co.com", { role: "recruiter" }, { full_name: "Ravi Recruiter" });
  const rec2 = await newUser("a8-rec2@co.com", { role: "recruiter" }, { full_name: "Rina Recruiter" });
  const adm = await newUser("a8-admin@co.com", { role: "admin" }, { full_name: "Adam Admin" });
  const vend = await newUser("a8-v@v.com", {}, { role: "vendor", full_name: "V8", company_name: "A8 Co" });
  ok((await db.query(`select role from public.profiles where id=$1`, [mgr])).rows[0].role === "manager", "manager role from app_metadata");
  const mgrLate = (await db.query(`insert into auth.users (email) values ('a8-late@co.com') returning id`)).rows[0].id;
  await db.query(`update auth.users set raw_app_meta_data = '{"role":"manager"}' where id=$1`, [mgrLate]);
  ok((await db.query(`select role from public.profiles where id=$1`, [mgrLate])).rows[0].role === "manager", "manager role applied when set after insert");

  const mk = async (email) => {
    const u = await newUser(email, {}, { role: "candidate", first_name: "C", last_name: email.slice(0, 6) });
    return (await db.query(`select id from public.candidates where user_id=$1`, [u])).rows[0].id;
  };
  const c1 = await mk("a8-c1@mail.com");
  const c2 = await mk("a8-c2@mail.com");
  const c3 = await mk("a8-c3@mail.com");

  // queue visibility
  const seen = (uid) => as(uid, () => tryQ(`select id from public.unclaimed_candidates where id = any($1)`, [[c1, c2, c3]]));
  ok((await seen(mgr)).rows?.length === 3, "manager sees the unclaimed queue " + ((await seen(mgr)).error ?? ""));
  ok((await seen(adm)).rows?.length === 3, "admin sees the unclaimed queue");
  ok((await seen(rec)).rows.length === 0, "recruiter does NOT see the unclaimed queue");
  ok((await seen(vend)).rows.length === 0, "vendor does not see the unclaimed queue");
  ok(Boolean((await as(rec, () => tryQ(`select public.claim_candidate($1)`, [c1]))).error), "recruiter cannot claim");
  ok(Boolean((await as(rec, () => tryQ(`select public.assign_unclaimed($1,$2)`, [c1, rec]))).error), "recruiter cannot assign to themselves");

  // manager claims for self
  ok((await as(mgr, () => tryQ(`select public.claim_candidate($1) as ok`, [c1]))).rows?.[0]?.ok === true, "manager claims for self");
  ok((await as(mgr, () => tryQ(`select id from public.candidates where id=$1`, [c1]))).rows.length === 1, "manager sees own claimed candidate");

  // manager assigns to a recruiter
  const asg = await as(mgr, () => tryQ(`select public.assign_unclaimed($1,$2) as ok`, [c2, rec]));
  ok(asg.rows?.[0]?.ok === true, "manager assigns unclaimed candidate to a recruiter " + (asg.error ?? ""));
  ok((await as(rec, () => tryQ(`select id from public.candidates where id=$1`, [c2]))).rows.length === 1, "assignee recruiter now owns it");
  ok((await as(mgr, () => tryQ(`select id from public.candidates where id=$1`, [c2]))).rows.length === 0, "manager doesn't see a candidate assigned to someone else");
  const h = (await db.query(`select reason, changed_by from public.ownership_history where candidate_id=$1`, [c2])).rows[0];
  ok(h.reason === "assigned" && h.changed_by === mgr, "assignment recorded with the manager as actor");
  ok((await as(mgr, () => tryQ(`select public.assign_unclaimed($1,$2) as ok`, [c2, rec2]))).rows?.[0]?.ok === false,
    "already-owned candidate can't be re-assigned by a manager");
  ok(Boolean((await as(mgr, () => tryQ(`select public.assign_unclaimed($1,$2)`, [c3, vend]))).error), "can't assign to a vendor");
  ok(Boolean((await as(mgr, () => tryQ(`select public.assign_unclaimed($1,$2)`, [c3, adm]))).error), "can't assign to an admin");

  // admin can assign unclaimed too; admin reassign accepts managers
  ok((await as(adm, () => tryQ(`select public.assign_unclaimed($1,$2) as ok`, [c3, rec2]))).rows?.[0]?.ok === true, "admin assigns unclaimed candidate");
  ok(!(await as(adm, () => tryQ(`select public.assign_candidate($1,$2,'to manager')`, [c3, mgr]))).error, "admin can reassign to a manager");

  // manager has normal recruiter powers
  const own = await as(mgr, () => tryQ(`insert into public.candidates (owner_id, first_name, email, source) values ($1,'Own','a8-own@mail.com','recruiter') returning id`, [mgr]));
  ok(!own.error, "manager can add candidates to own bench " + (own.error ?? ""));
  ok((await as(mgr, () => tryQ(`select id from public.jobs`))).rows !== undefined, "manager can read jobs like a recruiter");
  const names = (await as(rec, () => tryQ(`select full_name from public.profiles where id=$1`, [mgr]))).rows;
  ok(names.length === 1, "recruiters can see a manager's name");

  // blocked manager loses the queue and can't assign (0009)
  const c4 = await mk("a8-c4@mail.com");
  await db.query(`update public.profiles set status='blocked' where id=$1`, [mgr]);
  ok((await seen(mgr)).rows.length === 0, "blocked manager no longer sees the queue");
  const blockedAssign = await as(mgr, () => tryQ(`select public.assign_unclaimed($1,$2) as ok`, [c4, rec]));
  ok(Boolean(blockedAssign.error), "blocked manager cannot assign " + JSON.stringify(blockedAssign.rows ?? null));
  ok((await db.query(`select owner_id from public.candidates where id=$1`, [c4])).rows[0].owner_id === null, "candidate stays unclaimed");
}

// ===== Batch A tests (brainstorm session) go ABOVE this line =====
// ===== Batch B tests (collab session) go BELOW this line =====

// ---------- Batch B / 0004: email outbox, notes & reminders, notifications, settings ----------
{
  const bAdmin = await newUser("b-admin@co.com", { role: "admin" }, { full_name: "B Admin" });
  const bRec = await newUser("b-rec@co.com", { role: "recruiter" }, { full_name: "B Rec" });
  const bRec2 = await newUser("b-rec2@co.com", { role: "recruiter" }, { full_name: "B Rec Two" });
  const bVen = await newUser("b-ven@v.com", {}, { role: "vendor", full_name: "B Ven", company_name: "B Co" });
  const bCand = await newUser("b-cand@mail.com", {}, { role: "candidate", first_name: "B", last_name: "Cand" });

  await db.query(`insert into public.email_outbox (to_email, subject, body, user_id) values ('b-rec@co.com','s','b',$1)`, [bRec]);
  ok((await as(bAdmin, () => tryQ(`select * from public.email_outbox`))).rows.length >= 1, "admin reads email outbox");
  ok((await as(bRec, () => tryQ(`select * from public.email_outbox`))).rows.length === 0, "recruiter cannot read email outbox (even own)");
  ok(Boolean((await as(bRec, () => tryQ(`insert into public.email_outbox (to_email, subject, body) values ('x','y','z')`))).error),
    "users cannot write to email outbox");
  ok(Boolean((await as(bRec, () => tryQ(`insert into public.notifications (user_id, type, title) values ($1,'x','spoof')`, [bRec2]))).error),
    "users cannot create notifications");

  // notifications: own only; mark read; delete own only
  const nMine = (await db.query(`insert into public.notifications (user_id, type, title) values ($1,'t','mine') returning id`, [bRec])).rows[0].id;
  const nOther = (await db.query(`insert into public.notifications (user_id, type, title) values ($1,'t','other') returning id`, [bRec2])).rows[0].id;
  ok((await as(bRec, () => tryQ(`select id from public.notifications`))).rows.every((r) => r.id === nMine), "user sees only own notifications");
  ok((await as(bRec, () => tryQ(`update public.notifications set read_at=now() where id=$1 returning id`, [nMine]))).rows?.length === 1, "user marks own notification read");
  ok(Boolean((await as(bRec, () => tryQ(`update public.notifications set title='x' where id=$1`, [nMine]))).error), "user cannot rewrite notification text");
  await as(bRec, () => tryQ(`delete from public.notifications where id=$1`, [nOther]));
  ok((await db.query(`select 1 from public.notifications where id=$1`, [nOther])).rows.length === 1, "user cannot delete someone else's notification");
  await as(bRec, () => tryQ(`delete from public.notifications where id=$1`, [nMine]));
  ok((await db.query(`select 1 from public.notifications where id=$1`, [nMine])).rows.length === 0, "user deletes own notification");

  // notes: staff only, author-scoped, notified_at server-managed, reschedule re-arms
  const cand = (await as(bRec, () => tryQ(`insert into public.candidates (owner_id, first_name, email, source) values ($1,'Nora','nora@mail.com','recruiter') returning id`, [bRec]))).rows[0].id;
  const note = await as(bRec, () => tryQ(`insert into public.notes (entity_type, entity_id, author_id, body, remind_at) values ('candidate',$1,$2,'call Nora', now() - interval '1 hour') returning id`, [cand, bRec]));
  ok(!note.error, "recruiter adds a note with reminder " + (note.error ?? ""));
  const noteId = note.rows?.[0]?.id;
  ok((await as(bRec2, () => tryQ(`select * from public.notes where id=$1`, [noteId]))).rows.length === 0, "other recruiter cannot see the note");
  ok((await as(bAdmin, () => tryQ(`select * from public.notes where id=$1`, [noteId]))).rows.length === 1, "admin sees all notes");
  ok(Boolean((await as(bVen, () => tryQ(`insert into public.notes (entity_type, entity_id, author_id, body) values ('job',$1,$2,'x')`, [cand, bVen]))).error), "vendor cannot write notes");
  ok(Boolean((await as(bCand, () => tryQ(`insert into public.notes (entity_type, entity_id, author_id, body) values ('job',$1,$2,'x')`, [cand, bCand]))).error), "candidate cannot write notes");
  ok(Boolean((await as(bRec, () => tryQ(`update public.notes set notified_at=now() where id=$1`, [noteId]))).error), "recruiter cannot set notified_at");
  ok(Boolean((await as(bRec, () => tryQ(`update public.notes set author_id=$1 where id=$2`, [bRec2, noteId]))).error), "recruiter cannot change note author");
  await db.query(`update public.notes set notified_at=now() where id=$1`, [noteId]);
  await as(bRec, () => tryQ(`update public.notes set remind_at = now() + interval '1 day' where id=$1`, [noteId]));
  ok((await db.query(`select notified_at from public.notes where id=$1`, [noteId])).rows[0].notified_at === null, "rescheduling a reminder re-arms it");
  ok((await as(bRec, () => tryQ(`update public.notes set done=true where id=$1 returning done`, [noteId]))).rows?.[0]?.done === true, "author marks note done");

  // settings
  const keys = (await as(bCand, () => tryQ(`select key from public.settings`))).rows.map((r) => r.key);
  ok(["company_name", "duplicate_client_window_days", "rtr_email_template", "vendor_email_template"].every((k) => keys.includes(k)), "default settings present and readable");
  ok(Boolean((await as(bAdmin, () => tryQ(`update public.settings set value='"X"' where key='company_name'`))).error)
    || (await db.query(`select value from public.settings where key='company_name'`)).rows[0].value !== "X",
    "settings are not writable through the user API (admin uses server code)");
}

// blocked user loses access
await db.query(`update public.profiles set status='blocked' where id=$1`, [r1]);
ok((await as(r1, () => tryQ(`select * from public.candidates`))).rows.length === 0, "blocked recruiter sees nothing");

// anon
await db.exec(`set role anon`);
const anon = await tryQ(`select * from public.jobs`);
await db.exec(`reset role`);
ok(Boolean(anon.error), "anon has no table access");

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
