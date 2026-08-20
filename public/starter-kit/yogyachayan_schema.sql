-- ═══════════════════════════════════════════════════════════════════════════
--  YogyaChayan — complete database schema
--  Run this ONCE in the Supabase SQL Editor of your NEW YogyaChayan project.
--  Safe to re-run: everything uses IF NOT EXISTS / CREATE OR REPLACE.
--
--  Step-by-step walkthrough: see SUPABASE_SETUP.md
-- ═══════════════════════════════════════════════════════════════════════════


-- ───────────────────────────────────────────────────────────────────────────
--  1. COMPANY PROFILES  (employer identity — replaces career_profiles)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS company_profiles (
  profile_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_name TEXT NOT NULL DEFAULT 'Main',   -- lets one account hold several companies/BUs
  company_name TEXT NOT NULL,
  industry     TEXT,
  company_size TEXT,          -- "1-10" | "11-50" | "51-200" | "201-1000" | "1000+"
  website      TEXT,
  hq_location  TEXT,
  about        TEXT,          -- 2-4 sentences, reused in outreach emails
  is_default   BOOLEAN DEFAULT false,
  data         JSONB DEFAULT '{}',   -- sourcing preferences + onboarding state
  preferences  JSONB DEFAULT '{}',   -- channels, candidate locations, experience levels
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, profile_name)
);


-- ───────────────────────────────────────────────────────────────────────────
--  2. JOB REQUIREMENTS  (one row per open role the employer is hiring for)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS job_requirements (
  job_req_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id       UUID REFERENCES company_profiles(profile_id) ON DELETE SET NULL,
  profile_name     TEXT DEFAULT 'Main',
  req_code         TEXT,               -- JOB-001
  title            TEXT NOT NULL,
  department       TEXT,
  work_mode        TEXT,               -- Remote / Hybrid / On-site
  location         TEXT,
  jd_text          TEXT,               -- full JD, pasted or uploaded
  must_have_skills TEXT[]  DEFAULT '{}',
  nice_to_have     TEXT[]  DEFAULT '{}',
  deal_breakers    TEXT[]  DEFAULT '{}',
  score_threshold  INTEGER DEFAULT 70,
  daily_source_cap INTEGER DEFAULT 20,
  status           TEXT DEFAULT 'Active',  -- Active / Paused / Filled / Closed
  created_at       TIMESTAMPTZ DEFAULT now(),
  updated_at       TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, req_code)
);


-- ───────────────────────────────────────────────────────────────────────────
--  3. CANDIDATE PIPELINE  (the candidate board's data source)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS candidate_pipeline (
  candidate_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id     UUID REFERENCES company_profiles(profile_id) ON DELETE SET NULL,
  profile_name   TEXT DEFAULT 'Main',
  job_req_id     TEXT,               -- JOB-001 style code of the open role
  candidate_ref  TEXT,               -- CAND-001 style unique ID (unique per user)
  full_name      TEXT,
  current_title  TEXT,
  location       TEXT,
  work_mode      TEXT,               -- candidate's stated work-mode preference
  profile_url    TEXT,               -- LinkedIn / GitHub / portfolio URL
  resume_url     TEXT,               -- public CV link, if any
  email          TEXT,
  phone          TEXT,
  score          INTEGER DEFAULT 0,
  status         TEXT DEFAULT 'Sourced',
  -- Status lifecycle:
  --   Sourced → Scored → Shortlisted → Outreach Sent → Interview Scheduled
  --   → Offer Made → Hired | Rejected | Withdrawn | Skipped
  notes          TEXT,
  skills_matched TEXT[] DEFAULT '{}',
  skills_missing TEXT[] DEFAULT '{}',
  years_experience TEXT,
  experience_level TEXT,             -- Fresher / Junior / Mid / Senior / Lead
  source         TEXT,               -- LinkedIn / GitHub / Web / Referral / …
  outreach_draft TEXT,               -- drafted outreach email body, when synced
  has_draft      BOOLEAN DEFAULT false,  -- tracker's Outreach Draft Y/N flag
  outreach_sent_date DATE,
  interview_date     DATE,
  raw_data       JSONB DEFAULT '{}', -- full original tracker row
  last_updated   TIMESTAMPTZ DEFAULT now(),
  created_at     TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, candidate_ref, profile_name)
);

