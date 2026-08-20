#!/usr/bin/env python3
"""
sync_candidates.py — push every tracker row up to the candidate_pipeline table
so the YogyaChayan web dashboard reflects the local state.

Rows are upserted by (user_id, candidate_ref, profile_name), so re-running is
safe and idempotent.

Usage:
    python scripts/sync_candidates.py                # uses active_req.json
    python scripts/sync_candidates.py --dry-run      # preview, write nothing
    python scripts/sync_candidates.py --profile Main # override company profile

Dependencies:
    pip install supabase openpyxl
"""

import argparse
import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BAR, load_config, get_client, load_active_req, open_tracker,
    read_rows, as_list, as_date,
)


def normalise(row, profile_name, default_req):
    """Map one tracker row onto the candidate_pipeline schema."""
    def s(*keys):
        for k in keys:
            v = row.get(k)
            if v is not None and str(v).strip():
                return str(v).strip()
        return None

    def n(*keys):
        v = s(*keys)
        if v is None:
            return 0
        try:
            return int(float(v))
        except Exception:
            return 0

    ref  = s("Candidate ID", "CandidateID", "ID")
    name = s("Full Name", "Name")
    if not ref and not name:
        return None
    if not ref:
        ref = "CAND-" + name.replace(" ", "_")[:20]

    return {
        "profile_name":     profile_name,
        "candidate_ref":    ref,
        "job_req_id":       s("Job Req ID", "JobReqID") or default_req,
        "full_name":        name,
        "current_title":    s("Current Title", "Title"),
        "location":         s("Location"),
        "work_mode":        s("Work Mode Preference", "Work Mode"),
        "profile_url":      s("Profile URL", "LinkedIn", "URL"),
        "resume_url":       s("Resume URL", "CV URL"),
        "email":            s("Email"),
        "phone":            s("Phone"),
        "score":            n("Score"),
        "status":           s("Status") or "Sourced",
        "notes":            s("Notes"),
        "skills_matched":   as_list(row.get("Skills Matched")),
        "skills_missing":   as_list(row.get("Skills Missing")),
        "years_experience": s("Years Experience", "Experience"),
        # The tracker carries a Y/N flag, not the email body — the body itself
        # lives in the employer's Gmail Drafts and is never stored locally.
        "has_draft":        str(s("Outreach Draft") or "").upper() in ("Y", "YES", "TRUE", "1"),
        "outreach_sent_date": as_date(row.get("Outreach Sent Date")),
        "interview_date":     as_date(row.get("Interview Date")),
        "raw_data": {k: str(v) for k, v in row.items() if v not in (None, "")},
    }


def main():
    parser = argparse.ArgumentParser(description="Sync the local candidate tracker to Supabase")
    parser.add_argument("--dry-run", action="store_true", help="Preview rows without writing to Supabase")
    parser.add_argument("--profile", "-p", default=None, help="Company profile name override")
    args = parser.parse_args()

    print(BAR)
    print("  YogyaChayan — sync tracker → Supabase")
    print(BAR)

    cfg    = load_config()
    meta   = load_active_req()
    wb, ws, path = open_tracker(create_if_missing=False)

    profile_name = args.profile or meta.get("profile_name") or "Main"
    default_req  = meta.get("req_code")

    print(f"\n🏢  Company profile : {profile_name}")
    print(f"🎯  Active role     : {default_req} — {meta.get('title')}")
    print(f"📄  Tracker         : {path.name}")

    records, skipped = [], 0
    for _, row in read_rows(ws):
        rec = normalise(row, profile_name, default_req)
        if rec:
            records.append(rec)
        else:
            skipped += 1

    if not records:
        print(f"\n⚠️  No syncable rows ({skipped} skipped — missing both ID and name).")
        print("    Nothing to do.\n")
        return

    by_status = {}
    for r in records:
        by_status[r["status"]] = by_status.get(r["status"], 0) + 1

    print(f"\n📊  {len(records)} row(s) ready" + (f"  ({skipped} skipped)" if skipped else ""))
    for st in sorted(by_status, key=lambda k: -by_status[k]):
        print(f"      {by_status[st]:4d}  {st}")

    if args.dry_run:
        print("\n[DRY RUN] Nothing written. First 5 rows:\n")
        for r in records[:5]:
            print(f"  • {r['candidate_ref']:<12} {str(r['full_name'])[:24]:<24} "
                  f"{r['score']:>3}  {r['status']}")
        if len(records) > 5:
            print(f"  … and {len(records) - 5} more")
        print(f"\n  Target: {cfg['supabase_url']}  (table candidate_pipeline)\n")
        return

    client = get_client(cfg)
    print(f"\n⬆️   Uploading to {cfg['supabase_url']} …")
    try:
        res = client.rpc("cli_sync_candidates", {
            "p_user_id": cfg["user_id"],
            "p_token":   cfg["api_token"],
            "p_rows":    records,
        }).execute()
        count = res.data if isinstance(res.data, int) else len(records)
        print(f"✅  {count} candidate(s) synced. The YogyaChayan dashboard is up to date.\n")
    except Exception as e:
        print(f"❌  Sync failed: {e}")
        print("    • Token rejected? Re-download the starter kit from the web app.")
        print("    • Function missing? Run yogyachayan_schema.sql in the SQL Editor.")
        sys.exit(1)


if __name__ == "__main__":
    main()
