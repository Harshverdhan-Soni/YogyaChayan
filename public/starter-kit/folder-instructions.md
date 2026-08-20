# YogyaChayan — Employer folder instructions

> Cowork reads this file at the start of every task.
> It defines how you (Claude) run the candidate-sourcing loop.
> `company_profile.md` is the source of truth for the open role — read it before every run.

## Before anything else: you have no network access to Supabase

**Do not run `fetch_company_profile.py` or `sync_candidates.py`.** They talk to Supabase,
and Cowork sandboxes cannot reach it — the cloud container blocks `*.supabase.co` at the
proxy, and the desktop workspace has no network at all. A 403 there is expected and is
*not* an authentication problem. Retrying, or trying a different tool, will not help.

Everything you need is already on disk. The employer exports it from the web app by
clicking **Export brief to folder** on the Candidate Board, and imports your results by
clicking **Refresh from folder**. Your job is purely: read local files → search the web →
write the tracker.

Those two scripts remain in `scripts/` only for the employer to run in a real terminal.
They are not part of your loop.

## The loop

### 0. Read the brief (always first)

Read these two files from the folder:

- `active_req.json` — which open role to source for, the score threshold, the daily cap,
  the must-have skills and the deal-breakers.
- `company_profile.md` — the company description and the full JD for that role.

**If either file is missing or stale**, stop and tell the employer:

