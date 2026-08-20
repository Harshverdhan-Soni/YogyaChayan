#!/usr/bin/env python3
"""
pending_outreach.py — who is waiting to be contacted.

YogyaChayan never sends email itself. Candidates sit Shortlisted until an outreach
draft is written and the employer sends it. This lists what is outstanding:

  1. Shortlisted, no draft yet          → Cowork should draft an email now
  2. Draft written, not sent yet        → the employer needs to review and send
  3. Outreach sent, awaiting a reply    → follow-up candidates (7+ days silent)

Usage:
    python scripts/pending_outreach.py           # recent sent shown = 6
    python scripts/pending_outreach.py --all     # list everything
    python scripts/pending_outreach.py --json    # machine-readable, for Cowork

Dependencies:
    pip install openpyxl
"""

import argparse
import json
import sys
from datetime import date, datetime, timedelta

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BAR, COL, open_tracker, load_active_req,
)

RECENT_N = 6
FOLLOW_UP_DAYS = 7


def collect(ws):
    need_draft, need_send, awaiting_reply = [], [], []
    for r in range(2, ws.max_row + 1):
        ref = ws.cell(r, COL["Candidate ID"]).value
        if not ref:
            continue
        status = str(ws.cell(r, COL["Status"]).value or "").strip()
        draft  = str(ws.cell(r, COL["Outreach Draft"]).value or "").strip().upper()
        sent   = ws.cell(r, COL["Outreach Sent Date"]).value

        entry = {
            "ref":      str(ref).strip(),
            "name":     ws.cell(r, COL["Full Name"]).value or "",
            "title":    ws.cell(r, COL["Current Title"]).value or "",
            "email":    ws.cell(r, COL["Email"]).value or "",
            "url":      ws.cell(r, COL["Profile URL"]).value or "",
            "score":    ws.cell(r, COL["Score"]).value or 0,
            "job_req":  ws.cell(r, COL["Job Req ID"]).value or "",
            "sent_date": str(sent)[:10] if sent else "",
        }

        if status == "Shortlisted" and not sent:
            (need_send if draft in ("Y", "YES", "TRUE", "1") else need_draft).append(entry)
        elif status == "Outreach Sent" and sent:
            try:
                d = datetime.fromisoformat(str(sent)[:10]).date()
                entry["days_since"] = (date.today() - d).days
            except Exception:
                entry["days_since"] = None
            awaiting_reply.append(entry)

    need_draft.sort(key=lambda e: -(int(e["score"]) if str(e["score"]).isdigit() else 0))
    need_send.sort(key=lambda e: -(int(e["score"]) if str(e["score"]).isdigit() else 0))
    return need_draft, need_send, awaiting_reply


def line(e):
    bits = f"     [{e['ref']}] {e['name']}"
    if e["score"]:
        bits += f"  ({e['score']}/100)"
    if e["title"]:
        bits += f"  — {e['title']}"
    return bits


def main():
    parser = argparse.ArgumentParser(description="List candidates awaiting outreach")
    parser.add_argument("--all", action="store_true", help="List every sent candidate too")
    parser.add_argument("--json", action="store_true", help="Emit JSON for Cowork to consume")
    args = parser.parse_args()

    meta = load_active_req(required=False) or {}
    wb, ws, path = open_tracker(create_if_missing=False)
    need_draft, need_send, awaiting = collect(ws)

    if args.json:
        print(json.dumps({
            "req_code":        meta.get("req_code"),
            "company":         meta.get("company_name"),
            "role_title":      meta.get("title"),
            "needs_draft":     need_draft,
            "needs_send":      need_send,
            "awaiting_reply":  awaiting,
            "follow_up_due":   [e for e in awaiting
                                if e.get("days_since") is not None and e["days_since"] >= FOLLOW_UP_DAYS],
        }, indent=2, default=str))
        return

    if not need_draft and not need_send and not awaiting:
        print("No candidates awaiting outreach. Shortlist someone first:")
        print("    python scripts/shortlist_candidate.py CAND-XXX")
        return

    print(BAR)
    print("  OUTREACH STATUS — YogyaChayan never sends email for you.")
    if meta.get("req_code"):
        print(f"  Role: {meta.get('req_code')} — {meta.get('title')}  @ {meta.get('company_name', '')}")
    print(BAR)

    if need_draft:
        print()
        print(f">> SHORTLISTED, NO DRAFT YET ({len(need_draft)}) — draft outreach for these now:")
        for e in need_draft:
            print(line(e))
            if e["email"]:
                print(f"          ✉  {e['email']}")
            elif e["url"]:
                print(f"          🔗 {e['url']}  (no email — use the platform's messaging)")

    if need_send:
        print()
        print(f">> DRAFT READY, AWAITING YOUR SEND ({len(need_send)}):")
        for e in need_send:
            print(line(e))
        print()
        print("     Open Gmail → Drafts, review each one, and send it yourself.")
        print("     Then record it:  python scripts/pending_outreach.py --json")
        print("     (or flip Status to 'Outreach Sent' and fill Outreach Sent Date in the tracker)")

    if awaiting:
        due = [e for e in awaiting if e.get("days_since") is not None and e["days_since"] >= FOLLOW_UP_DAYS]
        shown = awaiting if args.all else awaiting[-RECENT_N:]
        tail = "" if args.all else f", showing latest {len(shown)}"
        print()
        print(f">> OUTREACH SENT, AWAITING REPLY ({len(awaiting)} total{tail}):")
        for e in shown:
            age = f"  · {e['days_since']}d ago" if e.get("days_since") is not None else ""
            print(line(e) + age)
        extra = len(awaiting) - len(shown)
        if not args.all and extra > 0:
            print(f"     … and {extra} more — run with --all to list them.")
        if due:
            print()
            print(f"     ⏰ {len(due)} candidate(s) silent for {FOLLOW_UP_DAYS}+ days — consider a follow-up.")

    print()
    print("-" * 60)
    print("  Reminder: review Gmail Drafts and send outreach yourself.")
    print("  YogyaChayan drafts, you decide.")
    print(BAR)


if __name__ == "__main__":
    main()
