# YogyaChayan — AI Talent Sourcing Engine

> **YogyaChayan** — you describe the role, it finds the people.

An employer-side hiring assistant. You upload a job description; YogyaChayan sources
matching candidate profiles from across the web, scores each one 0–100 against your
must-haves, shortlists the strong ones, and drafts personalised outreach for you to
review and send.

It is the mirror image of a job-seeker assistant: instead of finding jobs for a person,
it finds people for a job.

| | Job seeker tools | **YogyaChayan** |
|---|---|---|
| User | Job seeker | Employer / HR / recruiter |
| Input | Their resume | A job description |
| AI sources | Matching job postings | Matching candidate profiles |
| Scoring | Jobs vs. the person | Candidates vs. the JD |
| Output | Pre-filled applications | Drafted outreach emails |
| Board | Job board | Candidate board |

---

## How it works

YogyaChayan has two halves that talk through Supabase:

```
   ┌──────────────────────┐          ┌──────────────────────┐
   │   Web app (React)    │          │  Your computer       │
   │   yogya-chayan/      │          │  YogyaChayan/ folder │
   │                      │          │                      │
   │  • Company profile   │          │  • 7 Python scripts  │
   │  • Open roles + JDs  │◄────────►│  • candidates_       │
   │  • Candidate board   │ Supabase │    tracker.xlsx      │
   │  • Sourcing prefs    │          │  • Claude Cowork     │
   └──────────────────────┘          └──────────────────────┘
        you configure                      Cowork executes
```

1. You set up your company and open roles in the web app.
2. You download a **Starter Kit** — a ZIP with your connection config, the scripts,
   and the tracker.
3. You connect that folder in **both** the web app ("Connect folder") and Claude Cowork.
4. Web app → **Export brief to folder** writes the JD, threshold and cap to disk.
5. Cowork reads those local files, sources candidates, scores, shortlists, drafts outreach,
   and updates `candidates_tracker.xlsx`.
6. Web app → **Refresh from folder** pulls the results into the candidate board.

### Why steps 4 and 6 are browser clicks, not scripts

**Claude Cowork cannot reach Supabase.** Its cloud sandbox blocks `*.supabase.co` at the
network proxy, and its desktop workspace has no network access at all. Any attempt returns
a 403 that looks like an auth failure but isn't.

Your browser has no such restriction, so the web app does both hops itself: it writes the
brief to the folder, and reads the tracker back. Cowork stays purely local — read files,
search the web, write files.

`fetch_company_profile.py` and `sync_candidates.py` do the same two jobs from a **real
terminal** (Command Prompt, not Cowork) if you prefer that. Both paths generate an
identical `company_profile.md`; the JS and Python builders are ports of each other and are
diff-tested against the same fixture.

**YogyaChayan never sends an email.** Every outreach message lands in your Gmail Drafts
for you to read, edit, and send yourself.

---

## Project layout

```
yogya-chayan/
├── index.html
├── package.json
├── vite.config.js              # dev server on :4174
├── .env.example                # copy to .env, add your Supabase keys
├── yogyachayan_schema.sql      # run once in the Supabase SQL Editor
├── SUPABASE_SETUP.md           # ← start here: step-by-step project setup
├── folder-instructions.md      # the sourcing loop Cowork follows
├── candidates_tracker.xlsx     # the 21-column pipeline template
├── src/
│   ├── main.jsx                # router: Auth → Onboarding → CandidateBoard
│   ├── Auth.jsx                # sign in / sign up / password reset
│   ├── Onboarding.jsx          # 6-step employer setup wizard
│   ├── CandidateBoard.jsx      # the main dashboard
│   ├── ProfileEditor.jsx       # company info, open roles CRUD, sourcing prefs
│   ├── Admin.jsx               # user admin panel (#admin route)
│   ├── db.js                   # Supabase data layer
│   ├── supabase.js             # client, reads VITE_ env vars
│   ├── folderAccess.js         # File System Access API helpers
│   ├── coworkPrompt.js         # the run prompt, single source of truth
│   └── briefExport.js          # writes the brief to disk from the browser
└── public/
    ├── logo-icon.svg, logo-full.svg
    └── starter-kit/            # everything the employer downloads
        ├── folder-instructions.md
        ├── QUICK_START.txt
        ├── candidates_tracker.xlsx
        ├── yogyachayan_schema.sql
        └── scripts/            # 7 .py + _yc_common.py + 7 .bat wrappers
```

---

## Setup

### 1. Supabase

Follow **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)** — create a new project, run
`yogyachayan_schema.sql`, and copy your project URL and anon key.

Use a **new** Supabase project. The schema is employer-shaped (`company_profiles`,
`job_requirements`, `candidate_pipeline`) and shouldn't share a database with a
job-seeker app.

### 2. Environment

```bash
cd yogya-chayan
cp .env.example .env
# paste your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY into .env
```

### 3. Run locally

