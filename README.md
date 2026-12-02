# BenchBridge

Internal bench sales portal: vendors post requirements, candidates apply, bench sales recruiters market candidates and submit them, and the admin sees everything. The full product spec is in [SPEC.md](SPEC.md).

**Stack:** Next.js 16 (App Router) · Supabase (Postgres, Auth, Storage, RLS) · Tailwind CSS · Gemini or Claude for resume parsing.

## First-time setup

1. **Create a Supabase project** (free) at https://supabase.com.
2. **Run the database schema.** In Supabase, open **SQL Editor**, paste all of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql), and click **Run**.
3. **Auth settings** (Authentication → URL Configuration):
   - Site URL: `http://localhost:3000`
   - Redirect URLs: add `http://localhost:3000/auth/callback`
4. **Email during testing.** Supabase's built-in email only delivers to your project's team members and is rate-limited. While testing, either:
   - turn off **Authentication → Sign In / Providers → Email → Confirm email** (new users are signed in right away), or
   - add a custom SMTP server later (planned for production).
5. **Environment variables:** copy `.env.example` to `.env.local` and fill in the Supabase URL, publishable key, secret key, and the Gemini key.
6. **Install and create the admin:**
   ```
   npm install
   npm run create-admin -- you@yourcompany.com "Your Name"
   ```
7. **Run it:** `npm run dev`, then open http://localhost:3000 and sign in.

## Roles

| Role | How the account is created |
|---|---|
| Admin | `npm run create-admin` |
| Recruiter | Admin → Users → "Add a recruiter" |
| Vendor | Self sign-up at `/signup/vendor` |
| Candidate | Self sign-up at `/signup/candidate` |

## Security model

- All permissions are enforced in the database with Row Level Security. The UI checks are a convenience, not the source of truth.
- Recruiters can only read candidates they own. Vendors can only read their own company's jobs. Candidates can only read their own record.
- Ownership changes and admin actions use the secret key on the server, only after an admin role check.
- Roles can't be self-assigned: admin and recruiter roles come only from server-set `app_metadata`.

## Hosting on the office network

Coworkers on the same network open **http://VIMTRAPC:3000** (or the PC's IP, e.g. http://192.168.1.39:3000).

1. Start it (keep the window open):
   ```
   & "D:\Bench Sales Website\scripts\start-office-server.ps1"
   ```
   Add `-Build` after code changes. If the PC's IP changed, the script notices, updates `.env.production.local` (email links) and rebuilds.
2. **Supabase → Authentication → URL Configuration:** set Site URL to `http://192.168.1.39:3000` and add `http://192.168.1.39:3000/auth/callback` (and `http://VIMTRAPC:3000/auth/callback`) to Redirect URLs, so password-reset and verification links work.
3. Windows already allows Node.js through the firewall. The PC must stay on, awake and running the script.
4. Vendors and candidates **outside** the office can't reach this. That needs internet hosting (e.g. Vercel).

Tip: ask whoever manages the router to give this PC a fixed IP (DHCP reservation), or just use the `VIMTRAPC` name.

## Hosting on Vercel (internet)

**Plan:** Vercel's free Hobby plan is for **non-commercial personal use only**. A company portal needs **Pro** (about $20 per member per month). Hobby is fine for a short private trial.

1. **Deploy** (no GitHub needed yet). In PowerShell, in this folder:
   ```
   npx vercel login
   npx vercel link
   ```
   Create a new project (framework Next.js, defaults are fine). Pick the **Function region closest to your Supabase project's region** (Vercel → Project → Settings → Functions).
2. **Environment variables** (Vercel → Project → Settings → Environment Variables, for *Production* and *Preview*). Copy the values from `.env.local` yourself. Never paste them into chat or git:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (mark **Sensitive**), `AI_PROVIDER`, `GEMINI_API_KEY` (Sensitive), optional `GEMINI_MODEL`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, and
   `NEXT_PUBLIC_SITE_URL` = your Vercel address, e.g. `https://benchbridge.vercel.app` (no trailing slash).
3. **Go live:** `npx vercel --prod`. Redeploy after any env change (`NEXT_PUBLIC_*` values are baked in at build time).
4. **Supabase → Authentication → URL Configuration:** Site URL = the Vercel address; add `https://<your-app>.vercel.app/**` to Redirect URLs.
5. **Auth emails:** set up custom SMTP and the code templates in [docs/auth-emails.md](docs/auth-emails.md).
6. Sign in as admin and run the click-test in `collab.md` §6 on the live address.

Limits that matter on Vercel: request bodies max **4.5 MB** (resume/RTR uploads are capped at 4 MB for this), functions run up to 300 s (AI parsing needs ~5–30 s).

## Checks

```
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run test:db     # database role/privacy tests (in-memory Postgres, no Supabase needed)
```

## Build phases

See SPEC.md §8. **Phase 1 (this commit):** schema, auth, role routing, admin user management.
