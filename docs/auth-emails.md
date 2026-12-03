# Auth emails: your own sender, with a link and a 6-digit code

Supabase sends BenchBridge's sign-up, sign-in-code and password-reset emails. By default they come from
Supabase's test mailer: it says "Supabase", reaches **only your Supabase team members**, and allows about
**2 emails per hour for the whole project**. For real users you need **custom SMTP** (free options below).
Custom SMTP also unlocks editing the email text, so nothing mentions Supabase.

Every email below contains **both** a link and a code. The app accepts either:
- **Sign-up:** "Check your email" page → enter the code → straight into the portal (apply-from-link resumes too).
- **Sign in:** Login → "Email me a sign-in code instead" → enter the code (no password needed).
- **Forgot password:** enter the code → set a new password.

Codes work on any device; links are built with `token_hash`, so they work on any device too.

---

## 1. Pick a free SMTP sender

| Option | Free limit | Notes |
|---|---|---|
| **Google Workspace** (if vimtra.com mail is on Google) | ~2,000/day per mailbox | Use a mailbox like `noreply@vimtra.com` + an App Password (needs 2-Step Verification on that mailbox). Host `smtp.gmail.com`, port `587`. |
| **Brevo** | 300/day | Host `smtp-relay.brevo.com`, port `587`. Verify the `vimtra.com` domain (DNS records) for good delivery. |
| **Resend** | 100/day, 3,000/month | Host `smtp.resend.com`, port `465`, user `resend`, password = API key. Needs domain DNS verification. |

## 2. Turn it on in Supabase (Dashboard → your project)

1. **Authentication → Emails → SMTP Settings → Enable custom SMTP.**
   Sender email `noreply@vimtra.com`, sender name **`Vimtra BenchBridge`**, plus the host/port/user/password above.
2. **Authentication → Rate Limits:** custom SMTP starts at **30 emails/hour**. Raise "emails sent per hour"
   to what your provider allows (e.g. 100).
3. **Authentication → Sign In / Providers → Email:** turn **Confirm email ON** (stops fake sign-ups).
   Set **Email OTP length = 6** and expiry to **3600** seconds (1 hour).
4. **Authentication → URL Configuration:** Site URL = your live address (e.g. `https://benchbridge.vercel.app`),
   and add `https://benchbridge.vercel.app/**` to **Redirect URLs** (keep `http://localhost:3000/**` for development).

## 3. Paste the branded templates (Authentication → Emails → Templates)

The templates are in [`email-templates/`](email-templates/): BenchBridge header with the "B" logo,
indigo/slate colours from the site, a large code box, a button, and the email address in the footer.
They use tables and inline styles, so they render in Gmail, Outlook and phones.

| Template row in Supabase | File | Subject |
|---|---|---|
| **Confirm sign up** | `confirm-signup.html` | `{{ .Token }} is your BenchBridge verification code` |
| **Magic link or OTP** | `magic-link-otp.html` | `{{ .Token }} is your BenchBridge sign-in code` |
| **Reset password** | `reset-password.html` | `{{ .Token }} is your BenchBridge password reset code` |

For each: open the row → paste the subject → in the message body (Source view) replace everything
with the whole file → **Save**. Leave the `{{ ... }}` placeholders exactly as they are; Supabase fills them in.
To change wording or colours, edit the files and paste again.

## Limits to know
- **Codes per address:** Supabase allows a new email to the same address about **once per 60 seconds**.
- **Project-wide:** the Rate Limits page (step 2). Over the limit, users see "Too many emails requested. Please wait a minute."
- **Code checks:** wrong codes are rate-limited per IP by Supabase; codes expire after the time set in step 3.
