/**
 * coworkPrompt.js — the run prompt employers paste into Claude Cowork.
 * Shared by Onboarding (step 5) and ProfileEditor so there is exactly one copy.
 *
 * Note the loop is deliberately network-free: Cowork sandboxes cannot reach
 * Supabase, so the brief comes from local files the web app exported, and the
 * results go back via the web app's "Refresh from folder". See briefExport.js.
 */

export const YOGYACHAYAN_PROMPT = `Read folder-instructions.md in this folder first, then execute all steps in order.

IMPORTANT — you have no network route to Supabase. Do NOT run fetch_company_profile.py or
sync_candidates.py; they will fail with a 403 that is not an auth problem. Everything you
need is already on disk.

━━━ PART A — DRAFT OUTREACH FOR SHORTLISTED CANDIDATES ━━━

Run: python scripts/pending_outreach.py

For each shortlisted candidate with no outreach sent, draft a personalised Gmail outreach
using Gmail MCP create_draft. Never send — draft only. Update tracker.

Draft ON BEHALF OF THE COMPANY, not as an individual: first person plural ("we", "our team"),
sent from the outreach mailbox, and closed with the sign-off block from the "Outreach identity"
section of company_profile.md exactly as written. Never sign with a personal name.

━━━ PART B — SOURCE AND SCORE NEW CANDIDATES ━━━

1. Read active_req.json and company_profile.md from this folder. They hold the open role,
   the full JD, the score threshold, the daily cap and the deal-breakers.
   If either file is missing, stop and ask me to click "Export brief to folder" on the
   Candidate Board in the YogyaChayan web app.
2. Run python scripts/source_candidates.py. Use the search queries to find candidates on
   LinkedIn, GitHub, Google Scholar, portfolio sites, and professional directories.
   Extract name, title, location, profile URL, email, skills for each.
3. Score each new candidate 0–100 against the JD. Note matched and missing skills.
   Record them: python scripts/score_candidates.py --set CAND-XXX=NN
4. Filter deal-breakers → python scripts/reject_candidate.py CAND-XXX --skipped
5. Shortlist all candidates at/above threshold → python scripts/shortlist_candidate.py CAND-XXX
6. Run python scripts/pending_outreach.py. Show the full list of candidates awaiting outreach.

━━━ FINAL SUMMARY ━━━

Show: total sourced today | shortlisted | skipped | outreach drafts created.
List every shortlisted candidate with score, profile URL, and draft status.
End by reminding me to click "Refresh from folder" in the web app to sync the dashboard.

GUARDRAILS: Never auto-send emails — drafts only. Outreach is from the company, never a
named individual. Never fabricate candidate info.
Never contact the same candidate twice. Respect daily sourcing cap. Drafts need employer review before sending.`;

export const YOGYACHAYAN_QUICK_PROMPT = "Run the full candidate sourcing loop.";
