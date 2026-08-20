#!/usr/bin/env python3
"""
score_candidates.py — score every unscored candidate against the active JD.

Two modes:

  1. Report mode (default) — lists the candidates awaiting a score and prints
     the JD context Cowork needs to score them. Claude reads this, judges each
     candidate, then writes the scores back with --set.

  2. Write mode — record the scores Claude produced:
       python scripts/score_candidates.py --set CAND-004=82 CAND-005=64
       python scripts/score_candidates.py --set CAND-004=82 --note "Strong RAG background"

A candidate is "awaiting a score" when Status = Sourced and Score is 0/blank.

Scoring bands (kept in sync with folder-instructions.md):
    90–100  Exceptional — all must-haves plus most nice-to-haves
    70–89   Strong      — all must-haves met
    50–69   Partial     — most must-haves met
    0–49    Weak        — do not shortlist

Dependencies:
    pip install openpyxl
"""

import argparse
import re
import sys

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BASE, BAR, COL, TODAY, load_active_req, open_tracker, find_row,
    tint_row, ROW_COLOURS, as_list,
)


def pending(ws):
    """Rows with Status = Sourced and no score yet."""
    out = []
    for r in range(2, ws.max_row + 1):
        ref = ws.cell(r, COL["Candidate ID"]).value
        if not ref:
            continue
        status = str(ws.cell(r, COL["Status"]).value or "").strip()
        score  = ws.cell(r, COL["Score"]).value
        try:
            score_n = int(float(score)) if score not in (None, "") else 0
        except Exception:
            score_n = 0
        if status == "Sourced" and score_n == 0:
            out.append((r, {
                "ref":      str(ref).strip(),
                "name":     ws.cell(r, COL["Full Name"]).value or "",
                "title":    ws.cell(r, COL["Current Title"]).value or "",
                "location": ws.cell(r, COL["Location"]).value or "",
                "url":      ws.cell(r, COL["Profile URL"]).value or "",
                "matched":  as_list(ws.cell(r, COL["Skills Matched"]).value),
                "missing":  as_list(ws.cell(r, COL["Skills Missing"]).value),
                "years":    ws.cell(r, COL["Years Experience"]).value or "",
                "notes":    ws.cell(r, COL["Notes"]).value or "",
            }))
    return out


def band(score):
    if score >= 90: return "Exceptional match"
    if score >= 70: return "Strong match"
    if score >= 50: return "Partial match"
    return "Weak match"


def apply_scores(ws, assignments, note, threshold):
    """assignments: list of (CAND-XXX, int). Returns a list of result lines."""
    results = []
    for ref, score in assignments:
        row = find_row(ws, ref)
        if not row:
            results.append(f"{ref}: NOT FOUND in tracker")
            continue
        ws.cell(row, COL["Score"]).value  = score
        ws.cell(row, COL["Status"]).value = "Scored"
        rationale = f"Scored {score}/100 on {TODAY} — {band(score)}."
        if note:
            rationale += f" {note}"
        prev = ws.cell(row, COL["Notes"]).value or ""
        ws.cell(row, COL["Notes"]).value = (prev + " | " + rationale) if prev else rationale
        ws.cell(row, COL["Last Updated"]).value = TODAY
        name = ws.cell(row, COL["Full Name"]).value or ""
        flag = "  ✅ at/above threshold" if score >= threshold else "  — below threshold"
        results.append(f"{ref}: {name} → {score}/100 ({band(score)}){flag}")
    return results


def main():
    parser = argparse.ArgumentParser(description="Score sourced candidates against the active JD")
    parser.add_argument("--set", nargs="+", metavar="CAND-XXX=SCORE", default=None,
                        help="Write scores back, e.g. --set CAND-004=82 CAND-005=64")
    parser.add_argument("--note", default=None, help="One-line rationale appended to Notes")
    parser.add_argument("--all", action="store_true", help="List every pending candidate (default: first 25)")
    args = parser.parse_args()

    meta      = load_active_req()
    req_code  = meta.get("req_code", "JOB-001")
    threshold = meta.get("score_threshold", 70)
    must_have = meta.get("must_have_skills") or []
    breakers  = meta.get("deal_breakers") or []

    wb, ws, path = open_tracker()

    # ── Write mode ────────────────────────────────────────────────────────────
    if args.set:
        assignments = []
        for token in args.set:
            m = re.match(r"(?i)^(cand-?\d+)\s*=\s*(\d{1,3})$", token.strip())
            if not m:
                print(f"⚠️  Skipping malformed argument: {token}  (expected CAND-004=82)")
                continue
            ref = re.sub(r"(?i)^cand-?(\d+)$", lambda x: f"CAND-{int(x.group(1)):03d}", m.group(1))
            assignments.append((ref, max(0, min(100, int(m.group(2))))))

        if not assignments:
            print("Nothing to write. Use: --set CAND-004=82 CAND-005=64")
            return

        results = apply_scores(ws, assignments, args.note, threshold)
        wb.save(path)
        print(BAR)
        print(f"  YogyaChayan — scores written to {path.name}")
        print(BAR)
        for line in results:
            print("  " + line)
        print(f"\n  Next: shortlist everyone at {threshold}+ →")
        print("        python scripts/shortlist_candidate.py CAND-XXX\n")
        return

    # ── Report mode ───────────────────────────────────────────────────────────
    rows = pending(ws)

    print(BAR)
    print(f"  YogyaChayan — candidates awaiting a score ({req_code})")
    print(BAR)
    print(f"\n🎯  Role      : {meta.get('title')}")
    print(f"📊  Threshold : {threshold}+ to shortlist")
    print(f"📄  JD context: {meta.get('role_file') or 'company_profile.md'}")
    if must_have:
        print(f"✅  Must-haves: {', '.join(must_have)}")
    if breakers:
        print(f"⛔  Deal-breakers: {', '.join(breakers)}")

    if not rows:
        print("\n  Nothing to score — every sourced candidate already has a score.\n")
        return

    shown = rows if args.all else rows[:25]
    print(f"\n  {len(rows)} candidate(s) awaiting a score"
          f"{'' if args.all or len(rows) <= 25 else f', showing first {len(shown)}'}:\n")

    for _, c in shown:
        print(f"  [{c['ref']}] {c['name']}")
        print(f"        {c['title'] or '—'}  ·  {c['location'] or '—'}"
              f"{('  ·  ' + str(c['years']) + ' yrs') if c['years'] else ''}")
        if c["url"]:
            print(f"        {c['url']}")
        if c["matched"]:
            print(f"        matched : {', '.join(c['matched'])}")
        if c["missing"]:
            print(f"        missing : {', '.join(c['missing'])}")
        print()

    if not args.all and len(rows) > len(shown):
        print(f"  … and {len(rows) - len(shown)} more — run with --all to list them.\n")

    print("─" * 60)
    print("  Score each candidate 0–100 against the JD, then write them back:")
    print("      python scripts/score_candidates.py --set CAND-004=82 CAND-005=64")
    print("  Bands: 90+ exceptional · 70–89 strong · 50–69 partial · <50 weak")
    print("  Any candidate hitting a deal-breaker → reject_candidate.py instead.")
    print(BAR)


if __name__ == "__main__":
    main()
