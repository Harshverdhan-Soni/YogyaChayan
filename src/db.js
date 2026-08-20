/**
 * db.js — Supabase persistence layer for YogyaChayan
 *
 * Three tables back the app:
 *   company_profiles    — employer identity (one row per company profile)
 *   job_requirements    — one row per open role
 *   candidate_pipeline  — every sourced candidate (written by the Python scripts,
 *                         read + status-edited by the web app)
 *
 * Strategy: localStorage for instant reads (no loading spinner),
 * Supabase for cloud persistence (survives device/browser changes).
 *
 * No function throws to the caller — reads return null/[] on failure, and the
 * write helpers (saveCompanyProfile, saveJobRequirement, upsertCandidates,
 * updateCandidate) return { ok, error } so the UI can show a real failure
 * instead of a false "Saved!".
 */
import { supabase } from "./supabase.js";

const err = (fn, e) => console.warn(`[db.${fn}]`, e?.message ?? e);

// ── Company Profiles ─────────────────────────────────────────────────────────

/** List every company profile for a user. */
export async function listProfiles(userId) {
  try {
    const { data, error } = await supabase
      .from("company_profiles")
      .select("profile_id, profile_name, company_name, is_default, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data ?? [];
  } catch (e) { err("listProfiles", e); return []; }
}

const PROFILE_COLS =
  "profile_id, profile_name, company_name, industry, company_size, website, hq_location, about, is_default, data, preferences";

/** Fetch one company profile by name. */
export async function fetchCompanyProfile(userId, profileName = "Main") {
  try {
    const { data, error } = await supabase
      .from("company_profiles")
      .select(PROFILE_COLS)
      .eq("user_id", userId)
      .eq("profile_name", profileName)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    return data ?? null;
  } catch (e) { err("fetchCompanyProfile", e); return null; }
}

/** Fetch the default company profile (used on login). */
export async function fetchDefaultProfile(userId) {
  try {
    const { data, error } = await supabase
      .from("company_profiles")
      .select(PROFILE_COLS)
      .eq("user_id", userId)
      .eq("is_default", true)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    if (data) return data;

    const { data: first, error: e2 } = await supabase
      .from("company_profiles")
      .select(PROFILE_COLS)
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (e2 && e2.code !== "PGRST116") throw e2;
    return first ?? null;
  } catch (e) { err("fetchDefaultProfile", e); return null; }
}

/**
 * Save (upsert) a company profile.
 * The top-level company columns are promoted out of `profileData` so they are
 * queryable in SQL; everything else rides along in the `data` JSONB column.
 */
export async function saveCompanyProfile(userId, profileName, profileData, preferences) {
  try {
    const p = profileData ?? {};
    const { error } = await supabase
      .from("company_profiles")
      .upsert({
        user_id:      userId,
        profile_name: profileName,
        company_name: p.companyName || profileName || "My company",
        industry:     p.industry     ?? null,
        company_size: p.companySize  ?? null,
        website:      p.website      ?? null,
        hq_location:  p.hqLocation   ?? null,
        about:        p.about        ?? null,
        data:         p,
        preferences:  preferences ?? {},
        updated_at:   new Date().toISOString(),
      }, { onConflict: "user_id,profile_name" });
    if (error) throw error;
    return { ok: true };
  } catch (e) { err("saveCompanyProfile", e); return { ok: false, error: e?.message ?? String(e) }; }
}

/** Create a new blank company profile. */
export async function createCompanyProfile(userId, profileName) {
  try {
    const { data, error } = await supabase
      .from("company_profiles")
      .insert({
        user_id:      userId,
        profile_name: profileName,
        company_name: profileName,
        is_default:   false,
        data:         { onboardingComplete: true, companyName: profileName },
        preferences:  {},
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  } catch (e) { err("createCompanyProfile", e); return null; }
}

/** Delete a company profile (the UI blocks deleting the last one). */
export async function deleteCompanyProfile(userId, profileName) {
  try {
    const { error } = await supabase
      .from("company_profiles")
      .delete()
      .eq("user_id", userId)
      .eq("profile_name", profileName);
    if (error) throw error;
  } catch (e) { err("deleteCompanyProfile", e); }
}

/** Mark one profile as the default; clears the flag on all others first. */
export async function setDefaultProfile(userId, profileName) {
  try {
    await supabase.from("company_profiles").update({ is_default: false }).eq("user_id", userId);
    const { error } = await supabase
      .from("company_profiles")
      .update({ is_default: true })
      .eq("user_id", userId)
      .eq("profile_name", profileName);
    if (error) throw error;
  } catch (e) { err("setDefaultProfile", e); }
}

/** Convenience: merged data + preferences for the default profile. */
export async function fetchProfile(userId) {
  const row = await fetchDefaultProfile(userId);
  if (!row) return null;
  return { ...(row.data ?? {}), ...(row.preferences ?? {}) };
}

// ── Job Requirements (open roles) ────────────────────────────────────────────

const REQ_COLS =
  "job_req_id, profile_name, req_code, title, department, work_mode, location, jd_text, " +
  "must_have_skills, nice_to_have, deal_breakers, score_threshold, daily_source_cap, status, created_at";

/** List every open role for a company profile. */
export async function fetchJobRequirements(userId, profileName = "Main") {
  try {
    const { data, error } = await supabase
      .from("job_requirements")
      .select(REQ_COLS)
      .eq("user_id", userId)
      .eq("profile_name", profileName)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data ?? [];
  } catch (e) { err("fetchJobRequirements", e); return []; }
}

/** Next free JOB-XXX code for this user. */
export async function nextReqCode(userId) {
  try {
    const { data } = await supabase
      .from("job_requirements")
      .select("req_code")
      .eq("user_id", userId);
    const nums = (data ?? [])
      .map((r) => /^JOB-(\d+)$/i.exec(String(r.req_code ?? "")))
      .filter(Boolean)
      .map((m) => Number(m[1]));
    const next = nums.length ? Math.max(...nums) + 1 : 1;
    return `JOB-${String(next).padStart(3, "0")}`;
  } catch (e) { err("nextReqCode", e); return "JOB-001"; }
}

/** Create or update one open role. Keyed on (user_id, req_code). */
export async function saveJobRequirement(userId, req, profileName = "Main", profileId = null) {
  try {
    const row = {
      user_id:          userId,
      profile_name:     profileName,
      req_code:         req.reqCode,
      title:            req.title || "Untitled role",
      department:       req.department  || null,
      work_mode:        req.workMode    || null,
      location:         Array.isArray(req.locations) ? req.locations.join(", ") : (req.location || null),
      jd_text:          req.jdText      || null,
      must_have_skills: req.mustHave    ?? [],
      nice_to_have:     req.niceToHave  ?? [],
      deal_breakers:    req.dealBreakers ?? [],
      score_threshold:  Number(req.scoreThreshold ?? 70),
      daily_source_cap: Number(req.dailySourceCap ?? 20),
      status:           req.status || "Active",
      updated_at:       new Date().toISOString(),
    };
    if (profileId) row.profile_id = profileId;
    const { error } = await supabase
      .from("job_requirements")
      .upsert(row, { onConflict: "user_id,req_code" });
    if (error) throw error;
    return { ok: true };
  } catch (e) { err("saveJobRequirement", e); return { ok: false, error: e?.message ?? String(e) }; }
}

/** Delete one open role by its JOB-XXX code. */
export async function deleteJobRequirement(userId, reqCode) {
  try {
    const { error } = await supabase
      .from("job_requirements")
      .delete()
      .eq("user_id", userId)
      .eq("req_code", reqCode);
    if (error) throw error;
  } catch (e) { err("deleteJobRequirement", e); }
}

// ── Candidate Pipeline ───────────────────────────────────────────────────────

const CAND_COLS =
  "candidate_id, candidate_ref, job_req_id, profile_name, full_name, current_title, location, " +
  "work_mode, profile_url, resume_url, email, phone, score, status, notes, skills_matched, " +
  "skills_missing, years_experience, experience_level, source, outreach_draft, has_draft, " +
  "outreach_sent_date, interview_date, last_updated, created_at";

/** Map a DB row to the shape the candidate board renders. */
const toCandidate = (r) => ({
  id:             r.candidate_id,
  ref:            r.candidate_ref,
  jobReqId:       r.job_req_id,
  name:           r.full_name ?? "",
  title:          r.current_title ?? "",
  location:       r.location ?? "",
  workMode:       r.work_mode ?? "",
  profileUrl:     r.profile_url ?? "",
  resumeUrl:      r.resume_url ?? "",
  email:          r.email ?? "",
  phone:          r.phone ?? "",
  score:          Number(r.score ?? 0),
  status:         r.status ?? "Sourced",
  notes:          r.notes ?? "",
  skillsMatched:  r.skills_matched ?? [],
  skillsMissing:  r.skills_missing ?? [],
  yearsExperience: r.years_experience ?? "",
  experienceLevel: r.experience_level ?? "",
  source:         r.source ?? "",
  outreachDraft:  r.outreach_draft ?? "",
  hasDraft:       !!r.has_draft,
  outreachSentDate: r.outreach_sent_date ?? "",
  interviewDate:  r.interview_date ?? "",
  lastUpdated:    r.last_updated ?? "",
  createdAt:      r.created_at ?? "",
});

/** Fetch the whole candidate pipeline for a company profile. */
export async function fetchCandidates(userId, profileName = "Main") {
  try {
    const { data, error } = await supabase
      .from("candidate_pipeline")
      .select(CAND_COLS)
      .eq("user_id", userId)
      .eq("profile_name", profileName)
      .order("score", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(toCandidate);
  } catch (e) { err("fetchCandidates", e); return null; }
}

/** Patch one candidate (status change, note, outreach draft…). */
export async function updateCandidate(userId, candidateId, patch) {
  try {
    const row = { last_updated: new Date().toISOString() };
    if (patch.status         !== undefined) row.status             = patch.status;
    if (patch.notes          !== undefined) row.notes              = patch.notes;
    if (patch.score          !== undefined) row.score              = Number(patch.score);
    if (patch.outreachDraft  !== undefined) row.outreach_draft     = patch.outreachDraft;
    if (patch.outreachSentDate !== undefined) row.outreach_sent_date = patch.outreachSentDate || null;
    if (patch.interviewDate  !== undefined) row.interview_date     = patch.interviewDate || null;
    if (patch.email          !== undefined) row.email              = patch.email;

    const { error } = await supabase
      .from("candidate_pipeline")
      .update(row)
      .eq("user_id", userId)
      .eq("candidate_id", candidateId);
    if (error) throw error;
    return { ok: true };
  } catch (e) { err("updateCandidate", e); return { ok: false, error: e?.message ?? String(e) }; }
}

/** Insert candidates imported from a local candidates_tracker.xlsx. */
export async function upsertCandidates(userId, candidates, profileName = "Main") {
  try {
    if (!candidates?.length) return { ok: true, count: 0 };
    const rows = candidates.map((c) => ({
      user_id:        userId,
      profile_name:   profileName,
      candidate_ref:  c.ref,
      job_req_id:     c.jobReqId || null,
      full_name:      c.name || null,
      current_title:  c.title || null,
      location:       c.location || null,
      work_mode:      c.workMode || null,
      profile_url:    c.profileUrl || null,
      resume_url:     c.resumeUrl || null,
      email:          c.email || null,
      phone:          c.phone || null,
      score:          Number(c.score ?? 0),
      status:         c.status || "Sourced",
      notes:          c.notes || null,
      skills_matched: c.skillsMatched ?? [],
      skills_missing: c.skillsMissing ?? [],
      years_experience: c.yearsExperience || null,
      experience_level: c.experienceLevel || null,
      source:         c.source || null,
      outreach_draft: c.outreachDraft || null,
      has_draft:      !!c.hasDraft,
      last_updated:   new Date().toISOString(),
    }));
    const { error } = await supabase
      .from("candidate_pipeline")
      .upsert(rows, { onConflict: "user_id,candidate_ref,profile_name" });
    if (error) throw error;
    return { ok: true, count: rows.length };
  } catch (e) { err("upsertCandidates", e); return { ok: false, error: e?.message ?? String(e) }; }
}

/** Remove a candidate from the pipeline entirely. */
export async function deleteCandidate(userId, candidateId) {
  try {
    const { error } = await supabase
      .from("candidate_pipeline")
      .delete()
      .eq("user_id", userId)
      .eq("candidate_id", candidateId);
    if (error) throw error;
  } catch (e) { err("deleteCandidate", e); }
}

// ── Active profile / active requisition ──────────────────────────────────────

/** Persist the company profile the employer is currently working in. */
export async function setActiveTrack(userId, trackName) {
  try {
    const { error } = await supabase
      .from("user_settings")
      .upsert(
        { user_id: userId, active_track: trackName, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
    if (error) throw error;
  } catch (e) { err("setActiveTrack", e); }
}

export async function getActiveTrack(userId) {
  try {
    const { data, error } = await supabase
      .from("user_settings")
      .select("active_track")
      .eq("user_id", userId)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    return data?.active_track ?? null;
  } catch (e) { err("getActiveTrack", e); return null; }
}

/** Persist which open role the sourcing scripts should work on next. */
export async function setActiveReq(userId, reqCode) {
  try {
    const { error } = await supabase
      .from("user_settings")
      .upsert(
        { user_id: userId, active_req: reqCode, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }
      );
    if (error) throw error;
  } catch (e) { err("setActiveReq", e); }
}

export async function getActiveReq(userId) {
  try {
    const { data, error } = await supabase
      .from("user_settings")
      .select("active_req")
      .eq("user_id", userId)
      .maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    return data?.active_req ?? null;
  } catch (e) { err("getActiveReq", e); return null; }
}

// ── Full cloud fetch (called once on login and on every profile switch) ──────

/**
 * Load everything for one company profile in parallel.
 * Returns { profile, prefs, requirements, candidates } — nulls if not found yet.
 */
export async function fetchAll(userId, profileName = "Main") {
  const [companyRow, requirements, candidates] = await Promise.all([
    fetchCompanyProfile(userId, profileName),
    fetchJobRequirements(userId, profileName),
    fetchCandidates(userId, profileName),
  ]);
  return {
    profile:      companyRow?.data ?? null,
    prefs:        companyRow?.preferences ?? null,
    profileId:    companyRow?.profile_id ?? null,
    requirements: requirements ?? [],
    candidates,
  };
}

// ── Debounce helper ──────────────────────────────────────────────────────────

const timers = {};
export function debounced(key, fn, delay = 1500) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(fn, delay);
}
