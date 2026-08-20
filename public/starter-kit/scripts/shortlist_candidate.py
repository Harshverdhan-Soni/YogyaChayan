#!/usr/bin/env python3
"""
shortlist_candidate.py — move one or more candidates to Shortlisted.

A shortlisted candidate is what the outreach step works from: the next Cowork
run drafts a personalised email for every Shortlisted candidate that has no
Outreach Sent Date yet.

Usage (from the project root or the scripts/ folder):
    python scripts/shortlist_candidate.py CAND-004
    python scripts/shortlist_candidate.py CAND-004 CAND-007 CAND-011
    python scripts/shortlist_candidate.py CAND-004 --reason "Ships production RAG at scale"
    python scripts/shortlist_candidate.py                       # interactive

For each candidate it:
    * Status        → "Shortlisted"
    * Notes         → appends "Shortlisted on <today>. <reason>"
    * Last Updated  → today
    * Row colour    → indigo (#E0E7FF)

It refuses to shortlist a candidate whose status is already terminal
(Hired / Rejected / Withdrawn) unless you pass --force.

Dependencies:
    pip install openpyxl
"""

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BAR, COL, TODAY, open_tracker, find_row, tint_row, ROW_COLOURS,
    parse_args_refs, load_active_req,
)

TERMINAL = {"Hired", "Rejected", "Withdrawn"}


def shortlist(ws, ref, reason, force):
    row = find_row(ws, ref)
    if not row:
        return f"{ref}: NOT FOUND in tracker"

    name    = ws.cell(row, COL["Full Name"]).value or "(no name)"
    current = str(ws.cell(row, COL["Status"]).value or "").strip()

    if current in TERMINAL and not force:
        return f"{ref}: {name} — already {current}, left unchanged (use --force to override)"
    if current == "Shortlisted":
        return f"{ref}: {name} — already Shortlisted, no change"

    ws.cell(row, COL["Status"]).value = "Shortlisted"

    note = f"Shortlisted on {TODAY}."
    if reason:
        note += f" {reason}"
    prev = ws.cell(row, COL["Notes"]).value or ""
    ws.cell(row, COL["Notes"]).value = (prev + " | " + note) if prev else note
    ws.cell(row, COL["Last Updated"]).value = TODAY

    tint_row(ws, row, ROW_COLOURS["Shortlisted"])

    score = ws.cell(row, COL["Score"]).value or "—"
    return f"{ref}: {name} ({score}/100)  {current or 'Sourced'} → Shortlisted"


def main():
    refs, opts = parse_args_refs(sys.argv[1:], flags=("--reason",))
    force = "--force" in sys.argv[1:]
    reason = opts.get("reason")

    if not refs:
        try:
            entered = input("Candidate ID to shortlist (e.g. CAND-004): ").strip()
        except EOFError:
            entered = ""
        refs, _ = parse_args_refs([entered])
        if not refs:
            print("No valid Candidate ID given. Nothing changed.")
            return

    wb, ws, path = open_tracker(create_if_missing=False)
    results = [shortlist(ws, ref, reason, force) for ref in refs]
    wb.save(path)

    meta = load_active_req(required=False) or {}
    print(BAR)
    print(f"  YogyaChayan — shortlist  ({path.name})")
    print(BAR)
    for line in results:
        print("  " + line)
    print()
    print("  Next: run the Cowork prompt — Part A drafts outreach for every")
    print("  shortlisted candidate with no outreach sent yet.")
    if meta.get("req_code"):
        print(f"  Then: python scripts/sync_candidates.py   (pushes {meta['req_code']} to the dashboard)")
    print(BAR)


if __name__ == "__main__":
    main()
