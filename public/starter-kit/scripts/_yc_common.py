#!/usr/bin/env python3
"""
_yc_common.py — shared helpers for every YogyaChayan script.

Nothing here talks to the network except get_client(); the tracker helpers are
pure openpyxl so they work offline.

Dependencies:
    pip install supabase openpyxl
"""

import json
import pathlib
import sys
from datetime import date, datetime

BASE = pathlib.Path(__file__).parent.parent
CONFIG_FILE     = BASE / "yogyachayan_config.json"
ACTIVE_REQ_FILE = BASE / "active_req.json"

BAR = "═" * 60

# Canonical tracker columns, in order. Index = column number - 1.
COLUMNS = [
    "Candidate ID",            # 1
    "Job Req ID",              # 2
    "Full Name",               # 3
    "Current Title",           # 4
    "Location",                # 5
    "Work Mode Preference",    # 6
    "Profile URL",             # 7
    "Resume URL",              # 8
    "Email",                   # 9
    "Phone",                   # 10
    "Score",                   # 11
    "Status",                  # 12
    "Source",                  # 13
    "Skills Matched",          # 14
    "Skills Missing",          # 15
    "Years Experience",        # 16
    "Outreach Draft",          # 17
    "Outreach Sent Date",      # 18
    "Interview Date",          # 19
    "Notes",                   # 20
    "Last Updated",            # 21
]

COL = {name: i + 1 for i, name in enumerate(COLUMNS)}

STATUSES = [
    "Sourced", "Scored", "Shortlisted", "Outreach Sent", "Interview Scheduled",
    "Offer Made", "Hired", "Rejected", "Withdrawn", "Skipped",
]

TODAY = date.today().isoformat()


# ── Config ────────────────────────────────────────────────────────────────────

def load_config():
    if not CONFIG_FILE.exists():
        print("❌  yogyachayan_config.json not found.")
        print(f"    Expected location: {CONFIG_FILE}")
        print("    Download it from the YogyaChayan web app → Company & Roles → Cowork Desktop Setup.")
        sys.exit(1)
    with CONFIG_FILE.open(encoding="utf-8") as f:
        cfg = json.load(f)
    for key in ("supabase_url", "supabase_key", "user_id", "api_token"):
        if not cfg.get(key):
            print(f"❌  Missing '{key}' in yogyachayan_config.json")
            print("    Re-download the starter kit from the YogyaChayan web app.")
            sys.exit(1)
    return cfg


def get_client(cfg):
    """Anon Supabase client. All privileged reads/writes go through RPCs that
    check the permanent api_token, so no session is needed."""
    try:
        from supabase import create_client
    except ImportError:
        print("❌  supabase package not installed.  Run: pip install supabase")
        sys.exit(1)
    return create_client(cfg["supabase_url"], cfg["supabase_key"])


# ── Active requisition ────────────────────────────────────────────────────────

def load_active_req(required=True):
    if not ACTIVE_REQ_FILE.exists():
        if not required:
            return None
        print("❌  active_req.json not found.")
        print("    Run: python scripts/fetch_company_profile.py")
        sys.exit(1)
    with ACTIVE_REQ_FILE.open(encoding="utf-8") as f:
        return json.load(f)


def tracker_path():
    """Tracker file the active requisition points at, defaulting sensibly."""
    meta = load_active_req(required=False)
    name = (meta or {}).get("tracker_file") or "candidates_tracker.xlsx"
    return BASE / name


# ── Tracker I/O ───────────────────────────────────────────────────────────────

def _styles():
    from openpyxl.styles import PatternFill, Font, Alignment
    return PatternFill, Font, Alignment


