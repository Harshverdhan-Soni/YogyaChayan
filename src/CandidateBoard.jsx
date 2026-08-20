/**
 * CandidateBoard.jsx — YogyaChayan's main employer dashboard.
 *
 * Reads candidate_pipeline from Supabase (the Python scripts push, the web app
 * reads and edits statuses). Tabs:
 *   Candidates — the board: filter, sort, paginate, act
 *   Company    — ProfileEditor (company info, open roles, sourcing prefs)
 */
import { useState, useEffect, useMemo, useRef } from "react";
import * as XLSX from "xlsx";
import {
  Users, Search, Upload, Download, MapPin, Briefcase, Trash2, X,
  CheckCircle2, AlertTriangle, ExternalLink, FileText, Mail, Phone,
  FolderOpen, RefreshCw, Plug, Building2, UserCircle, Send, Clock,
  ChevronDown, ChevronUp, Ban, Award, Copy, Check,
} from "lucide-react";
import ProfileEditor from "./ProfileEditor.jsx";
import {
  FS_OK, pickFolder, ensurePermission, saveHandle, loadHandle, clearHandle,
  readTrackerBuffer, readActiveReq,
} from "./folderAccess.js";
import {
  fetchAll, fetchCandidates, updateCandidate, upsertCandidates, deleteCandidate,
  getActiveReq, fetchJobRequirements,
} from "./db.js";
import { exportBriefToFolder } from "./briefExport.js";

const ACCENT = "#2a78b4";

// ── Status model ──────────────────────────────────────────────────────────────

export const STATUS_OPTIONS = [
  "Sourced", "Scored", "Shortlisted", "Outreach Sent", "Interview Scheduled",
  "Offer Made", "Hired", "Rejected", "Withdrawn", "Skipped",
];

const TERMINAL_STATUSES = new Set(["Hired", "Rejected", "Withdrawn", "Skipped"]);

const statusClass = (s) => ({
  "Sourced":             "bg-slate-100 text-slate-600",
  "Scored":              "bg-sky-100 text-sky-700",
  "Shortlisted":         "bg-indigo-100 text-indigo-700",
  "Outreach Sent":       "bg-amber-100 text-amber-700",
  "Interview Scheduled": "bg-violet-100 text-violet-700",
  "Offer Made":          "bg-cyan-100 text-cyan-800",
  "Hired":               "bg-emerald-100 text-emerald-800",
  "Rejected":            "bg-rose-100 text-rose-700",
  "Withdrawn":           "bg-slate-200 text-slate-500",
  "Skipped":             "bg-slate-200 text-slate-500",
}[s] || "bg-slate-100 text-slate-600");

const scoreColor = (s) => {
  const n = Number(s) || 0;
  if (n >= 90) return "#15803d";
  if (n >= 80) return "#16a34a";
  if (n >= 70) return "#65a30d";
  if (n >= 50) return "#d97706";
  return "#dc2626";
};

const SOURCES = ["LinkedIn", "GitHub", "Web", "Referral", "Google Scholar", "Stack Overflow", "Portfolio", "Other"];

const sourceClass = (s) => ({
  "LinkedIn":        "bg-[#0a66c2]/10 text-[#0a66c2]",
  "GitHub":          "bg-slate-800/10 text-slate-800",
  "Google Scholar":  "bg-blue-100 text-blue-700",
  "Stack Overflow":  "bg-orange-100 text-orange-700",
  "Referral":        "bg-emerald-100 text-emerald-700",
}[s] || "bg-slate-100 text-slate-600");

const EXPERIENCE_BUCKETS = ["Fresher", "Junior", "Mid", "Senior", "Lead/Principal"];

/** Bucket a candidate by years of experience. Falls back to any explicit level. */
const experienceBucket = (c) => {
  const years = parseFloat(String(c.yearsExperience ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isNaN(years)) {
    if (years < 1)  return "Fresher";
    if (years < 3)  return "Junior";
    if (years < 6)  return "Mid";
    if (years < 10) return "Senior";
    return "Lead/Principal";
  }
  const lvl = String(c.experienceLevel ?? "").toLowerCase();
  return EXPERIENCE_BUCKETS.find((b) => lvl.includes(b.toLowerCase().split("/")[0])) ?? null;
};

// ── Local storage helpers ─────────────────────────────────────────────────────

const load = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
};
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// ── Small presentational pieces ───────────────────────────────────────────────

