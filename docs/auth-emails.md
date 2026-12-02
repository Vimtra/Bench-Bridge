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

## 3. Paste these templates (Authentication → Emails → Templates)

### Confirm signup
Subject: `Your BenchBridge code: {{ .Token }}`
```html
<h2>Welcome to BenchBridge</h2>
<p>Your verification code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Enter it on the sign-up page, or click below to verify:</p>
<p><a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/dashboard">Verify my email</a></p>
<p>The code expires in 1 hour. If you didn't sign up, ignore this email.</p>
<p>— Vimtra bench sales team</p>
```

### Magic Link (used for "Email me a sign-in code")
Subject: `Your BenchBridge sign-in code: {{ .Token }}`
```html
<h2>Sign in to BenchBridge</h2>
<p>Your sign-in code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Or click: <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/dashboard">Sign in</a></p>
<p>The code expires in 1 hour. If you didn't ask for it, ignore this email.</p>
```

### Reset Password
Subject: `Your BenchBridge password reset code: {{ .Token }}`
```html
<h2>Reset your BenchBridge password</h2>
<p>Your code is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{{ .Token }}</p>
<p>Or click: <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password">Set a new password</a></p>
<p>If you didn't ask for this, ignore this email. Your password stays the same.</p>
```

## Limits to know
- **Codes per address:** Supabase allows a new email to the same address about **once per 60 seconds**.
- **Project-wide:** the Rate Limits page (step 2). Over the limit, users see "Too many emails requested. Please wait a minute."
- **Code checks:** wrong codes are rate-limited per IP by Supabase; codes expire after the time set in step 3.