def create_tracker(path):
    """Create an empty, fully formatted candidates_tracker.xlsx."""
    from openpyxl import Workbook
    PatternFill, Font, Alignment = _styles()

    wb = Workbook()
    ws = wb.active
    ws.title = "Candidates"

    header_fill = PatternFill("solid", fgColor="4F46E5")   # indigo-600
    header_font = Font(bold=True, color="FFFFFF", size=11)
    center = Alignment(horizontal="center", vertical="center", wrap_text=True)

    widths = {
        "Candidate ID": 16, "Job Req ID": 14, "Full Name": 26, "Current Title": 30,
        "Location": 24, "Work Mode Preference": 22, "Profile URL": 40, "Resume URL": 34,
        "Email": 30, "Phone": 20, "Score": 9, "Status": 20, "Source": 18,
        "Skills Matched": 40, "Skills Missing": 34, "Years Experience": 18,
        "Outreach Draft": 16, "Outreach Sent Date": 20, "Interview Date": 18,
        "Notes": 50, "Last Updated": 18,
    }

    for i, name in enumerate(COLUMNS, start=1):
        cell = ws.cell(1, i, name)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center
        ws.column_dimensions[cell.column_letter].width = widths.get(name, 20)

    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{ws.cell(1, len(COLUMNS)).column_letter}1"

    wb.save(path)
    return path


def open_tracker(path=None, create_if_missing=True):
    """Return (workbook, worksheet) for the candidates tracker."""
    from openpyxl import load_workbook
    path = pathlib.Path(path or tracker_path())
    if not path.exists():
        if not create_if_missing:
            print(f"❌  Tracker not found: {path.name}")
            sys.exit(1)
        print(f"ℹ️   {path.name} not found — creating a fresh one.")
        create_tracker(path)
    wb = load_workbook(path)
    ws = wb["Candidates"] if "Candidates" in wb.sheetnames else wb.active
    return wb, ws, path


def read_rows(ws):
    """Yield (row_number, dict) for every non-empty data row."""
    headers = [str(c.value).strip() if c.value else "" for c in ws[1]]
    for r in range(2, ws.max_row + 1):
        values = [ws.cell(r, c).value for c in range(1, len(headers) + 1)]
        if not any(v not in (None, "") for v in values):
            continue
        yield r, dict(zip(headers, values))


def find_row(ws, candidate_ref):
    """Row number for a CAND-XXX id, or None."""
    want = str(candidate_ref).strip().upper()
    for r in range(2, ws.max_row + 1):
        val = ws.cell(r, COL["Candidate ID"]).value
        if val and str(val).strip().upper() == want:
            return r
    return None


def next_candidate_ref(ws):
    """Next free CAND-XXX id in the tracker."""
    import re
    biggest = 0
    for r in range(2, ws.max_row + 1):
        val = ws.cell(r, COL["Candidate ID"]).value
        m = re.match(r"(?i)^cand-?(\d+)$", str(val or "").strip())
        if m:
            biggest = max(biggest, int(m.group(1)))
    return f"CAND-{biggest + 1:03d}"


def tint_row(ws, row, hex_color):
    PatternFill, _, Alignment = _styles()
    fill = PatternFill("solid", fgColor=hex_color)
    wrap = Alignment(wrap_text=True, vertical="top")
    for c in range(1, len(COLUMNS) + 1):
        ws.cell(row, c).fill = fill
        ws.cell(row, c).alignment = wrap


ROW_COLOURS = {
    "Shortlisted":         "E0E7FF",   # indigo-100
    "Outreach Sent":       "FEF3C7",   # amber-100
    "Interview Scheduled": "EDE9FE",   # violet-100
    "Offer Made":          "CFFAFE",   # cyan-100
    "Hired":               "D1FAE5",   # emerald-100
    "Rejected":            "FFE4E6",   # rose-100
    "Skipped":             "E5E7EB",   # grey
    "Withdrawn":           "E5E7EB",
}


def parse_args_refs(argv, flags=()):
    """Pull CAND-XXX ids and named --flags out of argv.
    Returns (refs, {flag: value})."""
    import re
    refs, opts, i = [], {}, 0
    while i < len(argv):
        a = argv[i]
        if a in flags:
            opts[a.lstrip("-")] = argv[i + 1] if i + 1 < len(argv) else None
            i += 2
            continue
        m = re.match(r"(?i)^cand-?(\d+)$", a)
        if m:
            refs.append(f"CAND-{int(m.group(1)):03d}")
        i += 1
    return refs, opts


def as_list(v):
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return [str(x).strip() for x in v if str(x).strip()]
    return [s.strip() for s in str(v).split(",") if s.strip()]


def as_date(v):
    if v in (None, ""):
        return None
    if isinstance(v, (datetime, date)):
        return v.isoformat()[:10]
    s = str(v).strip()
    return s[:10] if s else None
