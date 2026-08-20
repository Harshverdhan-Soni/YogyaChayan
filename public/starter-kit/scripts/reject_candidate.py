#!/usr/bin/env python3
"""
reject_candidate.py — mark one or more candidates Rejected (or Skipped).

The row is never deleted — it stays in the tracker so the same candidate is
never re-sourced for this role. Use --skipped for deal-breaker filtering, which
is semantically different from "we looked and said no".

Usage:
    python scripts/reject_candidate.py CAND-004
    python scripts/reject_candidate.py CAND-004 --reason "No production ML experience"
    python scripts/reject_candidate.py CAND-004 CAND-009 --reason "Below threshold"
    python scripts/reject_candidate.py CAND-012 --skipped --reason "Deal-breaker: requires sponsorship"
    python scripts/reject_candidate.py                       # interactive

For each candidate it:
    * Status        → "Rejected"  (or "Skipped" with --skipped)
    * Notes         → appends "Rejected on <today>. <reason>"
    * Last Updated  → today
    * Row colour    → rose (#FFE4E6) / grey (#E5E7EB) for skipped

Dependencies:
    pip install openpyxl
"""

import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BAR, COL, TODAY, open_tracker, find_row, tint_row, ROW_COLOURS,
    parse_args_refs,
)


def reject(ws, ref, reason, status):
    row = find_row(ws, ref)
    if not row:
        return f"{ref}: NOT FOUND in tracker"

    name    = ws.cell(row, COL["Full Name"]).value or "(no name)"
    current = str(ws.cell(row, COL["Status"]).value or "").strip()

    if current == "Hired":
        return f"{ref}: {name} — already Hired, left unchanged"

    ws.cell(row, COL["Status"]).value = status

    verb = "Skipped" if status == "Skipped" else "Rejected"
    note = f"{verb} on {TODAY}."
    if reason:
        note += f" {reason}"
    prev = ws.cell(row, COL["Notes"]).value or ""
    ws.cell(row, COL["Notes"]).value = (prev + " | " + note) if prev else note
    ws.cell(row, COL["Last Updated"]).value = TODAY

    tint_row(ws, row, ROW_COLOURS[status])

    return f"{ref}: {name}  {current or 'Sourced'} → {status}" + (f"  ({reason})" if reason else "")


def main():
    argv = sys.argv[1:]
    refs, opts = parse_args_refs(argv, flags=("--reason",))
    status = "Skipped" if "--skipped" in argv else "Rejected"
    reason = opts.get("reason")

    if not refs:
        try:
            entered = input(f"Candidate ID to mark {status.lower()} (e.g. CAND-004): ").strip()
        except EOFError:
            entered = ""
        refs, _ = parse_args_refs([entered])
        if not refs:
            print("No valid Candidate ID given. Nothing changed.")
            return

    wb, ws, path = open_tracker(create_if_missing=False)
    results = [reject(ws, ref, reason, status) for ref in refs]
    wb.save(path)

    print(BAR)
    print(f"  YogyaChayan — {status.lower()}  ({path.name})")
    print(BAR)
    for line in results:
        print("  " + line)
    print()
    print("  Rows are kept so these candidates are never re-sourced for this role.")
    print("  Next: python scripts/sync_candidates.py to update the dashboard.")
    print(BAR)


if __name__ == "__main__":
    main()