CREATE INDEX IF NOT EXISTS candidate_pipeline_user_idx   ON candidate_pipeline (user_id);
CREATE INDEX IF NOT EXISTS candidate_pipeline_status_idx ON candidate_pipeline (user_id, status);
CREATE INDEX IF NOT EXISTS candidate_pipeline_req_idx    ON candidate_pipeline (user_id, job_req_id);


-- ───────────────────────────────────────────────────────────────────────────
--  4. USER SETTINGS  (which company profile / open role is currently active)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_settings (
  user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active_track  TEXT,        -- active company profile name
  active_req    TEXT,        -- active job requirement code, e.g. JOB-001
  updated_at    TIMESTAMPTZ DEFAULT now()
);


-- ───────────────────────────────────────────────────────────────────────────
--  5. ADMIN / BLOCK LISTS  (same behaviour as the job-seeker app)
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS admin_users (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS blocked_users (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reason     TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);


-- ───────────────────────────────────────────────────────────────────────────
--  6. PERMANENT CLI API TOKENS  (how the Python scripts authenticate)
--     Generated server-side; never passes through the browser as a secret.
-- ───────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_api_tokens (
  user_id    UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  api_token  TEXT        NOT NULL DEFAULT encode(gen_random_bytes(32), 'hex'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used  TIMESTAMPTZ
);


-- ───────────────────────────────────────────────────────────────────────────
--  7. ROW LEVEL SECURITY — every table is "you can only see your own rows"
-- ───────────────────────────────────────────────────────────────────────────

ALTER TABLE company_profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_requirements   ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidate_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_api_tokens    ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE blocked_users      ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'company_profiles', 'job_requirements', 'candidate_pipeline',
    'user_settings', 'user_api_tokens'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t AND policyname = 'own_rows'
    ) THEN
      EXECUTE format(
        'CREATE POLICY own_rows ON %I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)',
        t
      );
    END IF;
  END LOOP;
END $$;

-- Everyone signed in may READ admin_users / blocked_users (the app checks
-- membership on login); nobody may write to them from the client.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='admin_users' AND policyname='read_admins') THEN
    CREATE POLICY read_admins ON admin_users FOR SELECT USING (auth.role() = 'authenticated');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='blocked_users' AND policyname='read_blocked') THEN
    CREATE POLICY read_blocked ON blocked_users FOR SELECT USING (auth.role() = 'authenticated');
  END IF;
END $$;


