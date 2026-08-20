/**
 * ProfileEditor.jsx — Company profile + open roles editor for YogyaChayan.
 *
 * Sections:
 *   Company Profiles bar  — switch between companies / business units
 *   Company Info          — name, industry, size, website, HQ, about
 *   Open Roles            — full CRUD over job_requirements (each = one JOB-XXX)
 *   Sourcing Preferences  — channels, candidate locations, experience levels
 *   Cowork Prompt         — the run prompt, copyable
 *   Starter Kit           — rebuild and re-download the employer kit
 */
import React, { useState, useRef, useEffect } from "react";
import JSZip from "jszip";
import { supabase } from "./supabase.js";
import {
  saveCompanyProfile, listProfiles, createCompanyProfile, deleteCompanyProfile,
  setDefaultProfile, fetchJobRequirements, saveJobRequirement, deleteJobRequirement,
  nextReqCode, setActiveReq, getActiveReq,
} from "./db.js";
import { YOGYACHAYAN_PROMPT } from "./coworkPrompt.js";
import { INDUSTRIES, COMPANY_SIZES, SOURCE_CHANNELS, EXPERIENCE_LEVELS } from "./Onboarding.jsx";

// ── Shared sub-components ────────────────────────────────────────────────────

function TagInput({ value = [], onChange, placeholder }) {
  const [input, setInput] = useState("");
  const ref = useRef();

  const addMany = (raws) => {
    const incoming = raws.map((r) => r.trim()).filter((r) => r && !value.includes(r));
    if (!incoming.length) return;
    onChange([...value, ...incoming]);
    setInput("");
  };
  const add = (raw) => addMany([raw]);
  const remove = (tag) => onChange(value.filter((t) => t !== tag));

  const handlePaste = (e) => {
    const text = e.clipboardData.getData("text");
    if (!text.includes(",") && !text.includes("\n")) return;
    e.preventDefault();
    addMany(text.split(/[,\n]+/));
  };

  return (
    <div
      className="min-h-[42px] flex flex-wrap gap-1.5 items-start p-2 border border-slate-300 rounded-lg bg-white cursor-text focus-within:ring-2 focus-within:ring-indigo-400 focus-within:border-indigo-400 transition"
      onClick={() => ref.current?.focus()}
    >
      {value.map((tag) => (
        <span key={tag} className="flex items-center gap-1 bg-indigo-100 text-indigo-800 text-xs font-medium px-2 py-1 rounded-full">
          {tag}
          <button type="button" onClick={(e) => { e.stopPropagation(); remove(tag); }} className="text-indigo-500 hover:text-indigo-800">×</button>
        </span>
      ))}
      <input
        ref={ref}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (["Enter", ",", "Tab"].includes(e.key)) { e.preventDefault(); add(input); }
          else if (e.key === "Backspace" && !input && value.length) onChange(value.slice(0, -1));
        }}
        onPaste={handlePaste}
        onBlur={() => { if (input.trim()) add(input); }}
        placeholder={value.length === 0 ? placeholder : ""}
        className="flex-1 min-w-[120px] outline-none text-sm text-slate-700 bg-transparent placeholder:text-slate-400"
      />
    </div>
  );
}

