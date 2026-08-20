/**
 * Onboarding.jsx — 6-step employer setup wizard for YogyaChayan.
 * Steps: Welcome → Company Profile → First Job Requirement →
 *        Sourcing Preferences → Download Starter Kit → You're ready
 */
import React, { useState, useRef } from "react";
import JSZip from "jszip";
import { supabase } from "./supabase.js";
import { saveCompanyProfile, saveJobRequirement, setActiveReq } from "./db.js";
import { YOGYACHAYAN_PROMPT, YOGYACHAYAN_QUICK_PROMPT } from "./coworkPrompt.js";

// ── Inline tag input ──────────────────────────────────────────────────────────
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
          <button type="button" onClick={(e) => { e.stopPropagation(); remove(tag); }} className="text-indigo-500 hover:text-indigo-800 leading-none">×</button>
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

// ── Multi-select chip row ─────────────────────────────────────────────────────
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

// ── Field helpers ─────────────────────────────────────────────────────────────
const Field = ({ label, hint, children }) => (
  <div>
    <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
    {hint && <p className="text-xs text-slate-500 mb-1.5">{hint}</p>}
    {children}
  </div>
);

const Input = (props) => (
  <input
    {...props}
    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition placeholder:text-slate-400"
  />
);

const Select = ({ children, ...props }) => (
  <select
    {...props}
    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition bg-white"
  >
    {children}
  </select>
);

const Textarea = (props) => (
  <textarea
    {...props}
    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400 transition placeholder:text-slate-400 resize-y"
  />
);

// ── Constants ─────────────────────────────────────────────────────────────────
const STEPS = [
  "Welcome",
  "Company Profile",
  "First Job Requirement",
  "Sourcing Preferences",
  "Starter Kit",
  "You're ready",
];

export const INDUSTRIES  = ["Technology", "Finance", "Healthcare", "Education", "E-commerce", "Other"];
export const COMPANY_SIZES = ["1–10", "11–50", "51–200", "201–1000", "1000+"];
export const SOURCE_CHANNELS = [
  "LinkedIn", "GitHub", "Portfolio sites", "Google Scholar",
  "Twitter/X", "Company blogs", "Stack Overflow", "ResearchGate",
];
export const EXPERIENCE_LEVELS = [
  "Fresher", "Junior (1–3 yrs)", "Mid (3–6 yrs)", "Senior (6–10 yrs)", "Lead/Principal (10+ yrs)",
];

const EMPTY_PROFILE = {
  onboardingComplete: false,
  // Company
  companyName: "", industry: "", companySize: "", website: "", hqLocation: "", about: "",
  employerEmail: "",
  // First job requirement
  reqCode: "JOB-001",
  jobTitle: "", department: "", workMode: "Remote", locations: [],
  mustHave: [], niceToHave: [], dealBreakers: [],
  scoreThreshold: 70, dailySourceCap: 20, jdText: "",
  // Sourcing preferences
  sourceChannels: ["LinkedIn", "GitHub"],
  candidateLocations: [],
  experienceLevels: [],
  openToEmployed: "Doesn't matter",
};