-- ───────────────────────────────────────────────────────────────────────────
--  8. RPC: cli_get_company  — called by scripts/fetch_company_profile.py
--     Returns { company_profiles: [...], job_requirements: [...],
--               user_settings: {...} } in one round-trip.
--     The api_token is the only credential; no Supabase session needed.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION cli_get_company(p_user_id UUID, p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stored_token TEXT;
BEGIN
  SELECT api_token INTO v_stored_token FROM user_api_tokens WHERE user_id = p_user_id;

  IF v_stored_token IS NULL THEN
    RAISE EXCEPTION 'no_token_found — re-download the starter kit from the YogyaChayan web app';
  END IF;
  IF v_stored_token != p_token THEN
    RAISE EXCEPTION 'invalid_token — re-download the starter kit to regenerate it';
  END IF;

  UPDATE user_api_tokens SET last_used = now() WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'company_profiles', (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'profile_id',   cp.profile_id,
          'profile_name', cp.profile_name,
          'company_name', cp.company_name,
          'industry',     cp.industry,
          'company_size', cp.company_size,
          'website',      cp.website,
          'hq_location',  cp.hq_location,
          'about',        cp.about,
          'is_default',   cp.is_default,
          'data',         cp.data,
          'preferences',  cp.preferences
        ) ORDER BY cp.created_at
      ), '[]'::jsonb)
      FROM company_profiles cp WHERE cp.user_id = p_user_id
    ),
    'job_requirements', (
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'job_req_id',       jr.job_req_id,
          'profile_name',     jr.profile_name,
          'req_code',         jr.req_code,
          'title',            jr.title,
          'department',       jr.department,
          'work_mode',        jr.work_mode,
          'location',         jr.location,
          'jd_text',          jr.jd_text,
          'must_have_skills', jr.must_have_skills,
          'nice_to_have',     jr.nice_to_have,
          'deal_breakers',    jr.deal_breakers,
          'score_threshold',  jr.score_threshold,
          'daily_source_cap', jr.daily_source_cap,
          'status',           jr.status
        ) ORDER BY jr.created_at
      ), '[]'::jsonb)
      FROM job_requirements jr WHERE jr.user_id = p_user_id
    ),
    'user_settings', (
      SELECT to_jsonb(us) FROM user_settings us WHERE us.user_id = p_user_id LIMIT 1
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION cli_get_company(UUID, TEXT) TO anon;


-- ───────────────────────────────────────────────────────────────────────────
--  9. RPC: cli_sync_candidates  — called by scripts/sync_candidates.py
--     Upserts a JSONB array of normalised candidate rows. Returns the count.
-- ───────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION cli_sync_candidates(p_user_id UUID, p_token TEXT, p_rows JSONB)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stored_token TEXT;
  v_row          JSONB;
  v_count        INT := 0;
BEGIN
  SELECT api_token INTO v_stored_token FROM user_api_tokens WHERE user_id = p_user_id;
  IF v_stored_token IS NULL OR v_stored_token != p_token THEN
    RAISE EXCEPTION 'invalid_token — re-download the starter kit from the YogyaChayan web app';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    INSERT INTO candidate_pipeline (
      user_id, profile_name, job_req_id, candidate_ref, full_name, current_title,
      location, work_mode, profile_url, resume_url, email, phone, score, status,
      notes, skills_matched, skills_missing, years_experience, experience_level,
      source, outreach_draft, has_draft, outreach_sent_date, interview_date, raw_data, last_updated
    )
    VALUES (
      p_user_id,
      COALESCE(v_row->>'profile_name', 'Main'),
      v_row->>'job_req_id',
      v_row->>'candidate_ref',
      v_row->>'full_name',
      v_row->>'current_title',
      v_row->>'location',
      v_row->>'work_mode',
      v_row->>'profile_url',
      v_row->>'resume_url',
      v_row->>'email',
      v_row->>'phone',
      CASE WHEN COALESCE(v_row->>'score','') <> '' THEN (v_row->>'score')::INT ELSE 0 END,
      COALESCE(v_row->>'status', 'Sourced'),
      v_row->>'notes',
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(v_row->'skills_matched') = 'array'
               THEN v_row->'skills_matched' ELSE '[]'::jsonb END)),
        '{}'
      ),
      COALESCE(
        ARRAY(SELECT jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(v_row->'skills_missing') = 'array'
               THEN v_row->'skills_missing' ELSE '[]'::jsonb END)),
        '{}'
      ),
      v_row->>'years_experience',
      v_row->>'experience_level',
      v_row->>'source',
      v_row->>'outreach_draft',
      COALESCE((v_row->>'has_draft')::BOOLEAN, false),
      CASE WHEN COALESCE(v_row->>'outreach_sent_date','') <> ''
           THEN (v_row->>'outreach_sent_date')::DATE ELSE NULL END,
      CASE WHEN COALESCE(v_row->>'interview_date','') <> ''
           THEN (v_row->>'interview_date')::DATE ELSE NULL END,
      COALESCE(v_row->'raw_data', '{}'::jsonb),
      now()
    )
    ON CONFLICT (user_id, candidate_ref, profile_name) DO UPDATE SET
      job_req_id       = COALESCE(EXCLUDED.job_req_id,       candidate_pipeline.job_req_id),
      full_name        = COALESCE(EXCLUDED.full_name,        candidate_pipeline.full_name),
      current_title    = COALESCE(EXCLUDED.current_title,    candidate_pipeline.current_title),
      location         = COALESCE(EXCLUDED.location,         candidate_pipeline.location),
      work_mode        = COALESCE(EXCLUDED.work_mode,        candidate_pipeline.work_mode),
      profile_url      = COALESCE(EXCLUDED.profile_url,      candidate_pipeline.profile_url),
      resume_url       = COALESCE(EXCLUDED.resume_url,       candidate_pipeline.resume_url),
      email            = COALESCE(EXCLUDED.email,            candidate_pipeline.email),
      phone            = COALESCE(EXCLUDED.phone,            candidate_pipeline.phone),
      score            = EXCLUDED.score,
      status           = EXCLUDED.status,
      notes            = COALESCE(EXCLUDED.notes,            candidate_pipeline.notes),
      skills_matched   = EXCLUDED.skills_matched,
      skills_missing   = EXCLUDED.skills_missing,
      years_experience = COALESCE(EXCLUDED.years_experience, candidate_pipeline.years_experience),
      experience_level = COALESCE(EXCLUDED.experience_level, candidate_pipeline.experience_level),
      source           = COALESCE(EXCLUDED.source,           candidate_pipeline.source),
      outreach_draft   = COALESCE(EXCLUDED.outreach_draft,   candidate_pipeline.outreach_draft),
      has_draft        = EXCLUDED.has_draft,
      outreach_sent_date = COALESCE(EXCLUDED.outreach_sent_date, candidate_pipeline.outreach_sent_date),
      interview_date   = COALESCE(EXCLUDED.interview_date,   candidate_pipeline.interview_date),
      raw_data         = COALESCE(EXCLUDED.raw_data,         candidate_pipeline.raw_data),
      last_updated     = now();

    v_count := v_count + 1;
  END LOOP;

  UPDATE user_api_tokens SET last_used = now() WHERE user_id = p_user_id;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION cli_sync_candidates(UUID, TEXT, JSONB) TO anon;


