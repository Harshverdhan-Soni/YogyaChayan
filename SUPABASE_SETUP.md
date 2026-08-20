# YogyaChayan — Supabase setup (start to finish)

You need a **new, separate Supabase project** for YogyaChayan. Don't reuse the
Sarthitantra one — the table names differ and mixing employer and job-seeker
data in one database makes both harder to reason about.

Total time: about 10 minutes, most of it waiting for the project to provision.

---

## 1. Create the project

1. Go to <https://supabase.com/dashboard> and sign in.
2. Click **New project**.
3. Fill in:
   - **Name** — `yogyachayan`
   - **Database password** — click _Generate a password_ and **save it in your
     password manager**. You will not be shown it again. (The app itself never
     needs it; it's for direct Postgres access.)
   - **Region** — pick the one closest to you. For India, `ap-south-1 (Mumbai)`.
   - **Plan** — Free is fine to start.
4. Click **Create new project** and wait ~2 minutes while it provisions.

---

## 2. Run the schema

1. In the left sidebar click **SQL Editor**.
2. Click **New query**.
3. Open `yogyachayan_schema.sql` (it sits next to this file), copy the **entire**
   contents, and paste it into the editor.
4. Click **Run** (or press `Ctrl/Cmd + Enter`).

You should see `Success. No rows returned`. That single script creates:

| Object                         | What it's for                                          |
| ------------------------------ | ------------------------------------------------------ |
| `company_profiles`             | Your company identity — name, industry, size, about    |
| `job_requirements`             | One row per open role (JD, must-haves, threshold, cap) |
| `candidate_pipeline`           | Every sourced candidate — the candidate board's data   |
| `user_settings`                | Which company profile / open role is currently active  |
| `user_api_tokens`              | Permanent token the Python scripts use to authenticate |
| `admin_users`, `blocked_users` | Admin panel support                                    |
| `cli_get_company()`            | RPC the scripts call to pull your profile + open roles |
| `cli_sync_candidates()`        | RPC the scripts call to push the tracker back up       |

**Verify it worked:** sidebar → **Table Editor**. You should see all seven
tables listed. If any are missing, re-run the script and read the error message
at the bottom of the SQL editor.

---

## 3. Copy your project URL and anon key

1. Sidebar → **Project Settings** (gear icon) → **API**.
   _(On newer dashboards this is **Project Settings → API Keys**.)_
2. Copy two values:
   - **Project URL** — looks like `https://abcdefghijkl.supabase.co`
   - **anon / public key** — a long string starting with `eyJ…`
     _(Newer projects label this the **publishable key**, starting with
     `sb_publishable_…`. Either one works — YogyaChayan only ever uses the
     public, client-safe key.)_

> ⚠️ Never copy the **service_role** / **secret** key into this app. It bypasses
> all row-level security. YogyaChayan does not need it and must not have it.

---

## 4. Wire the keys into the app

In the `yogya-chayan/` folder:

```bash
cp .env.example .env
```

Open `.env` and paste your two values:

```
VITE_SUPABASE_URL=https://abcdefghijkl.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

Then:

```bash
npm install
npm run dev
```

Open <http://localhost:4174>. If the keys are wrong the app fails loudly with a
"Missing VITE_SUPABASE_URL" error rather than silently misbehaving.

`.env` is gitignored — it never gets committed.

---

## 5. Turn on the sign-in methods you want

### Email + password — works immediately, nothing to configure

Sidebar -> **Authentication** -> **Sign In / Providers**. Email is on by default.

For a smoother first run, open **Email** and turn **Confirm email** _off_ while you're
testing, then turn it back on before you invite anyone else. With it on, a new account
can't sign in until the confirmation link is clicked.

**Start here.** Create your account with email and password and complete onboarding.
Google is a convenience, not a requirement.

### Google — optional, and it needs a Google Cloud OAuth client

If you click "Continue with Google" before finishing _all_ of the steps below, Supabase
returns a raw error page:

```
{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}
```

That is the expected response for a provider that hasn't been enabled — not an app bug.
This is why the Google button stays hidden until you set `VITE_ENABLE_GOOGLE_AUTH=true`.

**a. Get the callback URL from Supabase.**
Go to **Authentication -> Sign In / Providers -> Google**. Toggle it on. Supabase shows a
**Callback URL** of the form:

```
https://<your-project-ref>.supabase.co/auth/v1/callback
```

Copy it. Leave this page open.

**b. Create the OAuth client in Google Cloud.**
Go to the [Google Cloud console credentials page](https://console.cloud.google.com/apis/credentials).

1. Create (or pick) a project.
2. Configure the **OAuth consent screen** if prompted — External, add an app name and your
   support email. While it's in _Testing_, only accounts you add as test users can sign in.
3. **Create credentials -> OAuth client ID -> Web application**.
4. **Authorized JavaScript origins** — add the sites the app is served from:
   - `http://localhost:4174` (remove this once you're in production)
   - `https://your-yogyachayan-site.netlify.app`
5. **Authorized redirect URIs** — paste the Supabase callback URL from step (a).
6. Create. Copy the **Client ID** and **Client secret**.

**c. Paste them back into Supabase.**
Back on the Google provider page, paste the Client ID and Client secret, and **Save**.

**d. Turn the button on.** In `.env`, set:

```
VITE_ENABLE_GOOGLE_AUTH=true
```

Restart `npm run dev` (Vite only reads env at startup). In production, set the same
variable in Netlify's environment variables and redeploy.

### URL configuration — do this regardless of provider

**Authentication -> URL Configuration**:

- **Site URL** — `http://localhost:4174` while developing; your Netlify URL once deployed.
- **Redirect URLs** — add both, one per line:
  ```
  http://localhost:4174/**
  https://your-yogyachayan-site.netlify.app/**
  ```

Skip this and sign-in redirects bounce to the wrong origin.

## 6. First run

1. Sign up in the app with your work email.
2. Complete the 6-step onboarding — company profile, first job requirement,
   sourcing preferences.
3. On step 5, click **Download Starter Kit**. This writes a
   `yogyachayan_config.json` containing a permanent API token, generated
   server-side in `user_api_tokens`.
4. Extract the ZIP into a folder on your computer, connect that folder in Claude
   Cowork, and paste the run prompt.

**If the download warns that no API token was created**, it means step 2 above
didn't finish. Re-run `yogyachayan_schema.sql` and click Download again.

---

## 7. Make yourself an admin (optional)

To reach the `#admin` panel, add your user id to `admin_users`. Find the id
under **Authentication → Users**, then in the SQL Editor run:

```sql
INSERT INTO admin_users (user_id) VALUES ('paste-your-uuid-here')
ON CONFLICT DO NOTHING;
```

---

## Troubleshooting

| Symptom                                          | Cause                                                           | Fix                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| App shows "Missing VITE_SUPABASE_URL"            | `.env` missing or not picked up                                 | Create `.env` from `.env.example`, then restart `npm run dev` — Vite only reads env at startup                     |
| Sign-up succeeds but nothing loads               | Email confirmation is on and you haven't clicked the link       | Check your inbox, or turn _Confirm email_ off while testing                                                        |
| `fetch_company_profile.py` says `no_token_found` | Schema not run, or kit downloaded before it was                 | Re-run `yogyachayan_schema.sql`, re-download the starter kit                                                       |
| `invalid_token`                                  | Kit was downloaded from a different Supabase project            | Re-download the kit from the app that's pointed at _this_ project                                                  |
| Candidate board is empty after a sourcing run    | `sync_candidates.py` hasn't run, or ran against another project | Run `python scripts/sync_candidates.py --dry-run` and check the URL it prints                                      |
| RLS errors on insert                             | Signed-out session                                              | Sign out and back in; the anon key alone can't write to your rows                                                  |
| `Unsupported provider: provider is not enabled`  | Google provider not enabled in Supabase                         | Sign in with email + password instead, or complete step 5's Google section then set `VITE_ENABLE_GOOGLE_AUTH=true` |
| Google button doesn't appear                     | `VITE_ENABLE_GOOGLE_AUTH` is false or unset                     | That's the default and it's deliberate — set it to `true` only after the provider actually works                   |
| Google sign-in returns `redirect_uri_mismatch`   | Google Cloud redirect URI doesn't match                         | It must be exactly the Supabase callback URL, `https://<ref>.supabase.co/auth/v1/callback`                         |
