#!/usr/bin/env python3
"""
source_candidates.py — turn the active open role into a concrete list of search
queries for Cowork to run.

Reads:
    active_req.json        (written by fetch_company_profile.py)
    company_profile.md     (for sourcing preferences)
    candidates_tracker.xlsx (to report how much headroom is left under the cap)

Writes:
    source_queue.json      the query list Cowork executes

Usage:
    python scripts/source_candidates.py
    python scripts/source_candidates.py --max 40     # override the daily cap
    python scripts/source_candidates.py --quiet      # write the file, print nothing

Dependencies:
    pip install openpyxl
"""

import argparse
import json
import re
import sys
from datetime import date

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from _yc_common import (  # noqa: E402
    BASE, BAR, COL, load_active_req, open_tracker,
)

QUEUE_FILE = BASE / "source_queue.json"

# Site-scoped query templates, one family per channel.
CHANNEL_TEMPLATES = {
    "LinkedIn":       ['site:linkedin.com/in "{title}" {skill} {loc}'],
    "GitHub":         ['site:github.com "{skill}" {loc}',
                       'site:github.com {skill} "{title}"'],
    "Portfolio sites": ['"{title}" "{skill}" portfolio {loc} -site:linkedin.com'],
    "Google Scholar": ['site:scholar.google.com "{skill}"'],
    "Twitter/X":      ['site:x.com "{title}" {skill}'],
    "Company blogs":  ['"{skill}" "{title}" blog {loc}'],
    "Stack Overflow": ['site:stackoverflow.com/users "{skill}"'],
    "ResearchGate":   ['site:researchgate.net "{skill}"'],
}

DEFAULT_CHANNELS = ["LinkedIn", "GitHub"]


def read_prefs_from_md():
    """Pull the sourcing preference lists back out of company_profile.md so this
    script works even if the cloud is unreachable."""
    md = BASE / "company_profile.md"
    if not md.exists():
        return {}, []
    text = md.read_text(encoding="utf-8")

    def section(heading):
        m = re.search(rf"^###\s+{re.escape(heading)}\s*$(.*?)(?=^#{{1,3}}\s|\Z)",
                      text, re.M | re.S)
        if not m:
            return []
        return [ln.strip("- ").strip()
                for ln in m.group(1).splitlines()
                if ln.strip().startswith("-")]

    prefs = {
        "channels":  section("Preferred sources"),
        "locations": section("Preferred candidate locations"),
        "levels":    section("Experience levels wanted"),
    }
    # Strip the "_none…_" placeholders
    for k, v in prefs.items():
        prefs[k] = [x for x in v if not x.startswith("_")]

    company = ""
    m = re.search(r"^-\s+\*\*Name:\*\*\s+(.+)$", text, re.M)
    if m:
        company = m.group(1).strip()
    return prefs, company


def count_sourced_today(ws):
    """How many candidates were already added today (respects the daily cap)."""
    today = date.today().isoformat()
    n = 0
    for r in range(2, ws.max_row + 1):
        val = ws.cell(r, COL["Last Updated"]).value
        status = str(ws.cell(r, COL["Status"]).value or "").strip()
        if status == "Sourced" and str(val or "")[:10] == today:
            n += 1
    return n


def existing_profile_urls(ws):
    urls = set()
    for r in range(2, ws.max_row + 1):
        u = ws.cell(r, COL["Profile URL"]).value
        if u:
            urls.add(str(u).strip().rstrip("/").lower())
    return urls


def main():
    parser = argparse.ArgumentParser(description="Build the candidate search queue for the active open role")
    parser.add_argument("--max", type=int, default=None, help="Override the daily sourcing cap")
    parser.add_argument("--quiet", action="store_true", help="Write source_queue.json without printing it")
    args = parser.parse_args()

    meta = load_active_req()
    req_code  = meta.get("req_code", "JOB-001")
    title     = meta.get("title") or "Engineer"
    must_have = meta.get("must_have_skills") or []
    cap       = args.max or meta.get("daily_source_cap") or 20
    threshold = meta.get("score_threshold", 70)

    prefs, company = read_prefs_from_md()
    channels  = prefs.get("channels")  or DEFAULT_CHANNELS
    locations = prefs.get("locations") or [""]
    levels    = prefs.get("levels")    or []

    wb, ws, tracker = open_tracker()
    already_today = count_sourced_today(ws)
    seen_urls     = existing_profile_urls(ws)
    headroom      = max(0, cap - already_today)

    # Build the query grid: channel × must-have skill × location.
    queries = []
    skills = must_have[:5] or [title]
    for ch in channels:
        for tmpl in CHANNEL_TEMPLATES.get(ch, ['"{title}" "{skill}" {loc}']):
            for skill in skills:
                for loc in locations[:3]:
                    q = tmpl.format(title=title, skill=skill, loc=loc).replace("  ", " ").strip()
                    queries.append({"channel": ch, "query": q, "skill": skill, "location": loc or "any"})

    queue = {
        "req_code":          req_code,
        "role_title":        title,
        "company":           company or meta.get("company_name", ""),
        "score_threshold":   threshold,
        "daily_source_cap":  cap,
        "already_sourced_today": already_today,
        "remaining_today":   headroom,
        "experience_levels": levels,
        "known_profile_urls": sorted(seen_urls),
        "queries":           queries,
        "instructions": [
            f"Run each query. Stop once {headroom} NEW candidates have been added.",
            "Skip any profile whose URL already appears in known_profile_urls.",
            "For each candidate extract: Full Name, Current Title, Location, Profile URL, "
            "Email (only if publicly visible), Skills.",
            "Add every new candidate to the tracker with Status = Sourced and Score = 0.",
            "Never invent an email, phone number, or employment detail.",
        ],
    }
    QUEUE_FILE.write_text(json.dumps(queue, indent=2), encoding="utf-8")

    if args.quiet:
        return

    print(BAR)
    print(f"  YogyaChayan — sourcing queue for {req_code}")
    print(BAR)
    print(f"\n🎯  Role        : {title}")
    print(f"📊  Threshold   : {threshold}+ to shortlist")
    print(f"🔢  Daily cap   : {cap}  (already sourced today: {already_today})")
    print(f"➡️   Headroom    : {headroom} new candidate(s) this run")
    print(f"📇  Known URLs  : {len(seen_urls)} already in the tracker — skip these")
    print(f"🔍  Channels    : {', '.join(channels)}")
    if levels:
        print(f"🎚️   Levels      : {', '.join(levels)}")

    if headroom == 0:
        print("\n⛔  Daily cap already reached. Stop sourcing for today.")
        print(f"    Re-run tomorrow, or raise the cap for {req_code} in the web app.\n")
        return

    print(f"\n📝  {len(queries)} search queries written to source_queue.json:\n")
    for i, q in enumerate(queries, 1):
        print(f"   {i:2d}. [{q['channel']:<15}] {q['query']}")
    print("\n  Run these searches, then add every new candidate to")
    print(f"  {tracker.name} with Status = Sourced.\n")


if __name__ == "__main__":
    main()