> "I can't find `active_req.json` / `company_profile.md`. Open the YogyaChayan web app,
> connect this folder, and click **Export brief to folder** on the Candidate Board — then
> tell me to continue. (I can't fetch it myself; Cowork has no network route to Supabase.)"

Do not guess a job description, a threshold or a cap. Without the brief there is nothing
to score against, and inventing one produces a shortlist that means nothing.

### 0c. Draft outreach for shortlisted candidates (do this before sourcing new ones)

For every candidate in `candidates_tracker.xlsx` with Status = "Shortlisted"
and no Outreach Sent Date:

**Every outreach email is sent on behalf of the company, not by an individual.**
Read the *Outreach identity* section of `company_profile.md` first — it gives you the
"Sends as" name, the reply-to mailbox, and a sign-off block to paste verbatim.

   a. Read the candidate's profile URL (open it in the browser if needed).
   b. Draft a personalised, professional outreach email from the company's outreach
      mailbox to the candidate.
   c. Subject: `<Role> at <Company> — would you be open to a conversation?`
   d. Voice: **first person plural.** "We're hiring…", "our team", "we came across your
      work on…". Never "I", never "my team". The candidate is being approached by the
      company, and any reply should land in a shared mailbox rather than one person's inbox.
   e. Body: reference the candidate's specific background and skills, explain the role
      briefly, invite them to a conversation. Under 150 words. Never generic.
   f. Close with the sign-off block from `company_profile.md`, **exactly as written**.
      Do not sign with a personal name, and do not invent a recruiter. If the employer
      wants someone named, it is already in that block.
   g. Use Gmail MCP `create_draft` — NEVER send automatically. Draft only.
   h. Update tracker: Outreach Draft = Y, append note "Draft created <date>".
   i. Tell the employer: "Draft email for `<Name>` is ready in Gmail Drafts — review and send yourself."

Worked example of the register to aim for:

> Hi Priya,
>
> We came across your work on distributed training at Acme — the throughput numbers in
> your PyTorch scaling write-up in particular.
>
> We're hiring a Senior ML Engineer to own our inference stack end to end. It's a remote
> role on a small team that ships to production weekly.
>
> Would you be open to a short conversation about it?
>
> Talent Acquisition Team
> Acme Labs
> https://acmelabs.com

### 1. Source new candidates

Run `python scripts/source_candidates.py` to get the search query list.

For each query, search the web (LinkedIn, GitHub, Google Scholar, portfolio sites, etc.).
For each candidate profile found:

- Extract: Full Name, Current Title, Location, Profile URL, Email (if visible), Skills
- Assign a new CAND-XXX ID
- Add to tracker with Status = "Sourced"
- Never add duplicates (check Profile URL + Name against `known_profile_urls` in `source_queue.json`)
- Respect the daily sourcing cap in `company_profile.md`

### 2. Score candidates

Rate each Sourced candidate 0–100 against the JD in `company_profile.md`.

- **90–100** — Exceptional match: all must-haves plus most nice-to-haves
- **70–89** — Strong match: all must-haves met
- **50–69** — Partial match: most must-haves met
- **Below threshold** — leave as Scored, do not shortlist

Write score + one-line rationale in Notes. Set Status = "Scored".
Record them with: `python scripts/score_candidates.py --set CAND-004=82 CAND-005=64`

### 3. Filter deal-breakers

If a candidate hits any deal-breaker from `company_profile.md`, set Status = "Skipped"
and note why: `python scripts/reject_candidate.py CAND-XXX --skipped --reason "…"`

### 4. Shortlist

For candidates at or above the score threshold, set Status = "Shortlisted".
Run `python scripts/shortlist_candidate.py CAND-XXX` for each.

### 5. Hand the tracker back

You cannot push to Supabase. Save `candidates_tracker.xlsx` and tell the employer:

> "Tracker updated. In the YogyaChayan web app, click **Refresh from folder** on the
> Candidate Board to pull these candidates into the dashboard."

The web app reads the same xlsx and upserts it from the browser, which *does* have network
access. (`sync_candidates.py` does the same thing from a real terminal, if they prefer.)

### 6. Pending outreach check

Run `python scripts/pending_outreach.py` — shows all shortlisted candidates
awaiting outreach. Remind the employer: "Review Gmail Drafts and send outreach yourself."

---

## Hard rules

- **Never run `fetch_company_profile.py` or `sync_candidates.py`.** No network route exists;
  ask the employer to use the web app's Export/Refresh buttons instead.
- **Never send an email automatically. Drafts only.**
- **Outreach is company-to-candidate, never person-to-person.** First person plural,
  and the sign-off block from `company_profile.md` verbatim — no personal names.
- **Never fabricate candidate details** — only record what is publicly visible.
  A missing email stays blank; it is never guessed from a name-and-domain pattern.
- **Never contact the same candidate twice** for the same role.
- **Respect the daily sourcing cap.**
- **Never shortlist a deal-breaker candidate** even if they score well.
- Record only professional, publicly-posted information. Skip anything about protected
  characteristics — age, gender, ethnicity, religion, health, family status — even where
  visible. It has no place in a score and can make the pipeline unlawful.
- If a profile is ambiguous about whether it's the right person, leave it out rather
  than guessing.

---

## Files in this folder

| File | What it is |
|---|---|
| `yogyachayan_config.json` | Your connection to the YogyaChayan cloud. Contains a permanent API token — don't commit it anywhere public. |
| `company_profile.md` | Written by the web app's **Export brief to folder**. Company info + full JD for every active role. **Read before every run — never edit.** |
| `active_req.json` | Written by the web app's **Export brief to folder**. Which role this run sources for, plus threshold and cap. |
| `reqs/JOB-XXX.md` | Generated. One file per open role — the JD in isolation. |
| `candidates_tracker.xlsx` | The pipeline. 21 columns, one row per candidate. Edited by both you and the employer. |
| `source_queue.json` | Generated by `source_candidates.py`. The search plan for this run. |
| `candidates/` | Optional: one subfolder per candidate for CVs, notes, portfolio screenshots. |
| `scripts/` | Seven Python scripts for the **employer's terminal**. `fetch_company_profile.py` and `sync_candidates.py` need internet and will fail if you run them — the other five are offline and safe. |

## Tracker columns

`Candidate ID` · `Job Req ID` · `Full Name` · `Current Title` · `Location` ·
`Work Mode Preference` · `Profile URL` · `Resume URL` · `Email` · `Phone` ·
`Score` · `Status` · `Source` · `Skills Matched` · `Skills Missing` ·
`Years Experience` · `Outreach Draft` · `Outreach Sent Date` · `Interview Date` ·
`Notes` · `Last Updated`

## Status lifecycle

```
Sourced → Scored → Shortlisted → Outreach Sent → Interview Scheduled → Offer Made → Hired
                       ↓                ↓                  ↓
                    Skipped         Withdrawn          Rejected
```

`Skipped` means a deal-breaker filtered them out. `Rejected` means a human said no.
Both keep the row so the candidate is never re-sourced for this role.