function StatCard({ label, value, color }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="text-2xl font-bold" style={{ color: color || "#0f172a" }}>{value}</div>
      <div className="text-xs font-medium text-slate-500">{label}</div>
    </div>
  );
}

function SkillChips({ matched = [], missing = [] }) {
  const [open, setOpen] = useState(false);
  const total = matched.length + missing.length;
  if (total === 0) return null;
  const shownMatched = open ? matched : matched.slice(0, 6);
  const shownMissing = open ? missing : missing.slice(0, 3);
  const hidden = total - shownMatched.length - shownMissing.length;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {shownMatched.map((s) => (
        <span key={`m-${s}`} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
          {s}
        </span>
      ))}
      {shownMissing.map((s) => (
        <span key={`x-${s}`} className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-600 ring-1 ring-inset ring-rose-200 line-through decoration-rose-300">
          {s}
        </span>
      ))}
      {hidden > 0 && (
        <button onClick={() => setOpen(true)} className="text-xs font-medium text-slate-400 hover:text-indigo-600">
          +{hidden} more
        </button>
      )}
      {open && total > 9 && (
        <button onClick={() => setOpen(false)} className="text-xs font-medium text-slate-400 hover:text-indigo-600">
          show less
        </button>
      )}
    </div>
  );
}

function OutreachPanel({ candidate, onClose, onMarkSent }) {
  const [copied, setCopied] = useState(false);
  const body = candidate.outreachDraft || "";
  const copy = () => {
    navigator.clipboard.writeText(body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Send size={15} className="text-amber-600" />
          Outreach draft — {candidate.name}
        </h4>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
      </div>

      {body ? (
        <>
          <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-amber-200 bg-white p-3 font-sans text-xs leading-relaxed text-slate-700">{body}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              onClick={copy}
              className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-100"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy draft"}
            </button>
            {candidate.email && (
              <a
                href={`mailto:${candidate.email}?subject=${encodeURIComponent("Opportunity — " + (candidate.title || "role"))}&body=${encodeURIComponent(body)}`}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Mail size={14} /> Open in mail client
              </a>
            )}
            <button
              onClick={onMarkSent}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold text-white"
              style={{ background: "#d97706" }}
            >
              <CheckCircle2 size={14} /> I've sent this
            </button>
          </div>
          <p className="mt-2 text-xs text-amber-800/80">
            YogyaChayan never sends email itself. Review the draft, send it yourself, then mark it sent.
          </p>
        </>
      ) : (
        candidate.hasDraft ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-300 bg-white p-4 text-center text-xs text-slate-600">
              ✉️ A draft for <strong>{candidate.name}</strong> is waiting in your <strong>Gmail Drafts</strong>.
              <div className="mt-1 text-slate-400">
                The email body isn't stored here — review and send it from Gmail.
              </div>
            </div>
            <button
              onClick={onMarkSent}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold text-white"
              style={{ background: "#d97706" }}
            >
              <CheckCircle2 size={14} /> I've sent this
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-amber-300 bg-white p-4 text-center text-xs text-slate-500">
            No draft yet. Shortlist this candidate and run the Cowork prompt — Part A drafts outreach
            for every shortlisted candidate with no outreach sent.
          </div>
        )
      )}
    </div>
  );
}

// ── Tracker import mapping ────────────────────────────────────────────────────

const splitList = (v) =>
  String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Map one candidates_tracker.xlsx row onto the candidate shape. */