-- ═══════════════════════════════════════════════════════════════════════════
--  Done. Next: SUPABASE_SETUP.md step 5 (enable Google sign-in, optional)
-- ═══════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════
--  10. ADMIN PANEL RPCs  (optional — only needed if you use the #admin route)
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION is_admin(p_user UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM admin_users WHERE user_id = p_user) $$;

GRANT EXECUTE ON FUNCTION is_admin(UUID) TO authenticated;


-- Per-user rollup for the admin table. Candidate-oriented counts reuse the
-- column names the UI already sorts on.
CREATE OR REPLACE FUNCTION get_user_stats()
RETURNS TABLE (
  user_id          UUID,
  email            TEXT,
  created_at       TIMESTAMPTZ,
  last_sign_in_at  TIMESTAMPTZ,
  is_blocked       BOOLEAN,
  listing_count    BIGINT,   -- total candidates sourced
  awaiting_count   BIGINT,   -- shortlisted
  submitted_count  BIGINT,   -- hired
  tailored_count   BIGINT    -- outreach sent
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth
AS $$
BEGIN
  IF NOT is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'not_authorised — admin only';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::TEXT,
    u.created_at,
    u.last_sign_in_at,
    EXISTS (SELECT 1 FROM blocked_users b WHERE b.user_id = u.id),
    COUNT(c.candidate_id),
    COUNT(c.candidate_id) FILTER (WHERE c.status = 'Shortlisted'),
    COUNT(c.candidate_id) FILTER (WHERE c.status = 'Hired'),
    COUNT(c.candidate_id) FILTER (WHERE c.status = 'Outreach Sent')
  FROM auth.users u
  LEFT JOIN candidate_pipeline c ON c.user_id = u.id
  GROUP BY u.id, u.email, u.created_at, u.last_sign_in_at
  ORDER BY u.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION get_user_stats() TO authenticated;


CREATE OR REPLACE FUNCTION admin_block_user(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin(auth.uid()) THEN RAISE EXCEPTION 'not_authorised — admin only'; END IF;
  INSERT INTO blocked_users (user_id) VALUES (target_user_id) ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION admin_unblock_user(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT is_admin(auth.uid()) THEN RAISE EXCEPTION 'not_authorised — admin only'; END IF;
  DELETE FROM blocked_users WHERE user_id = target_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION admin_delete_user(target_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth
AS $$
BEGIN
  IF NOT is_admin(auth.uid()) THEN RAISE EXCEPTION 'not_authorised — admin only'; END IF;
  IF target_user_id = auth.uid() THEN RAISE EXCEPTION 'cannot_delete_self'; END IF;
  DELETE FROM auth.users WHERE id = target_user_id;   -- cascades to all app tables
END;
$$;

GRANT EXECUTE ON FUNCTION admin_block_user(UUID)   TO authenticated;
GRANT EXECUTE ON FUNCTION admin_unblock_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION admin_delete_user(UUID)  TO authenticated;