function ChipMulti({ options, value = [], onChange }) {
  const toggle = (opt) =>
    onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt]);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const on = value.includes(opt);
        return (
          <button
            key={opt}
            type="button"
            onClick={() => toggle(opt)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              on
                ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                : "bg-white border-slate-300 text-slate-600 hover:border-indigo-400 hover:text-indigo-700"
            }`}
          >
            {on && <span className="mr-1">✓</span>}{opt}
          </button>
        );
      })}
    </div>
  );
}

const SectionTitle = ({ children, right }) => (
  <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-4">
    <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">{children}</h3>
    {right}
  </div>
);

const Field = ({ label, hint, children }) => (
  <div>
    {label && <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>}
    {hint && <p className="text-xs text-slate-500 mb-1.5">{hint}</p>}
    {children}
  </div>
);

const Input = (props) => (
  <input {...props} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition placeholder:text-slate-400" />
);

const Select = ({ children, ...props }) => (
  <select {...props} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition bg-white">
    {children}
  </select>
);

const Textarea = (props) => (
  <textarea {...props} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition placeholder:text-slate-400 resize-y" />
);

// ── Company profile switcher ─────────────────────────────────────────────────
function CompanyProfileBar({ userId, activeProfile, onSwitch }) {
  const [tracks, setTracks] = useState([]);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");

  const refresh = () => listProfiles(userId).then(setTracks);
  useEffect(() => { if (userId) refresh(); }, [userId]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || tracks.some((t) => t.profile_name.toLowerCase() === name.toLowerCase())) return;
    setBusy("create");
    await createCompanyProfile(userId, name);
    await refresh();
    setNewName(""); setAdding(false); setBusy("");
    onSwitch(name);
  };

  const handleDelete = async (name) => {
    if (tracks.length <= 1) return;
    setBusy(name);
    await deleteCompanyProfile(userId, name);
    await refresh();
    setBusy(""); setConfirmDelete("");
    if (activeProfile === name) onSwitch("Main");
  };

  const handleSetDefault = async (name) => {
    setBusy(name + "_default");
    await setDefaultProfile(userId, name);
    await refresh();
    setBusy("");
  };

  return (
    <div className="mb-6 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">Company Profiles</span>
          <span className="text-xs text-slate-500">— separate candidate boards, roles &amp; preferences per company or BU</span>
        </div>
        {!adding && (
          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-100 transition"
          >
            + New company
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {tracks.map((t) => {
          const isActive = t.profile_name === activeProfile;
          const isMain = t.profile_name === "Main";
          return (
            <div
              key={t.profile_name}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                isActive
                  ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                  : "bg-white border-slate-300 text-slate-700 hover:border-indigo-400 cursor-pointer"
              }`}
              onClick={() => !isActive && onSwitch(t.profile_name)}
            >
              {isActive && <span className="text-indigo-200 text-xs">✓</span>}
              {t.is_default && !isActive && <span className="text-amber-500 text-xs" title="Default company">★</span>}
              {t.company_name || t.profile_name}
              {!isActive && (
                <span className="flex items-center gap-1 ml-0.5">
                  {!t.is_default && (
                    <button
                      title="Set as default"
                      onClick={(e) => { e.stopPropagation(); handleSetDefault(t.profile_name); }}
                      disabled={!!busy}
                      className="text-slate-400 hover:text-amber-500 text-xs leading-none px-0.5"
                    >★</button>
                  )}
                  {!isMain && (
                    confirmDelete === t.profile_name ? (
                      <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => handleDelete(t.profile_name)} disabled={!!busy} className="text-rose-600 text-xs font-semibold hover:underline">Delete?</button>
                        <button onClick={() => setConfirmDelete("")} className="text-slate-400 text-xs hover:underline">Cancel</button>
                      </span>
                    ) : (
                      <button
                        title="Delete company profile"
                        onClick={(e) => { e.stopPropagation(); setConfirmDelete(t.profile_name); }}
                        disabled={!!busy}
                        className="text-slate-300 hover:text-rose-500 text-xs leading-none ml-0.5"
                      >×</button>
                    )
                  )}
                </span>
              )}
            </div>
          );
        })}

        {adding && (
          <div className="flex items-center gap-2 rounded-full border border-indigo-400 bg-white px-3 py-1">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") { setAdding(false); setNewName(""); } }}
              placeholder="Company or BU name"
              className="text-sm outline-none w-48 text-slate-800 placeholder:text-slate-400"
            />
            <button onClick={handleCreate} disabled={!newName.trim() || !!busy} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-40">Create</button>
            <button onClick={() => { setAdding(false); setNewName(""); }} className="text-xs text-slate-400 hover:text-slate-600">✕</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── One open role, expandable ────────────────────────────────────────────────
const REQ_STATUSES = ["Active", "Paused", "Filled", "Closed"];

const reqStatusClass = (s) => ({
  Active: "bg-emerald-100 text-emerald-700",
  Paused: "bg-amber-100 text-amber-700",
  Filled: "bg-indigo-100 text-indigo-700",
  Closed: "bg-slate-200 text-slate-600",
}[s] || "bg-slate-100 text-slate-600");

function RoleCard({
  req, isActiveReq, onChange, onDelete, onMakeActive, expandedInitially = false,
  onSourceAndExport, busy = false, folderReady = false,
}) {
  const [open, setOpen] = useState(expandedInitially);
  const [confirm, setConfirm] = useState(false);
  const set = (k, v) => onChange({ ...req, [k]: v });

  return (
    <div className={`rounded-xl border bg-white transition ${isActiveReq ? "border-indigo-400 shadow-sm" : "border-slate-200"}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button onClick={() => setOpen((o) => !o)} className="text-slate-400 hover:text-slate-600 text-sm w-4 shrink-0">
          {open ? "▾" : "▸"}
        </button>
        <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setOpen((o) => !o)}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs text-slate-400">{req.reqCode}</span>
            <span className="font-semibold text-slate-800 truncate">{req.title || "Untitled role"}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${reqStatusClass(req.status)}`}>{req.status}</span>
            {isActiveReq && (
              <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">Sourcing now</span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 truncate">
            {[req.department, req.workMode, (req.locations || []).join(", ")].filter(Boolean).join(" · ") || "No details yet"}
            {req.mustHave?.length ? ` · ${req.mustHave.length} must-have${req.mustHave.length > 1 ? "s" : ""}` : ""}
            {` · shortlist at ${req.scoreThreshold}+`}
          </p>
        </div>
        {req.status === "Active" && (
          <button
            onClick={onSourceAndExport}
            disabled={busy || !folderReady}
            title={
              folderReady
                ? (isActiveReq
                    ? "Save this role and rewrite the brief in your folder with the latest details"
                    : "Save, make this the role Cowork sources for, and write the brief to your folder")
                : "Connect your YogyaChayan folder first (button in the header)"
            }
            className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed ${
              isActiveReq
                ? "border border-indigo-300 text-indigo-600 hover:bg-indigo-50"
                : "bg-indigo-600 text-white hover:opacity-90"
            }`}
          >
            {busy ? "Working…" : isActiveReq ? "↻ Update brief" : "Source this & export"}
          </button>
        )}
        {confirm ? (
          <span className="flex shrink-0 items-center gap-1.5">
            <button onClick={onDelete} className="text-xs font-semibold text-rose-600 hover:underline">Delete?</button>
            <button onClick={() => setConfirm(false)} className="text-xs text-slate-400 hover:underline">Cancel</button>
          </span>
        ) : (
          <button onClick={() => setConfirm(true)} className="shrink-0 text-slate-300 hover:text-rose-500" title="Delete role">✕</button>
        )}
      </div>

      {open && (
        <div className="space-y-4 border-t border-slate-100 px-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Job title"><Input value={req.title} onChange={(e) => set("title", e.target.value)} placeholder="Senior ML Engineer" /></Field>
            <Field label="Department"><Input value={req.department} onChange={(e) => set("department", e.target.value)} placeholder="Engineering" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Work mode">
              <Select value={req.workMode} onChange={(e) => set("workMode", e.target.value)}>
                <option>Remote</option><option>Hybrid</option><option>On-site</option>
              </Select>
            </Field>
            <Field label="Requisition status">
              <Select value={req.status} onChange={(e) => set("status", e.target.value)}>
                {REQ_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Location(s)">
            <TagInput value={req.locations} onChange={(v) => set("locations", v)} placeholder="Bengaluru, Remote (India)…" />
          </Field>
          <Field label="Must-have skills" hint="A candidate missing any of these is skipped">
            <TagInput value={req.mustHave} onChange={(v) => set("mustHave", v)} placeholder="PyTorch, production ML, LLM fine-tuning…" />
          </Field>
          <Field label="Nice-to-have skills" hint="Boost the score but aren't required">
            <TagInput value={req.niceToHave} onChange={(v) => set("niceToHave", v)} placeholder="RAG, Kubernetes, publications…" />
          </Field>
          <Field label="Deal-breakers" hint="Never shortlisted, however well they score">
            <TagInput value={req.dealBreakers} onChange={(v) => set("dealBreakers", v)} placeholder="No AI/ML experience, requires visa sponsorship…" />
          </Field>
          <div className="grid grid-cols-2 gap-6">
            <Field label="Score threshold" hint="Shortlist at or above this score">
              <div className="flex items-center gap-3 mt-1">
                <input type="range" min="0" max="100" step="5" value={req.scoreThreshold}
                  onChange={(e) => set("scoreThreshold", +e.target.value)} className="flex-1 accent-indigo-600" />
                <span className="w-10 text-center font-bold text-indigo-700">{req.scoreThreshold}</span>
              </div>
            </Field>
            <Field label="Daily sourcing cap" hint="Max new candidates per run">
              <Input type="number" min="1" max="100" value={req.dailySourceCap} onChange={(e) => set("dailySourceCap", +e.target.value)} />
            </Field>
          </div>
          <Field label="Full job description" hint="The single biggest lever on scoring quality. Paste the real JD.">
            <Textarea rows={8} value={req.jdText} onChange={(e) => set("jdText", e.target.value)}
              placeholder="Responsibilities, requirements, team context, compensation band…" />
          </Field>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function ProfileEditor({
  user, profile, prefs, onSave, activeProfile = "Main", onProfileSwitch,
  dirHandle = null, folderName = "", exporting = false, onConnectFolder, onExportBrief,
}) {
  const [p, setP] = useState({ ...profile });
  const [pr, setPr] = useState({
    sourceChannels: [], candidateLocations: [], experienceLevels: [], openToEmployed: "Doesn't matter",
    ...(prefs ?? {}),
  });
  const [roles, setRoles] = useState([]);
  const [activeReq, setActiveReqState] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [newlyAdded, setNewlyAdded] = useState("");

  // Reload form + roles whenever the active company profile changes
  useEffect(() => {
    setP({ ...profile });
    setPr({
      sourceChannels: [], candidateLocations: [], experienceLevels: [], openToEmployed: "Doesn't matter",
      ...(prefs ?? {}),
    });
    setError(""); setSaved(false);
    // `profile`/`prefs` arrive asynchronously from the parent's fetchAll, so they
    // must be in the dep list — otherwise switching company shows (and then saves)
    // the previous company's data into the new company's row.
  }, [activeProfile, profile, prefs]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const [rows, active] = await Promise.all([
        fetchJobRequirements(user.id, activeProfile),
        getActiveReq(user.id),
      ]);
      if (cancelled) return;
      setRoles(rows.map((r) => ({
        reqCode:        r.req_code,
        title:          r.title ?? "",
        department:     r.department ?? "",
        workMode:       r.work_mode ?? "Remote",
        locations:      r.location ? String(r.location).split(",").map((s) => s.trim()).filter(Boolean) : [],
        jdText:         r.jd_text ?? "",
        mustHave:       r.must_have_skills ?? [],
        niceToHave:     r.nice_to_have ?? [],
        dealBreakers:   r.deal_breakers ?? [],
        scoreThreshold: r.score_threshold ?? 70,
        dailySourceCap: r.daily_source_cap ?? 20,
        status:         r.status ?? "Active",
      })));
      setActiveReqState(active ?? "");
    })();
    return () => { cancelled = true; };
  }, [user?.id, activeProfile]);

  const set  = (key, val) => setP((prev)  => ({ ...prev, [key]: val }));
  const setP2 = (key, val) => setPr((prev) => ({ ...prev, [key]: val }));

  const addRole = async () => {
    // nextReqCode only sees rows already in the DB. Roles added but not yet saved
    // live in local state, so fold them in too or two clicks produce the same code.
    const fromDb = await nextReqCode(user.id);
    const localMax = roles.reduce((max, r) => {
      const m = /^JOB-(\d+)$/i.exec(String(r.reqCode ?? ""));
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const dbNum = Number(/^JOB-(\d+)$/i.exec(fromDb)?.[1] ?? 1);
    const code = `JOB-${String(Math.max(dbNum, localMax + 1)).padStart(3, "0")}`;

    setRoles((rs) => [...rs, {
      reqCode: code, title: "", department: "", workMode: "Remote", locations: [],
      jdText: "", mustHave: [], niceToHave: [], dealBreakers: [],
      scoreThreshold: 70, dailySourceCap: 20, status: "Active",
    }]);
    setNewlyAdded(code);
  };

  const updateRole = (code, updated) =>
    setRoles((rs) => rs.map((r) => (r.reqCode === code ? updated : r)));

  const removeRole = async (code) => {
    setRoles((rs) => rs.filter((r) => r.reqCode !== code));
    await deleteJobRequirement(user.id, code);
  };

  const makeActive = async (code) => {
    setActiveReqState(code);
    await setActiveReq(user.id, code);
  };

  // Save → point active_req at this role → write the brief. Saving first matters:
  // the export reads roles back from Supabase, so unsaved edits in this form would
  // otherwise be silently left out of the brief Cowork reads.
  const [roleBusy, setRoleBusy] = useState("");
  const sourceAndExport = async (code) => {
    if (!dirHandle) {
      setError('Connect your YogyaChayan folder first — the "Connect folder" button in the header.');
      return;
    }
    setRoleBusy(code);
    setError("");
    try {
      const ok = await save({ silent: true });
      if (!ok) return;                       // save() already surfaced the reason
      await makeActive(code);
      await onExportBrief?.(code);
    } catch (e) {
      setError(`Couldn't export the brief: ${e?.message ?? e}`);
    } finally {
      setRoleBusy("");
    }
  };

  const save = async ({ silent = false } = {}) => {
    setSaving(true);
    setError("");
    try {
      const updated = { ...p, onboardingComplete: true };
      const res = await saveCompanyProfile(user.id, activeProfile, updated, pr);
      if (!res?.ok) throw new Error(res?.error || "could not write the company profile");
      const roleResults = await Promise.all(roles.map((r) => saveJobRequirement(user.id, r, activeProfile)));
      const failed = roles.filter((_, i) => !roleResults[i]?.ok);
      if (failed.length) {
        throw new Error(
          `${failed.length} role(s) failed to save (${failed.map((r) => r.reqCode).join(", ")}): ` +
          (roleResults.find((r) => !r?.ok)?.error || "unknown error")
        );
      }
      // If nothing is marked active yet, adopt the first Active role.
      if (!activeReq) {
        const first = roles.find((r) => r.status === "Active");
        if (first) await makeActive(first.reqCode);
      }
      if (!silent) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
      onSave?.(updated, pr);
      return true;
    } catch (e) {
      setError("Save failed: " + e.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ── Starter kit ────────────────────────────────────────────────────────────
  const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
  const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const [kitBuilding, setKitBuilding] = useState(false);
  const [copied, setCopied] = useState("");

  const copyPrompt = (key, text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(""), 2000);
    });
  };

  const downloadStarterKit = async () => {
    setKitBuilding(true);
    try {
      const zip = new JSZip();

      let apiToken = "";
      try {
        const { data: existing } = await supabase
          .from("user_api_tokens").select("api_token").eq("user_id", user?.id).maybeSingle();
        if (existing?.api_token) {
          apiToken = existing.api_token;
        } else {
          const { data: inserted } = await supabase
            .from("user_api_tokens").insert({ user_id: user?.id }).select("api_token").single();
          apiToken = inserted?.api_token ?? "";
        }
      } catch { /* handled below */ }

      const config = {
        supabase_url:   SUPABASE_URL,
        supabase_key:   SUPABASE_KEY,
        user_id:        user?.id ?? "",
        api_token:      apiToken,
        employer_email: user?.email ?? "",
        company_name:   p.companyName ?? "",
      };
      zip.file("yogyachayan_config.json", JSON.stringify(config, null, 2));

      const STATIC = [
        "folder-instructions.md",
        "QUICK_START.txt",
        "candidates_tracker.xlsx",
        "yogyachayan_schema.sql",
        "scripts/_yc_common.py",
        "scripts/fetch_company_profile.py",
        "scripts/source_candidates.py",
        "scripts/score_candidates.py",
        "scripts/sync_candidates.py",
        "scripts/shortlist_candidate.py",
        "scripts/reject_candidate.py",
        "scripts/pending_outreach.py",
        "scripts/fetch_company_profile.bat",
        "scripts/source_candidates.bat",
        "scripts/score_candidates.bat",
        "scripts/sync_candidates.bat",
        "scripts/shortlist_candidate.bat",
        "scripts/reject_candidate.bat",
        "scripts/pending_outreach.bat",
        "candidates/.gitkeep",
        "reqs/.gitkeep",
      ];
      const missing = [];
      await Promise.all(STATIC.map(async (path) => {
        try {
          const res = await fetch(`/starter-kit/${path}`);
          if (!res.ok) { missing.push(path); return; }
          if (path.endsWith(".xlsx")) zip.file(path, await res.arrayBuffer());
          else                        zip.file(path, await res.text());
        } catch { missing.push(path); }
      }));

      if (!apiToken) {
        alert(
          "⚠️  Your config was saved WITHOUT an API token.\n\n" +
          "The Python scripts will not be able to reach Supabase.\n\n" +
          "Fix: open your YogyaChayan Supabase project → SQL Editor → run yogyachayan_schema.sql, " +
          "then click Download again."
        );
      } else if (missing.length > 0) {
        alert(
          "⚠️  These files couldn't be fetched and are missing from the zip:\n\n" +
          missing.join("\n") +
          "\n\nThis usually means the site hasn't been redeployed yet. Run:\n" +
          "npm run build && netlify deploy --prod --dir=dist\n" +
          "then click Download again."
        );
      }

      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "YogyaChayan_StarterKit.zip"; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert("Could not build starter kit: " + e.message);
    } finally {
      setKitBuilding(false);
    }
  };

  return (
    <div className="space-y-8 pb-8">

      <CompanyProfileBar
        userId={user?.id}
        activeProfile={activeProfile}
        onSwitch={(name) => onProfileSwitch?.(name)}
      />

      {/* ── Company Info ─────────────────────────────────────────────── */}
      <section>
        <SectionTitle>Company Info</SectionTitle>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Company name"><Input value={p.companyName ?? ""} onChange={(e) => set("companyName", e.target.value)} placeholder="Acme Labs Pvt Ltd" /></Field>
            <Field label="HQ location"><Input value={p.hqLocation ?? ""} onChange={(e) => set("hqLocation", e.target.value)} placeholder="Bengaluru, India" /></Field>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Industry">
              <Select value={p.industry ?? ""} onChange={(e) => set("industry", e.target.value)}>
                <option value="">Select…</option>
                {INDUSTRIES.map((i) => <option key={i}>{i}</option>)}
              </Select>
            </Field>
            <Field label="Company size">
              <Select value={p.companySize ?? ""} onChange={(e) => set("companySize", e.target.value)}>
                <option value="">Select…</option>
                {COMPANY_SIZES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
            <Field label="Website"><Input value={p.website ?? ""} onChange={(e) => set("website", e.target.value)} placeholder="https://acmelabs.com" /></Field>
          </div>
          <Field label="About the company" hint="Reused verbatim in outreach emails — write it the way you'd want a candidate to read it.">
            <Textarea rows={4} value={p.about ?? ""} onChange={(e) => set("about", e.target.value)}
              placeholder="Acme Labs builds applied-AI tooling for hospitals across South Asia. 40 people, remote-first, shipping weekly…" />
          </Field>
        </div>
      </section>

      {/* ── Outreach identity ────────────────────────────────────────── */}
      <section>
        <SectionTitle>Outreach Identity</SectionTitle>
        <p className="-mt-2 mb-4 text-sm text-slate-500">
          Outreach goes out <strong>on behalf of the company</strong>, not from a named individual.
          These fields decide how every drafted email opens and signs off.
        </p>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Sends as" hint="The name a candidate sees. Use a team, not a person.">
              <Input
                value={p.senderName ?? ""}
                onChange={(e) => set("senderName", e.target.value)}
                placeholder={p.companyName ? `${p.companyName} Talent Acquisition` : "Talent Acquisition Team"}
              />
            </Field>
            <Field label="Outreach mailbox (From / Reply-to)" hint="A shared mailbox is better than a personal one — replies should reach whoever is on duty.">
              <Input
                value={p.employerEmail ?? user?.email ?? ""}
                onChange={(e) => set("employerEmail", e.target.value)}
                type="email"
                placeholder="careers@yourcompany.com"
              />
            </Field>
          </div>
          <Field
            label="Sign-off block"
            hint="Pasted verbatim at the end of every outreach email. Leave blank and a team + company sign-off is generated for you."
          >
            <Textarea
              rows={4}
              value={p.signature ?? ""}
              onChange={(e) => set("signature", e.target.value)}
              placeholder={
                (p.senderName || (p.companyName ? `${p.companyName} Talent Acquisition` : "Talent Acquisition Team")) +
                (p.companyName ? `\n${p.companyName}` : "") +
                (p.website ? `\n${p.website}` : "")
              }
            />
          </Field>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            YogyaChayan never writes a personal name into a draft. If you want a specific recruiter
            named, put them in the sign-off block above.
          </div>
        </div>
      </section>

      {/* ── Open Roles ───────────────────────────────────────────────── */}
      <section>
        <SectionTitle
          right={
            <button
              type="button"
              onClick={addRole}
              className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 transition"
            >
              + Add open role
            </button>
          }
        >
          Open Roles ({roles.length})
        </SectionTitle>

        {roles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-600">No open roles yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Add one to give YogyaChayan something to source against — job title, must-haves, and the full JD.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {roles.map((r) => (
              <RoleCard
                key={r.reqCode}
                req={r}
                isActiveReq={r.reqCode === activeReq}
                expandedInitially={r.reqCode === newlyAdded}
                onChange={(u) => updateRole(r.reqCode, u)}
                onDelete={() => removeRole(r.reqCode)}
                onMakeActive={() => makeActive(r.reqCode)}
                onSourceAndExport={() => sourceAndExport(r.reqCode)}
                busy={roleBusy === r.reqCode || exporting}
                folderReady={!!dirHandle}
              />
            ))}
          </div>
        )}
        {/* ── Cowork folder: the handoff Cowork actually reads ── */}
        <div className={`mt-4 rounded-xl border p-4 ${dirHandle ? "border-indigo-200 bg-indigo-50" : "border-dashed border-amber-300 bg-amber-50"}`}>
          {dirHandle ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">
                    📁 Cowork folder: <span className="font-mono text-indigo-700">{folderName}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {activeReq
                      ? <>Cowork will source <strong>{activeReq}</strong> on its next run.</>
                      : <>No role is marked <strong>Sourcing now</strong> yet — use <em>Source this &amp; export</em> on the role you want.</>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => activeReq ? sourceAndExport(activeReq) : setError('Pick a role first — click "Source this & export" on the one you want Cowork to work on.')}
                  disabled={exporting || !!roleBusy}
                  className="shrink-0 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                >
                  {exporting || roleBusy ? "Exporting…" : "⬇ Export brief to folder"}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Writes <code className="rounded bg-white px-1">company_profile.md</code>,
                <code className="mx-1 rounded bg-white px-1">active_req.json</code> and
                <code className="rounded bg-white px-1">reqs/JOB-XXX.md</code>. Cowork reads these instead of
                calling Supabase, which its sandbox can't reach. Re-export after any change here.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-amber-900">📁 No Cowork folder connected</p>
              <p className="mt-1 text-xs text-amber-800">
                Cowork reads your roles from files on disk, not from the cloud. Connect the folder you
                extracted the Starter Kit into, then export — otherwise a sourcing run has no JD to score against.
              </p>
              {onConnectFolder && (
                <button
                  type="button"
                  onClick={onConnectFolder}
                  className="mt-3 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  Connect folder
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* ── Sourcing Preferences ─────────────────────────────────────── */}
      <section>
        <SectionTitle>Sourcing Preferences</SectionTitle>
        <div className="space-y-5">
          <Field label="Preferred candidate sources" hint="Where YogyaChayan looks first">
            <ChipMulti options={SOURCE_CHANNELS} value={pr.sourceChannels} onChange={(v) => setP2("sourceChannels", v)} />
          </Field>
          <Field label="Preferred candidate locations" hint="Leave empty to search everywhere">
            <TagInput value={pr.candidateLocations} onChange={(v) => setP2("candidateLocations", v)} placeholder="India, Remote (APAC), Berlin…" />
          </Field>
          <Field label="Experience level">
            <ChipMulti options={EXPERIENCE_LEVELS} value={pr.experienceLevels} onChange={(v) => setP2("experienceLevels", v)} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Open to candidates currently employed?">
              <Select value={pr.openToEmployed} onChange={(e) => setP2("openToEmployed", e.target.value)}>
                <option>Yes</option><option>No</option><option>Doesn't matter</option>
              </Select>
            </Field>
          </div>
        </div>
      </section>

      {/* ── Cowork Prompt ────────────────────────────────────────────── */}
      <section>
        <SectionTitle>Cowork Prompt</SectionTitle>
        <p className="text-sm text-slate-500 mb-4">
          Open a Cowork session with your YogyaChayan folder connected, paste this prompt, and Claude runs
          the complete sourcing loop — draft outreach, source, score, shortlist, sync.
        </p>
        <div className="border border-indigo-200 rounded-xl p-4 bg-indigo-50">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-indigo-900">Full sourcing run</p>
            <button
              type="button"
              onClick={() => copyPrompt("main", YOGYACHAYAN_PROMPT)}
              className={`shrink-0 text-xs px-3 py-1.5 rounded-lg font-medium transition ${
                copied === "main"
                  ? "bg-green-100 text-green-700 border border-green-200"
                  : "bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-100"
              }`}
            >
              {copied === "main" ? "✓ Copied" : "Copy prompt"}
            </button>
          </div>
          <pre className="text-xs text-indigo-900 bg-white border border-indigo-100 rounded-lg p-3 whitespace-pre-wrap leading-relaxed font-sans max-h-80 overflow-y-auto">{YOGYACHAYAN_PROMPT}</pre>
        </div>
      </section>

      {/* ── Starter kit ──────────────────────────────────────────────── */}
      <section>
        <SectionTitle>Cowork Desktop Setup</SectionTitle>
        <div className="bg-slate-50 rounded-xl p-4 space-y-3">
          <p className="text-sm text-slate-600">
            Download the complete starter kit — your config, <code className="bg-white px-1 rounded border text-xs">folder-instructions.md</code>,
            all seven scripts, the candidate tracker, and the folder structure — in one zip. Extract it to create
            or restore your local YogyaChayan folder at any time.
          </p>
          <button type="button" onClick={downloadStarterKit} disabled={kitBuilding}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm px-4 py-2 rounded-lg font-medium transition disabled:opacity-60">
            {kitBuilding ? "⏳ Building zip…" : "⬇️ Download Full Starter Kit"}
          </button>
        </div>
      </section>

      {/* ── Save ─────────────────────────────────────────────────────── */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{error}</div>
      )}
      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
        <p className="text-xs text-slate-400">Saved to your cloud profile — Cowork picks it up on the next run.</p>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-6 py-2.5 rounded-lg transition disabled:opacity-60 flex items-center gap-2"
        >
          {saving ? "Saving…" : saved ? "✅ Saved!" : "Save Company & Roles"}
        </button>
      </div>
    </div>
  );
}