// ── Main component ────────────────────────────────────────────────────────────
export default function Onboarding({ user, onComplete }) {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState({
    ...EMPTY_PROFILE,
    employerEmail: user?.email ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = (key, val) => setProfile((p) => ({ ...p, [key]: val }));

  const next = () => { setError(""); setStep((s) => Math.min(s + 1, STEPS.length - 1)); };
  const back = () => { setError(""); setStep((s) => Math.max(s - 1, 0)); };

  // ── Persist company profile + first job requirement ────────────────────────
  const persist = async () => {
    const finalProfile = { ...profile, onboardingComplete: true };
    const PREF_KEYS = ["sourceChannels", "candidateLocations", "experienceLevels", "openToEmployed"];
    const prefs = Object.fromEntries(PREF_KEYS.map((k) => [k, finalProfile[k]]));
    const profileData = Object.fromEntries(
      Object.entries(finalProfile).filter(([k]) => !PREF_KEYS.includes(k))
    );
    const res = await saveCompanyProfile(user.id, "Main", profileData, prefs);
    if (!res?.ok) {
      throw new Error(
        (res?.error || "could not write the company profile") +
        " — check that yogyachayan_schema.sql has been run in your Supabase project."
      );
    }
    if (finalProfile.jobTitle.trim()) {
      const reqRes = await saveJobRequirement(user.id, {
        reqCode:        finalProfile.reqCode || "JOB-001",
        title:          finalProfile.jobTitle,
        department:     finalProfile.department,
        workMode:       finalProfile.workMode,
        locations:      finalProfile.locations,
        jdText:         finalProfile.jdText,
        mustHave:       finalProfile.mustHave,
        niceToHave:     finalProfile.niceToHave,
        dealBreakers:   finalProfile.dealBreakers,
        scoreThreshold: finalProfile.scoreThreshold,
        dailySourceCap: finalProfile.dailySourceCap,
        status:         "Active",
      }, "Main");
      if (!reqRes?.ok) throw new Error(reqRes?.error || "could not save the job requirement");
      await setActiveReq(user.id, finalProfile.reqCode || "JOB-001");
    }
    return finalProfile;
  };

  const complete = async () => {
    setSaving(true);
    setError("");
    try {
      const finalProfile = await persist();
      onComplete(finalProfile);
    } catch (e) {
      setError("Failed to save: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  // ── Starter kit ────────────────────────────────────────────────────────────
  const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
  const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const [kitDownloading, setKitDownloading] = useState(false);
  const [kitDone, setKitDone] = useState(false);
  const [copied, setCopied] = useState("");

  const copyPrompt = (key, text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(""), 2500);
    });
  };

  const downloadStarterKit = async () => {
    setKitDownloading(true);
    setError("");
    try {
      // Persist first, so the kit and the cloud agree on what the open role is.
      await persist();

      const zip = new JSZip();

      // 1. Permanent API token (generated server-side in user_api_tokens)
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
      } catch { /* schema not run yet — warn below */ }

      const config = {
        supabase_url:   SUPABASE_URL,
        supabase_key:   SUPABASE_KEY,
        user_id:        user?.id ?? "",
        api_token:      apiToken,
        employer_email: user?.email ?? "",
        company_name:   profile.companyName ?? "",
      };

      if (!apiToken) {
        setError(
          "⚠️ Config saved without an API token — fetch_company_profile.py will not be able to connect. " +
          "Fix: run yogyachayan_schema.sql in your Supabase SQL Editor, then click Download again."
        );
      }

      zip.file("yogyachayan_config.json", JSON.stringify(config, null, 2));

      // 2. Static files served from public/starter-kit/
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
      if (missing.length > 0 && apiToken) {
        setError(`⚠️ These files couldn't be fetched: ${missing.join(", ")}. The site may need a redeploy first.`);
      }

      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "YogyaChayan_StarterKit.zip";
      a.click();
      URL.revokeObjectURL(url);
      setKitDone(true);
    } catch (e) {
      setError("Download failed: " + e.message);
    } finally {
      setKitDownloading(false);
    }
  };

  // ── Step renderer ──────────────────────────────────────────────────────────
  const renderStep = () => {
    switch (step) {

      // ── Step 0: Welcome ──────────────────────────────────────────────────
      case 0: return (
        <div className="text-center space-y-6">
          <div className="w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center mx-auto">
            <span className="text-4xl">🎯</span>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-800">Find your next great hire with AI</h2>
            <p className="text-slate-500 mt-2 max-w-md mx-auto">
              YogyaChayan sources, scores, and shortlists candidates automatically — you make the final call.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 max-w-sm mx-auto text-sm">
            {[["🔎", "Smart sourcing", "Candidates matched to your JD"],
              ["📊", "Objective scoring", "0–100 against must-haves"],
              ["✉️", "Drafted outreach", "Personalised, never auto-sent"],
            ].map(([icon, title, desc]) => (
              <div key={title} className="bg-slate-50 rounded-xl p-3 text-center">
                <div className="text-2xl mb-1">{icon}</div>
                <div className="font-semibold text-slate-700 text-xs">{title}</div>
                <div className="text-slate-500 text-xs mt-0.5">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      );

      // ── Step 1: Company Profile ──────────────────────────────────────────
      case 1: return (
        <div className="space-y-4">
          <Field label="Company name *">
            <Input value={profile.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="Acme Labs Pvt Ltd" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Industry">
              <Select value={profile.industry} onChange={(e) => set("industry", e.target.value)}>
                <option value="">Select…</option>
                {INDUSTRIES.map((i) => <option key={i}>{i}</option>)}
              </Select>
            </Field>
            <Field label="Company size">
              <Select value={profile.companySize} onChange={(e) => set("companySize", e.target.value)}>
                <option value="">Select…</option>
                {COMPANY_SIZES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Company website">
              <Input value={profile.website} onChange={(e) => set("website", e.target.value)} type="url" placeholder="https://acmelabs.com" />
            </Field>
            <Field label="HQ location">
              <Input value={profile.hqLocation} onChange={(e) => set("hqLocation", e.target.value)} placeholder="Bengaluru, India" />
            </Field>
          </div>
          <Field label="About the company" hint="2–4 sentences. YogyaChayan reuses this verbatim in outreach emails, so write it the way you'd want a candidate to read it.">
            <Textarea
              rows={4}
              value={profile.about}
              onChange={(e) => set("about", e.target.value)}
              placeholder="Acme Labs builds applied-AI tooling for hospitals across South Asia. We're a 40-person team, remote-first, and ship to production every week…"
            />
          </Field>
        </div>
      );

      // ── Step 2: First Job Requirement ────────────────────────────────────
      case 2: return (
        <div className="space-y-4">
          <div className="rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2 text-xs text-indigo-800">
            This becomes <strong>{profile.reqCode}</strong> — your first open role. You can add more from
            the Open Roles tab once setup is done.
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Job title *">
              <Input value={profile.jobTitle} onChange={(e) => set("jobTitle", e.target.value)} placeholder="Senior ML Engineer" />
            </Field>
            <Field label="Department">
              <Input value={profile.department} onChange={(e) => set("department", e.target.value)} placeholder="Engineering / AI Research" />
            </Field>
          </div>
          <Field label="Work mode">
            <div className="flex gap-2">
              {["Remote", "Hybrid", "On-site"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set("workMode", m)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    profile.workMode === m
                      ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
                      : "bg-white border-slate-300 text-slate-600 hover:border-indigo-400"
                  }`}
                >{m}</button>
              ))}
            </div>
          </Field>
          <Field label="Location(s)" hint="Press Enter or comma after each location">
            <TagInput value={profile.locations} onChange={(v) => set("locations", v)} placeholder="Bengaluru, Remote (India), Pune…" />
          </Field>
          <Field label="Must-have skills" hint="A candidate missing any of these is skipped">
            <TagInput value={profile.mustHave} onChange={(v) => set("mustHave", v)} placeholder="PyTorch, LLM fine-tuning, production ML…" />
          </Field>
          <Field label="Nice-to-have skills" hint="These boost the score but aren't required">
            <TagInput value={profile.niceToHave} onChange={(v) => set("niceToHave", v)} placeholder="RAG, Kubernetes, published research…" />
          </Field>
          <Field label="Deal-breakers" hint="Never shortlist a candidate who hits any of these, however well they score">
            <TagInput value={profile.dealBreakers} onChange={(v) => set("dealBreakers", v)} placeholder="No AI/ML experience, requires visa sponsorship…" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Score threshold (0–100)" hint="Shortlist at or above this score">
              <div className="flex items-center gap-3">
                <input
                  type="range" min="0" max="100" step="5"
                  value={profile.scoreThreshold}
                  onChange={(e) => set("scoreThreshold", +e.target.value)}
                  className="flex-1 accent-indigo-600"
                />
                <span className="w-10 text-center font-semibold text-indigo-700">{profile.scoreThreshold}</span>
              </div>
            </Field>
            <Field label="Daily sourcing cap" hint="Max new candidates per run">
              <Input
                type="number" min="1" max="100"
                value={profile.dailySourceCap}
                onChange={(e) => set("dailySourceCap", +e.target.value)}
              />
            </Field>
          </div>
          <Field label="Paste the full job description" hint="Optional, but scoring is markedly better with the real JD than with skill lists alone.">
            <Textarea
              rows={7}
              value={profile.jdText}
              onChange={(e) => set("jdText", e.target.value)}
              placeholder="Paste the complete JD here — responsibilities, requirements, team context, compensation band…"
            />
          </Field>
        </div>
      );

      // ── Step 3: Sourcing Preferences ─────────────────────────────────────
      case 3: return (
        <div className="space-y-5">
          <Field label="Preferred candidate sources" hint="Where YogyaChayan looks first">
            <ChipMulti options={SOURCE_CHANNELS} value={profile.sourceChannels} onChange={(v) => set("sourceChannels", v)} />
          </Field>
          <Field label="Preferred candidate locations" hint="Leave empty to search everywhere">
            <TagInput value={profile.candidateLocations} onChange={(v) => set("candidateLocations", v)} placeholder="India, Remote (APAC), Berlin…" />
          </Field>
          <Field label="Experience level">
            <ChipMulti options={EXPERIENCE_LEVELS} value={profile.experienceLevels} onChange={(v) => set("experienceLevels", v)} />
          </Field>
          <Field label="Open to candidates who are currently employed?">
            <Select value={profile.openToEmployed} onChange={(e) => set("openToEmployed", e.target.value)}>
              <option>Yes</option>
              <option>No</option>
              <option>Doesn't matter</option>
            </Select>
          </Field>
        </div>
      );

      // ── Step 4: Download Starter Kit ─────────────────────────────────────
      case 4: return (
        <div className="space-y-4">
          <div className="text-center space-y-1 pb-1">
            <div className="text-3xl">🖥️</div>
            <h3 className="font-semibold text-slate-800">Connect Claude Cowork to your hiring pipeline</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Cowork runs on your computer and reads your company profile from the cloud.
              Four steps, once — then every sourcing run is one prompt.
            </p>
          </div>

          {/* Step A — Download */}
          <div className={`rounded-xl border-2 p-4 space-y-3 transition-colors ${kitDone ? "border-green-300 bg-green-50" : "border-indigo-200 bg-indigo-50"}`}>
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 bg-indigo-600 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">1</span>
              <p className="font-semibold text-slate-800 text-sm">Download your Starter Kit</p>
            </div>
            <p className="text-xs text-slate-600 ml-9">
              One ZIP with your connection config, all seven scripts, the candidate tracker,
              the pipeline instructions, and a Quick Start guide.
            </p>
            <div className="ml-9">
              <button
                type="button"
                onClick={downloadStarterKit}
                disabled={kitDownloading}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm px-5 py-2.5 rounded-lg font-semibold transition flex items-center gap-2"
              >
                {kitDownloading ? "⏳ Preparing…" : kitDone ? "✅ Downloaded!" : "⬇️ Download Starter Kit (.zip)"}
              </button>
            </div>
            {kitDone && (
              <p className="text-xs text-green-700 ml-9">
                ✅ <strong>YogyaChayan_StarterKit.zip</strong> saved to your Downloads folder.
              </p>
            )}
          </div>

          {/* Step B — Extract */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 bg-indigo-600 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">2</span>
              <p className="font-semibold text-slate-800 text-sm">Create your folder and extract the ZIP</p>
            </div>
            <div className="ml-9 space-y-2 text-xs text-slate-600">
              <p>Create a folder anywhere on your computer — this is your permanent YogyaChayan workspace:</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                  <p className="font-semibold text-slate-500 mb-0.5">Windows</p>
                  <code className="text-indigo-700">C:\Users\You\Documents\YogyaChayan\</code>
                </div>
                <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
                  <p className="font-semibold text-slate-500 mb-0.5">Mac / Linux</p>
                  <code className="text-indigo-700">~/Documents/YogyaChayan/</code>
                </div>
              </div>
              <p>Extract the ZIP <strong>into that folder</strong>. You should end up with:</p>
              <pre className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-700 leading-relaxed">{`YogyaChayan/
├── yogyachayan_config.json           ← your connection file
├── folder-instructions.md          ← sourcing rules for Cowork
├── candidates_tracker.xlsx         ← the candidate pipeline log
├── QUICK_START.txt                 ← offline reference guide
├── yogyachayan_schema.sql            ← Supabase schema (already run)
├── scripts/
│   ├── fetch_company_profile.py    ← sync company + open roles
│   ├── source_candidates.py        ← build the search query list
│   ├── score_candidates.py         ← score sourced candidates vs the JD
│   ├── shortlist_candidate.py      ← CAND-XXX → Shortlisted
│   ├── reject_candidate.py         ← CAND-XXX → Rejected
│   ├── pending_outreach.py         ← who is awaiting outreach
│   └── sync_candidates.py          ← push tracker to the dashboard
├── reqs/                           ← one .md per open role (generated)
└── candidates/                     ← one subfolder per candidate

After the first run you'll also see company_profile.md,
active_req.json and source_queue.json in the root.`}</pre>
            </div>
          </div>

          {/* Step C — pip install */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 bg-indigo-600 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">3</span>
              <p className="font-semibold text-slate-800 text-sm">Install the Python dependencies <span className="font-normal text-slate-400">(one-time, ~10 seconds)</span></p>
            </div>
            <div className="ml-9 space-y-2 text-xs text-slate-600">
              <p>Open a terminal (Command Prompt on Windows, Terminal on Mac) and run:</p>
              <pre className="bg-slate-800 text-green-300 px-4 py-2.5 rounded-lg">pip install supabase openpyxl</pre>
              <p className="text-slate-400">Those are the only external packages needed. Python 3.8+ required.</p>
            </div>
          </div>

          {/* Step D — Connect */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 bg-indigo-600 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">4</span>
              <p className="font-semibold text-slate-800 text-sm">Connect the folder to Claude Cowork and start</p>
            </div>
            <ol className="ml-9 space-y-1.5 text-xs text-slate-600 list-none">
              {[
                ["Open the Claude desktop app.", ""],
                ['In Cowork mode, click the folder icon / "Add folder".', ""],
                ["Select your YogyaChayan folder.", "Cowork reads folder-instructions.md automatically from now on."],
                ["Paste one of the prompts below to start your first sourcing run:", ""],
              ].map(([text, sub], i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-4 h-4 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                  <span>{text}{sub && <span className="block text-slate-400 mt-0.5">{sub}</span>}</span>
                </li>
              ))}
            </ol>

            <div className="ml-9 space-y-2">
              {[
                { key: "quick", label: "Quick start", prompt: YOGYACHAYAN_QUICK_PROMPT },
                { key: "full",  label: "Full sourcing prompt (paste this on first run)", prompt: YOGYACHAYAN_PROMPT },
              ].map(({ key, label, prompt }) => (
                <div key={key} className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</p>
                    <button
                      type="button"
                      onClick={() => copyPrompt(key, prompt)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md transition ${
                        copied === key ? "bg-green-100 text-green-700" : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                      }`}
                    >
                      {copied === key ? "✅ Copied!" : "📋 Copy"}
                    </button>
                  </div>
                  <pre className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3 whitespace-pre-wrap leading-relaxed font-sans max-h-48 overflow-y-auto">{prompt}</pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      );

      // ── Step 5: You're ready ─────────────────────────────────────────────
      case 5: return (
        <div className="space-y-5">
          <div className="text-center space-y-2">
            <div className="text-4xl">🎉</div>
            <h3 className="text-xl font-bold text-slate-800">You're ready to start sourcing</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Here's what YogyaChayan now knows. Everything is editable later from the Company tab.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
            {[
              ["Company",        profile.companyName || "—"],
              ["Industry / size", [profile.industry, profile.companySize].filter(Boolean).join(" · ") || "—"],
              ["HQ",             profile.hqLocation || "—"],
              ["First open role", profile.jobTitle ? `${profile.reqCode} — ${profile.jobTitle} (${profile.workMode})` : "— none added —"],
              ["Must-haves",     profile.mustHave.length ? profile.mustHave.join(", ") : "—"],
              ["Deal-breakers",  profile.dealBreakers.length ? profile.dealBreakers.join(", ") : "—"],
              ["Shortlist at",   `${profile.scoreThreshold}+ / 100`],
              ["Daily cap",      `${profile.dailySourceCap} new candidates per run`],
              ["Sourcing from",  profile.sourceChannels.length ? profile.sourceChannels.join(", ") : "—"],
              ["Experience",     profile.experienceLevels.length ? profile.experienceLevels.join(", ") : "Any"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4 px-4 py-2.5">
                <span className="w-36 shrink-0 text-slate-500">{k}</span>
                <span className="font-medium text-slate-800 break-words min-w-0">{v}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
              <p className="font-semibold text-indigo-900 mb-1">📋 Candidate Board</p>
              <p className="text-xs text-indigo-800/80">
                Every sourced candidate with score, matched skills and status. Populates
                after your first Cowork run syncs.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="font-semibold text-slate-700 mb-1">🗂 Open Roles</p>
              <p className="text-xs text-slate-500">
                Add more requisitions, edit JDs, adjust thresholds and caps per role.
              </p>
            </div>
          </div>

          <p className="text-center text-xs text-slate-400">
            Click Finish to open your candidate board.
          </p>
        </div>
      );

      default: return null;
    }
  };

  const isLastStep = step === STEPS.length - 1;
  const canProceed =
    (step !== 1 || profile.companyName.trim()) &&
    (step !== 2 || profile.jobTitle.trim());

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        {/* Progress */}
        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <span className="text-xs font-medium text-slate-500">Step {step + 1} of {STEPS.length}</span>
            <span className="text-xs font-medium text-indigo-600">{STEPS[step]}</span>
          </div>
          <div className="h-1.5 bg-slate-200 rounded-full">
            <div
              className="h-1.5 bg-indigo-500 rounded-full transition-all duration-300"
              style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }}
            />
          </div>
          <div className="flex justify-between mt-2">
            {STEPS.map((s, i) => (
              <button
                key={s}
                type="button"
                onClick={() => i < step && setStep(i)}
                className={`text-xs transition-colors ${
                  i < step ? "text-indigo-600 cursor-pointer hover:underline" :
                  i === step ? "text-slate-700 font-medium" : "text-slate-400 cursor-default"
                }`}
                disabled={i > step}
              >
                {i < step ? "✓" : i === step ? "●" : "○"}
              </button>
            ))}
          </div>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-6 md:p-8">
          {step > 0 && <h2 className="text-xl font-bold text-slate-800 mb-5">{STEPS[step]}</h2>}
          {renderStep()}

          {error && (
            <div className="mt-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
              {error}
            </div>
          )}

          {/* Navigation */}
          <div className="flex justify-between mt-8">
            <button
              type="button"
              onClick={back}
              className={`px-5 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-600 hover:bg-slate-50 transition ${step === 0 ? "invisible" : ""}`}
            >
              ← Back
            </button>

            {isLastStep ? (
              <button
                type="button"
                onClick={complete}
                disabled={saving}
                className="px-6 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-60"
              >
                {saving ? "Saving…" : "🎉 Finish Setup"}
              </button>
            ) : (
              <button
                type="button"
                onClick={next}
                disabled={!canProceed}
                className="px-6 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition disabled:opacity-60"
              >
                {step === 0 ? "Let's get started →" : "Continue →"}
              </button>
            )}
          </div>

          {step === 0 && (
            <p className="text-center text-xs text-slate-400 mt-4">
              Already set up?{" "}
              <button type="button" onClick={() => onComplete(null)} className="text-indigo-500 hover:underline">
                Skip to the candidate board
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