function mapTrackerRow(row) {
  const g = (...keys) => {
    for (const k of keys) {
      const v = row[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
    }
    return "";
  };
  const ref = g("Candidate ID", "CandidateID", "ID", "Ref");
  const name = g("Full Name", "Name", "Candidate");
  if (!ref && !name) return null;
  return {
    ref:             ref || `CAND-${name.replace(/\s+/g, "_").slice(0, 20)}`,
    jobReqId:        g("Job Req ID", "JobReqID", "Req", "Job ID"),
    name,
    title:           g("Current Title", "Title", "Role"),
    location:        g("Location"),
    workMode:        g("Work Mode Preference", "Work Mode", "WorkMode"),
    profileUrl:      g("Profile URL", "LinkedIn", "URL"),
    resumeUrl:       g("Resume URL", "CV URL"),
    email:           g("Email"),
    phone:           g("Phone"),
    score:           Number(g("Score") || 0),
    status:          g("Status") || "Sourced",
    source:          g("Source"),
    skillsMatched:   splitList(g("Skills Matched", "Matched Skills")),
    skillsMissing:   splitList(g("Skills Missing", "Missing Skills")),
    yearsExperience: g("Years Experience", "Experience"),
    outreachDraft:   "",
    hasDraft:        ["Y", "YES", "TRUE", "1"].includes(g("Outreach Draft").toUpperCase()),
    notes:           g("Notes"),
  };
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CandidateBoard({ user, onLogout, isAdmin, onAdmin, activeProfile = "Main", onProfileSwitch }) {
  const [tab, setTab] = useState("board");

  const ns0 = `${user?.id ?? "local"}_${activeProfile}`;
  const [namespace, setNamespace] = useState(ns0);
  const [candidates, setCandidates] = useState(() => load(`yc_candidates_${ns0}`, []));
  const [profile, setProfile]       = useState(() => load(`yc_company_${ns0}`, {}));
  const [prefs, setPrefs]           = useState(() => load(`yc_prefs_${ns0}`, {}));
  const [requirements, setRequirements] = useState([]);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [loading, setLoading] = useState(true);
  const fetchGen = useRef(0);

  // Filters
  const [search, setSearch]           = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sourceFilter, setSourceFilter] = useState("All");
  const [workModeFilter, setWorkModeFilter] = useState("All");
  const [expFilter, setExpFilter]     = useState("All");
  const [reqFilter, setReqFilter]     = useState("All");
  const [minScore, setMinScore]       = useState(0);
  const [sortBy, setSortBy]           = useState("score");
  const [pageSize, setPageSize]       = useState(20);
  const [page, setPage]               = useState(1);
  const [outreachId, setOutreachId]   = useState(null);
  const [exporting, setExporting]     = useState(false);
  const [toast, setToast]             = useState("");

  // Folder connection
  const [dirHandle, setDirHandle]   = useState(null);
  const [savedHandle, setSavedHandle] = useState(null);
  const [folderName, setFolderName] = useState("");

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(""), 3200); };

  // ── Namespace switch on profile change ─────────────────────────────────────
  useEffect(() => {
    const ns = `${user?.id ?? "local"}_${activeProfile}`;
    if (ns === namespace) return;
    setNamespace(ns);
    setCandidates(load(`yc_candidates_${ns}`, []));
    setProfile(load(`yc_company_${ns}`, {}));
    setPrefs(load(`yc_prefs_${ns}`, {}));
    setCloudSynced(false);
    setPage(1);
    fetchGen.current += 1;
  }, [user?.id, activeProfile]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Persist to localStorage ────────────────────────────────────────────────
  useEffect(() => { save(`yc_candidates_${namespace}`, candidates); }, [candidates, namespace]);
  useEffect(() => { save(`yc_company_${namespace}`,    profile);    }, [profile, namespace]);
  useEffect(() => { save(`yc_prefs_${namespace}`,      prefs);      }, [prefs, namespace]);

  // ── Cloud fetch on login / profile switch ──────────────────────────────────
  useEffect(() => {
    if (!user?.id) { setLoading(false); return; }
    const gen = ++fetchGen.current;
    setLoading(true);
    fetchAll(user.id, activeProfile).then((data) => {
      if (gen !== fetchGen.current) return; // stale
      if (data.profile)      setProfile(data.profile);
      if (data.prefs)        setPrefs(data.prefs);
      if (data.requirements) setRequirements(data.requirements);
      if (data.candidates)   setCandidates(data.candidates);
      setCloudSynced(true);
      setLoading(false);
    });
  }, [user?.id, activeProfile]);

  // ── Restore saved folder handle ────────────────────────────────────────────
  useEffect(() => {
    if (!FS_OK) return;
    loadHandle().then((h) => { if (h) { setSavedHandle(h); setFolderName(h.name); } });
  }, []);

  const connectFolder = async () => {
    const h = await pickFolder();
    if (!h) return;
    setDirHandle(h); setSavedHandle(h); setFolderName(h.name);
    flash(`Connected to ${h.name}`);
    refreshFromFolder(h);
  };

  const reconnectFolder = async () => {
    if (!savedHandle) return;
    const ok = await ensurePermission(savedHandle);
    if (!ok) { flash("Permission denied — pick the folder again."); return; }
    setDirHandle(savedHandle);
    setFolderName(savedHandle.name);
    refreshFromFolder(savedHandle);
  };

  const disconnectFolder = async () => {
    setDirHandle(null); setSavedHandle(null); setFolderName("");
    await clearHandle();
  };

  // ── Import tracker rows (from folder or file picker) ───────────────────────
  const importBuffer = async (buf, label) => {
    try {
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames.includes("Candidates") ? "Candidates" : wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
      const seen = new Set();
      const mapped = [];
      let dupes = 0;
      for (const m of rows.map(mapTrackerRow)) {
        if (!m) continue;
        if (seen.has(m.ref)) { dupes++; continue; }  // upsert rejects same key twice in one statement
        seen.add(m.ref);
        mapped.push(m);
      }
      if (!mapped.length) { flash("No candidate rows found in that file."); return; }
      if (dupes) flash(`Skipped ${dupes} row(s) with a duplicate Candidate ID.`);

      // Merge by ref: keep cloud ids where we already know them
      setCandidates((cur) => {
        const byRef = new Map(cur.map((c) => [c.ref, c]));
        mapped.forEach((m) => byRef.set(m.ref, { ...(byRef.get(m.ref) ?? {}), ...m }));
        return [...byRef.values()];
      });
      if (!user?.id) {
        flash(`Imported ${mapped.length} candidate${mapped.length > 1 ? "s" : ""} from ${label} (local only).`);
        return;
      }
      const res = await upsertCandidates(user.id, mapped, activeProfile);
      if (!res?.ok) {
        flash(`⚠️ Read ${mapped.length} row(s) from ${label} but couldn't save them: ${res?.error}. ` +
              `They're shown locally only — check that yogyachayan_schema.sql has been run.`);
        return;
      }
      // Re-read from the cloud so every row carries its real candidate_id
      const fresh = await fetchCandidates(user.id, activeProfile);
      if (fresh) {
        setCandidates(fresh);
        flash(`Imported ${mapped.length} candidate${mapped.length > 1 ? "s" : ""} from ${label}.`);
      } else {
        flash(`Imported ${mapped.length} from ${label}, but couldn't re-read the pipeline. ` +
              `Reload the page to pick up the saved rows.`);
      }
    } catch (e) {
      flash("Could not read that file: " + e.message);
    }
  };

  const refreshFromFolder = async (handle = dirHandle) => {
    if (!handle) return;
    const meta = await readActiveReq(handle);
    const file = meta?.tracker_file || "candidates_tracker.xlsx";
    const buf = await readTrackerBuffer(handle, file);
    if (!buf) { flash(`Couldn't find ${file} in the connected folder.`); return; }
    await importBuffer(buf, file);
  };

  const handleFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    await importBuffer(await f.arrayBuffer(), f.name);
    e.target.value = "";
  };

  // ── Candidate mutations ────────────────────────────────────────────────────
  // Keyed on `ref` (CAND-XXX), never on `id`. A candidate imported from a local
  // xlsx has no DB id yet, and `c.id === undefined` would match every such row —
  // shortlisting one would silently rewrite them all.
  const patchCandidate = (ref, patch) => {
    let dbId = null;
    setCandidates((cur) => cur.map((c) => {
      if (c.ref !== ref) return c;
      dbId = c.id ?? null;
      return { ...c, ...patch };
    }));
    if (user?.id && dbId) {
      updateCandidate(user.id, dbId, patch).then((res) => {
        if (res && !res.ok) flash(`⚠️ Couldn't save that change to the cloud: ${res.error}`);
      });
    } else if (user?.id) {
      flash("Change saved locally — run sync_candidates.py to push it to the cloud.");
    }
  };

  const removeCandidate = (ref) => {
    let dbId = null;
    setCandidates((cur) => cur.filter((c) => {
      if (c.ref !== ref) return true;
      dbId = c.id ?? null;
      return false;
    }));
    if (user?.id && dbId) deleteCandidate(user.id, dbId);
  };

  const today = () => new Date().toISOString().slice(0, 10);

  // ── Export the sourcing brief into the connected folder ────────────────────
  // Cowork's sandboxes cannot reach Supabase, so the browser writes the brief
  // instead of fetch_company_profile.py. See briefExport.js for why.
  const exportBrief = async (forceReqCode = null) => {
    if (!dirHandle) {
      flash("Connect your YogyaChayan folder first (button in the header).");
      return { ok: false, error: "no folder connected" };
    }
    setExporting(true);
    try {
      // Read the roles fresh rather than trusting component state. `requirements`
      // is loaded once on login, so a role added in the Company & Roles tab is not
      // in it — which previously produced a brief describing the wrong role.
      const [freshReqs, storedCode] = user?.id
        ? await Promise.all([fetchJobRequirements(user.id, activeProfile), getActiveReq(user.id)])
        : [requirements, null];
      setRequirements(freshReqs);
      const activeCode = forceReqCode ?? storedCode;

      const res = await exportBriefToFolder(dirHandle, {
        company:      profile,
        prefs,
        requirements: freshReqs,
        activeCode,
        profileName:  activeProfile,
        employerEmail: user?.email,
      });
      if (!res.ok) {
        flash(`⚠️ Couldn't write the brief: ${res.error}`);
      } else if (!res.activeCode) {
        flash("Brief written, but no role is marked \"Sourcing now\" — set one under Company & Roles, then export again.");
      } else {
        const role = freshReqs.find((r) => r.req_code === res.activeCode);
        flash(
          `Brief exported to ${folderName} — ${res.activeCode}${role?.title ? ` (${role.title})` : ""}, ` +
          `${freshReqs.length} role(s), ${res.written.length} files. Cowork can source it now.`
        );
      }
      return res;
    } finally {
      setExporting(false);
    }
  };

  // ── Filtering, sorting, pagination ─────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = candidates
      .filter((c) => Number(c.score) >= minScore)
      .filter((c) => statusFilter === "All" || c.status === statusFilter)
      .filter((c) => sourceFilter === "All" || c.source === sourceFilter)
      .filter((c) => workModeFilter === "All" || (c.workMode || "").toLowerCase() === workModeFilter.toLowerCase())
      .filter((c) => reqFilter === "All" || c.jobReqId === reqFilter)
      .filter((c) => {
        if (expFilter === "All") return true;
        return experienceBucket(c) === expFilter;
      })
      .filter((c) => {
        if (!q) return true;
        return `${c.name} ${c.title} ${c.location} ${c.skillsMatched.join(" ")} ${c.notes}`
          .toLowerCase().includes(q);
      });

    if (sortBy === "score")      out = [...out].sort((a, b) => b.score - a.score);
    else if (sortBy === "date")  out = [...out].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    else if (sortBy === "name")  out = [...out].sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }, [candidates, search, minScore, statusFilter, sourceFilter, workModeFilter, expFilter, reqFilter, sortBy]);

  useEffect(() => { setPage(1); }, [filtered.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated  = pageSize === 0 ? filtered : filtered.slice((page - 1) * pageSize, page * pageSize);

  // ── Summary bar ────────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const n = (s) => candidates.filter((c) => c.status === s).length;
    return {
      total:       candidates.length,
      shortlisted: n("Shortlisted"),
      outreach:    n("Outreach Sent"),
      interviews:  n("Interview Scheduled") + n("Offer Made"),
      hired:       n("Hired"),
    };
  }, [candidates]);

  const exportShortlist = () => {
    const rows = filtered.map((c) => ({
      "Candidate ID": c.ref,
      "Job Req ID":   c.jobReqId,
      "Full Name":    c.name,
      "Current Title": c.title,
      "Location":     c.location,
      "Work Mode Preference": c.workMode,
      "Profile URL":  c.profileUrl,
      "Resume URL":   c.resumeUrl,
      "Email":        c.email,
      "Phone":        c.phone,
      "Score":        c.score,
      "Status":       c.status,
      "Source":       c.source,
      "Skills Matched": c.skillsMatched.join(", "),
      "Skills Missing": c.skillsMissing.join(", "),
      "Years Experience": c.yearsExperience,
      "Outreach Draft": (c.outreachDraft || c.hasDraft) ? "Y" : "N",
      "Outreach Sent Date": c.outreachSentDate,
      "Interview Date": c.interviewDate,
      "Notes":        c.notes,
      "Last Updated": c.lastUpdated,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Candidates");
    XLSX.writeFile(wb, `yogyachayan_candidates_${today()}.xlsx`);
  };

  const reqCodes = useMemo(
    () => [...new Set(candidates.map((c) => c.jobReqId).filter(Boolean))].sort(),
    [candidates]
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-5xl px-4 py-6">

        {/* Header */}
        <div className="mb-6 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <img src="/logo-icon.svg" alt="" aria-hidden="true" className="h-12 w-12 flex-shrink-0" />
            <div>
              <div className="flex items-baseline leading-none">
                <span className="text-xl font-bold tracking-tight text-indigo-800">Yogya</span>
                <span className="text-xl font-bold tracking-tight text-slate-500">Chayan</span>
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-slate-400 tracking-wide uppercase">
                Merit-Based Selection
                {profile?.companyName && <> · <span className="normal-case font-semibold text-indigo-600">{profile.companyName}</span></>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {user && onLogout && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                <span className="max-w-[160px] truncate text-xs text-slate-500" title={user.email}>{user.email}</span>
                {isAdmin && onAdmin && (
                  <button onClick={onAdmin} className="text-xs font-medium text-indigo-500 hover:text-indigo-700 transition-colors border-l border-slate-300 pl-2" title="Admin panel">
                    Admin
                  </button>
                )}
                <button onClick={onLogout} className="text-xs font-medium text-slate-400 hover:text-rose-600 transition-colors border-l border-slate-300 pl-2" title="Sign out">
                  Sign out
                </button>
              </div>
            )}
            {FS_OK && (
              dirHandle ? (
                <span className="inline-flex items-center gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm font-medium text-green-700">
                  <FolderOpen size={16} /> {folderName}
                  <button onClick={disconnectFolder} className="text-green-600 hover:text-green-900"><X size={14} /></button>
                </span>
              ) : savedHandle ? (
                <button onClick={reconnectFolder} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
                  <Plug size={16} /> Reconnect folder
                </button>
              ) : (
                <button onClick={connectFolder} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ background: ACCENT }}>
                  <FolderOpen size={16} /> Connect folder
                </button>
              )
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">
              <Upload size={16} /> Import tracker
              <input type="file" accept=".xlsx,.csv" onChange={handleFile} className="hidden" />
            </label>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-5 flex gap-1 rounded-xl bg-slate-200 p-1">
          {[["board", "Candidate Board", Users], ["company", "Company & Roles", Building2]].map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition ${tab === k ? "bg-white shadow-sm" : "text-slate-500"}`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>

        {toast && (
          <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-800">
            {toast}
          </div>
        )}

        {/* ── Candidate board ─────────────────────────────────────────────── */}
        {tab === "board" && (
          <div className="space-y-4">

            {/* Summary bar */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <StatCard label="Total sourced" value={stats.total} />
              <StatCard label="Shortlisted"   value={stats.shortlisted} color={ACCENT} />
              <StatCard label="Outreach sent" value={stats.outreach}    color="#d97706" />
              <StatCard label="Interviews"    value={stats.interviews}  color="#7c3aed" />
              <StatCard label="Hired"         value={stats.hired}       color="#16a34a" />
            </div>

            {/* Filters */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[180px] flex-1">
                  <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, title, skills…"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  <option>All</option>
                  {STATUS_OPTIONS.map((s) => <option key={s}>{s}</option>)}
                </select>
                <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  <option value="All">All sources</option>
                  {SOURCES.map((s) => <option key={s}>{s}</option>)}
                </select>
                <select value={workModeFilter} onChange={(e) => setWorkModeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  <option value="All">Any work mode</option>
                  <option>Remote</option><option>Hybrid</option><option>On-site</option>
                </select>
                <select value={expFilter} onChange={(e) => setExpFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  <option value="All">Any experience</option>
                  {EXPERIENCE_BUCKETS.map((s) => <option key={s}>{s}</option>)}
                </select>
                {reqCodes.length > 0 && (
                  <select value={reqFilter} onChange={(e) => setReqFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                    <option value="All">All open roles</option>
                    {reqCodes.map((r) => <option key={r}>{r}</option>)}
                  </select>
                )}
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  <option value="score">Sort: Score (high → low)</option>
                  <option value="date">Sort: Date added (newest)</option>
                  <option value="name">Sort: Name (A→Z)</option>
                </select>
                <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none">
                  {[10, 20, 30, 50].map((n) => <option key={n} value={n}>{n} per page</option>)}
                  <option value={0}>All</option>
                </select>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <span>Min score</span>
                  <input type="range" min="0" max="100" value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} className="accent-indigo-600" />
                  <span className="w-7 font-semibold" style={{ color: ACCENT }}>{minScore}</span>
                </label>
                <div className="ml-auto flex items-center gap-2">
                  {/* Pulling a Cowork run's results in is the board's primary action.
                      Writing the brief out lives in Company & Roles, next to the roles
                      it describes. */}
                  {dirHandle ? (
                    <button
                      onClick={() => refreshFromFolder()}
                      title={`Re-read candidates_tracker.xlsx from ${folderName} and update the board`}
                      className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                      style={{ background: ACCENT }}
                    >
                      <RefreshCw size={16} /> Refresh from folder
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Connect a folder to pull in Cowork's results
                    </span>
                  )}
                  <button
                    onClick={exportShortlist}
                    title="Download the candidates currently shown as an .xlsx"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
                  >
                    <Download size={16} /> Export view
                  </button>
                </div>
              </div>
            </div>

            {/* Cards */}
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
                <div className="mx-auto h-7 w-7 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
                <p className="mt-3 text-sm text-slate-400">Loading your pipeline…</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <Users size={32} className="mx-auto mb-3 text-slate-300" />
                <p className="font-medium text-slate-600">
                  {candidates.length === 0 ? "No candidates yet" : "Nothing matches these filters"}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {candidates.length === 0
                    ? "Run the Cowork sourcing prompt, then sync — or import a candidates_tracker.xlsx above."
                    : "Loosen the filters above."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {paginated.map((c) => {
                  const shortlisted = c.status === "Shortlisted";
                  const hired       = c.status === "Hired";
                  const rejected    = c.status === "Rejected" || c.status === "Skipped";
                  return (
                    <div
                      key={c.ref}
                      className={`rounded-2xl border p-4 ${hired ? "bg-emerald-50 ring-2 ring-emerald-400" : rejected ? "bg-slate-50" : "bg-white"}`}
                      style={{
                        borderColor: hired ? "#22c55e" : shortlisted ? ACCENT : "#e2e8f0",
                        borderLeftWidth: hired || shortlisted ? 4 : 1,
                        opacity: rejected ? 0.72 : 1,
                      }}
                    >
                      <div className="flex items-start gap-3">
                        {/* Score badge */}
                        <div
                          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-sm font-bold text-white"
                          style={{ background: scoreColor(c.score) }}
                          title={`Match score: ${c.score}/100`}
                        >
                          {c.score}
                        </div>

                        <div className="min-w-0 flex-1">
                          {/* Name + title */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate font-semibold text-slate-900">
                                {c.name || "Unnamed candidate"}
                                {c.ref && <span className="ml-2 font-mono text-xs font-normal text-slate-400">{c.ref}</span>}
                              </h3>
                              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-slate-500">
                                {c.title && <><Briefcase size={14} /> {c.title}</>}
                                {c.location && <><span className="text-slate-300">·</span><MapPin size={14} /> {c.location}</>}
                                {c.workMode && <><span className="text-slate-300">·</span><span>{c.workMode}</span></>}
                              </p>
                            </div>
                            {c.jobReqId && (
                              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-500" title="Open role">
                                {c.jobReqId}
                              </span>
                            )}
                          </div>

                          {/* Contact + source row */}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {c.source && (
                              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${sourceClass(c.source)}`}>{c.source}</span>
                            )}
                            {c.yearsExperience && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{c.yearsExperience} yrs</span>
                            )}
                            {c.profileUrl && (
                              <a
                                href={c.profileUrl.startsWith("http") ? c.profileUrl : `https://${c.profileUrl}`}
                                target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                              >
                                <ExternalLink size={11} /> View profile
                              </a>
                            )}
                            {c.resumeUrl && (
                              <a
                                href={c.resumeUrl.startsWith("http") ? c.resumeUrl : `https://${c.resumeUrl}`}
                                target="_blank" rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
                              >
                                <FileText size={11} /> CV
                              </a>
                            )}
                            {c.email && (
                              <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">
                                <Mail size={11} /> {c.email}
                              </a>
                            )}
                            {c.phone && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                                <Phone size={11} /> {c.phone}
                              </span>
                            )}
                          </div>

                          {/* Skills */}
                          <SkillChips matched={c.skillsMatched} missing={c.skillsMissing} />

                          {/* Notes */}
                          {c.notes && <p className="mt-2 text-sm text-slate-600">{c.notes}</p>}

                          {/* Status + dates */}
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <select
                              value={c.status}
                              onChange={(e) => patchCandidate(c.ref, { status: e.target.value })}
                              className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(c.status)} border-0 focus:outline-none`}
                            >
                              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                            {c.outreachSentDate && (
                              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                                <Send size={11} /> sent {c.outreachSentDate}
                              </span>
                            )}
                            {c.interviewDate && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
                                <Clock size={11} /> interview {c.interviewDate}
                              </span>
                            )}
                            <button onClick={() => removeCandidate(c.ref)} className="ml-auto text-slate-300 hover:text-rose-500" title="Remove from pipeline">
                              <Trash2 size={16} />
                            </button>
                          </div>

                          {/* Actions */}
                          {!TERMINAL_STATUSES.has(c.status) && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {c.status !== "Shortlisted" && (
                                <button
                                  onClick={() => { patchCandidate(c.ref, { status: "Shortlisted" }); flash(`${c.name} shortlisted.`); }}
                                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-white transition hover:opacity-90"
                                  style={{ background: ACCENT }}
                                >
                                  <CheckCircle2 size={14} /> Shortlist
                                </button>
                              )}
                              <button
                                onClick={() => setOutreachId(outreachId === c.ref ? null : c.ref)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                              >
                                <Send size={14} /> {(c.outreachDraft || c.hasDraft) ? "View outreach draft" : "Draft outreach"}
                              </button>
                              <button
                                onClick={() => { patchCandidate(c.ref, { status: "Hired" }); flash(`${c.name} marked hired 🎉`); }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <Award size={14} /> Mark hired
                              </button>
                              <button
                                onClick={() => { patchCandidate(c.ref, { status: "Rejected" }); flash(`${c.name} rejected.`); }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
                              >
                                <Ban size={14} /> Reject
                              </button>
                            </div>
                          )}

                          {outreachId === c.ref && (
                            <OutreachPanel
                              candidate={c}
                              onClose={() => setOutreachId(null)}
                              onMarkSent={() => {
                                patchCandidate(c.ref, { status: "Outreach Sent", outreachSentDate: today() });
                                setOutreachId(null);
                                flash(`Outreach to ${c.name} recorded as sent.`);
                              }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Pagination */}
                {pageSize !== 0 && totalPages > 1 && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <span className="text-sm text-slate-500">
                      {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length} candidates
                    </span>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setPage(1)} disabled={page === 1}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">«</button>
                      <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">‹ Prev</button>
                      {(() => {
                        const range = [];
                        const delta = 2;
                        for (let i = Math.max(1, page - delta); i <= Math.min(totalPages, page + delta); i++) range.push(i);
                        const pages = [];
                        if (range[0] > 1) { pages.push(1); if (range[0] > 2) pages.push("…"); }
                        range.forEach((n) => pages.push(n));
                        if (range[range.length - 1] < totalPages) {
                          if (range[range.length - 1] < totalPages - 1) pages.push("…");
                          pages.push(totalPages);
                        }
                        return pages.map((n, i) =>
                          n === "…"
                            ? <span key={`e${i}`} className="px-1 text-xs text-slate-400">…</span>
                            : <button key={n} onClick={() => setPage(n)}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${n === page ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                              >{n}</button>
                        );
                      })()}
                      <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">Next ›</button>
                      <button onClick={() => setPage(totalPages)} disabled={page === totalPages}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">»</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Company & roles ─────────────────────────────────────────────── */}
        {tab === "company" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <ProfileEditor
              user={user}
              profile={profile}
              prefs={prefs}
              activeProfile={activeProfile}
              onProfileSwitch={onProfileSwitch}
              dirHandle={dirHandle}
              folderName={folderName}
              exporting={exporting}
              onConnectFolder={connectFolder}
              onExportBrief={exportBrief}
              onSave={(updated, updatedPrefs) => {
                setProfile(updated);
                if (updatedPrefs) setPrefs(updatedPrefs);
                // Roles were just written — pull them back so an export from the
                // board doesn't work from the list loaded at login.
                if (user?.id) fetchJobRequirements(user.id, activeProfile).then(setRequirements);
                flash("Company profile and open roles saved.");
              }}
            />
          </div>
        )}

        <p className="mt-8 text-center text-xs text-slate-400">
          YogyaChayan never sends email on your behalf — outreach is drafted for your review.
        </p>
      </div>
    </div>
  );
}