```bash
npm install
npm run dev          # http://localhost:4174
```

### 4. Build for production

```bash
npm run build        # output in dist/
npm run preview      # serve dist/ locally to check it
```

---

## Deploying to Netlify

**Option A — CLI**

```bash
npm install -g netlify-cli
netlify login
cd yogya-chayan
npm run build
netlify deploy --prod --dir=dist
```

**Option B — Git integration**

1. Push this folder to a Git repo.
2. In Netlify: **Add new site → Import an existing project**.
3. Build settings:
   - **Base directory:** `yogya-chayan`
   - **Build command:** `npm run build`
   - **Publish directory:** `yogya-chayan/dist`
4. **Site settings → Environment variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   These must be set in Netlify, not just in your local `.env` — Vite inlines them
   at build time, so a build without them ships a broken app.
5. Deploy.

**After deploying**, go back to Supabase → **Authentication → URL Configuration** and
add your Netlify URL to *Site URL* and *Redirect URLs* (`https://your-site.netlify.app/**`),
or sign-in redirects will bounce to localhost.

`public/_redirects` already contains the SPA fallback (`/* /index.html 200`), so deep
links and the `#admin` route work on refresh.

---

## The seven scripts

Everything the employer runs locally lives in `public/starter-kit/scripts/`:

| Script | What it does |
|---|---|
| `fetch_company_profile.py` | **Terminal only — needs internet.** Same job as the web app's *Export brief to folder*. Writes `company_profile.md`, `reqs/JOB-XXX.md`, `active_req.json`. |
| `source_candidates.py` | Turns the active role into a search plan → `source_queue.json`. Enforces the daily cap. |
| `score_candidates.py` | Lists who needs a score; `--set CAND-004=82` writes scores back. |
| `shortlist_candidate.py` | `CAND-XXX` → Shortlisted, tints the row blue. |
| `reject_candidate.py` | `CAND-XXX` → Rejected (or `--skipped` for deal-breakers). |
| `pending_outreach.py` | Three buckets: needs a draft / needs your send / awaiting a reply. |
| `sync_candidates.py` | **Terminal only — needs internet.** Same job as the web app's *Refresh from folder*. `--dry-run` to preview. |

`_yc_common.py` holds the shared config loading, tracker I/O, and column map. Each
script also ships a `.bat` twin for double-clicking on Windows.

Dependencies: `pip install supabase openpyxl` (Python 3.8+).

---

## The candidate tracker

`candidates_tracker.xlsx` — sheet `Candidates`, 21 columns, frozen header row:

`Candidate ID` · `Job Req ID` · `Full Name` · `Current Title` · `Location` ·
`Work Mode Preference` · `Profile URL` · `Resume URL` · `Email` · `Phone` ·
`Score` · `Status` · `Source` · `Skills Matched` · `Skills Missing` ·
`Years Experience` · `Outreach Draft` · `Outreach Sent Date` · `Interview Date` ·
`Notes` · `Last Updated`

Status lifecycle:

```
Sourced → Scored → Shortlisted → Outreach Sent → Interview Scheduled → Offer Made → Hired
                       ↓                ↓                  ↓
                    Skipped         Withdrawn          Rejected
```

Rows are never deleted, so a candidate is never sourced or contacted twice for the
same role.

---

## Guardrails

These are enforced in `folder-instructions.md` and repeated in the run prompt:

- **Never send an email automatically.** Drafts only, always.
- **Never fabricate candidate details** — a missing email stays blank rather than
  being guessed from a name-and-domain pattern.
- **Never contact the same candidate twice** for the same role.
- **Never shortlist a deal-breaker candidate**, however well they score.
- **Respect the daily sourcing cap.**
- Record only professional, publicly-posted information. Anything touching protected
  characteristics — age, gender, ethnicity, religion, health, family status — stays
  out of the tracker and out of the score.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| App shows "Missing VITE_SUPABASE_URL" | Create `.env` from `.env.example`, restart `npm run dev` |
| Starter kit downloads without an API token | Run `yogyachayan_schema.sql` in Supabase, then download again |
| Scripts say `no_token_found` / `invalid_token` | Kit came from a different Supabase project — re-download |
| Candidate board empty after a run | `python scripts/sync_candidates.py` (check with `--dry-run` first) |
| Kit ZIP missing script files | Site needs a redeploy — `npm run build && netlify deploy --prod --dir=dist` |
| Sign-in redirects to localhost in production | Add your Netlify URL under Supabase → Auth → URL Configuration |
| Cowork reports Supabase unreachable / 403 | Expected — Cowork sandboxes have no route to Supabase. Use *Export brief to folder* and *Refresh from folder* in the web app, or run the two scripts from a real terminal |
| `Unsupported provider: provider is not enabled` | Google isn't enabled in Supabase — use email + password, or follow SUPABASE_SETUP.md step 5 and set `VITE_ENABLE_GOOGLE_AUTH=true` |
