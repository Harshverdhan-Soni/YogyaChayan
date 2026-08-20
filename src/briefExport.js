/**
 * briefExport.js — write the sourcing brief to the local folder from the browser.
 *
 * WHY THIS EXISTS
 * ---------------
 * Claude Cowork's sandboxes cannot reach Supabase: the cloud container blocks
 * *.supabase.co at the network proxy, and the desktop workspace has no network
 * at all. So `fetch_company_profile.py` — which is what step 0 of the sourcing
 * loop used to call — can never succeed from inside a Cowork session.
 *
 * The browser, however, is on the user's own machine and already authenticated.
 * So the web app generates the brief itself and writes it straight into the
 * connected folder via the File System Access API. Cowork then only ever reads
 * local files, and needs no network access to Supabase at all.
 *
 * The output here is a faithful port of `fetch_company_profile.py`'s
 * `build_company_md()` / `role_section()` / active_req.json, so the two paths
 * produce interchangeable files. If you change one, change the other.
 */

const DASH = "—";

/**
 * How outreach signs itself. Always a team/company identity — never a person.
 * A recruiting email that arrives signed by an individual reads as a personal
 * approach and creates a reply-to-one-human expectation; these are sent by the
 * company, and a shared mailbox is what should receive the reply.
 */
export function outreachIdentity(company = {}, fallbackEmail) {
  const companyName = company.companyName || company.company_name || "";
  const sendsAs =
    (company.senderName || "").trim() ||
    (companyName ? `${companyName} Talent Acquisition` : "Talent Acquisition Team");
  const mailbox = company.employerEmail || fallbackEmail || "";
  const signature =
    (company.signature || "").trim() ||
    [sendsAs, companyName, company.website].filter(Boolean).join("\n");
  return { sendsAs, mailbox, signature };
}

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Mirror of the Python `bullets()` helper. */
function bullets(items, empty = "_none specified_") {
  const list = (items ?? []).map((i) => String(i).trim()).filter(Boolean);
  if (!list.length) return `  ${empty}`;
  return list.map((i) => `  - ${i}`).join("\n");
}

/**
 * Normalise a requirement to the snake_case shape the Python builder expects,
 * so this works with either a raw DB row or the camelCase form the editor uses.
 */
function normaliseReq(r) {
  return {
    req_code:         r.req_code         ?? r.reqCode         ?? null,
    title:            r.title            ?? null,
    department:       r.department       ?? null,
    work_mode:        r.work_mode        ?? r.workMode        ?? null,
    location:         r.location ?? (Array.isArray(r.locations) ? r.locations.join(", ") : null),
    jd_text:          r.jd_text          ?? r.jdText          ?? null,
    must_have_skills: r.must_have_skills ?? r.mustHave        ?? [],
    nice_to_have:     r.nice_to_have     ?? r.niceToHave      ?? [],
    deal_breakers:    r.deal_breakers    ?? r.dealBreakers    ?? [],
    score_threshold:  r.score_threshold  ?? r.scoreThreshold  ?? 70,
    daily_source_cap: r.daily_source_cap ?? r.dailySourceCap  ?? 20,
    status:           r.status           ?? "Active",
  };
}

/** Mirror of the Python `role_section()`. */
export function roleSection(rawReq, headingLevel = 2) {
  const r = normaliseReq(rawReq);
  const h = "#".repeat(headingLevel);
  return [
    `${h} ${r.req_code || DASH} — ${r.title || "Untitled role"}`,
    "",
    `- **Status:** ${r.status || "Active"}`,
    `- **Department:** ${r.department || DASH}`,
    `- **Work mode:** ${r.work_mode || DASH}`,
    `- **Location(s):** ${r.location || DASH}`,
    `- **Score threshold:** ${r.score_threshold} — shortlist at or above this`,
    `- **Daily sourcing cap:** ${r.daily_source_cap} new candidates per run`,
    "",
    `${h}# Must-have skills`,
    "_A candidate missing any of these is skipped, whatever else they bring._",
    "",
    bullets(r.must_have_skills),
    "",
    `${h}# Nice-to-have skills`,
    "_These raise the score but are not required._",
    "",
    bullets(r.nice_to_have),
    "",
    `${h}# Deal-breakers`,
    "_Never shortlist a candidate who hits any of these, however high they score._",
    "",
    bullets(r.deal_breakers, "_none_"),
    "",
    `${h}# Full job description`,
    "",
    (r.jd_text ||
      "_No JD pasted. Scoring will rely on the skill lists above — " +
      "add the real JD in the web app for materially better matching._"),
    "",
  ].join("\n");
}

/** Mirror of the Python `build_company_md()`. */
export function buildCompanyMd({ company = {}, prefs = {}, requirements = [], activeCode, employerEmail }) {
  const now = stamp();
  const reqs = requirements.map(normaliseReq);
  const active = reqs.filter((r) => (r.status || "Active") === "Active");
  const name = company.companyName || company.company_name || "Company";
  const ident = outreachIdentity(company, employerEmail);

  const lines = [
    `# ${name} — YogyaChayan sourcing brief`,
    "",
    `> Auto-generated by the YogyaChayan web app on ${now}.`,
    "> Do not hand-edit — your changes are overwritten on the next export.",
    "> Edit the company profile and open roles in the YogyaChayan web app instead.",
    "",
    "---",
    "",
    "## 1. Company",
    "",
    `- **Name:** ${name || DASH}`,
    `- **Industry:** ${company.industry || DASH}`,
    `- **Size:** ${company.companySize || company.company_size || DASH}`,
    `- **Website:** ${company.website || DASH}`,
    `- **HQ:** ${company.hqLocation || company.hq_location || DASH}`,
    "",
    "### Outreach identity",
    "_Every outreach email is sent **on behalf of the company**, never from a named",
    "individual. Write in the first person plural — \"we\", \"our team\" — and close with",
    "the sign-off block below exactly as written. Do not add a personal name._",
    "",
    `- **Sends as:** ${ident.sendsAs}`,
    `- **From / Reply-to:** ${ident.mailbox || DASH}`,
    "",
    "Sign-off block, paste verbatim:",
    "",
    "```",
    ident.signature || DASH,
    "```",
    "",
    "### About the company",
    "_Use this verbatim as the company paragraph in outreach emails._",
    "",
    (company.about || "_No description written yet._"),
    "",
    "---",
    "",
    "## 2. Sourcing preferences",
    "",
    "### Preferred sources",
    bullets(prefs.sourceChannels, "_no preference — search broadly_"),
    "",
    "### Preferred candidate locations",
    bullets(prefs.candidateLocations, "_anywhere_"),
    "",
    "### Experience levels wanted",
    bullets(prefs.experienceLevels, "_any_"),
    "",
    `- **Open to candidates currently employed?** ${prefs.openToEmployed || "Doesn't matter"}`,
    "",
    "---",
    "",
    `## 3. Open roles (${active.length} active)`,
    "",
  ];

  if (activeCode) {
    lines.push(
      `> **Sourcing this run: \`${activeCode}\`** — everything below is context; ` +
      `score candidates against ${activeCode} unless told otherwise.`,
      ""
    );
  }

  if (!active.length) {
    lines.push("_No active open roles. Add one in the web app before sourcing._", "");
  } else {
    for (const r of active) {
      const marker = r.req_code === activeCode ? "  ⟵ **SOURCE THIS ROLE**" : "";
      lines.push(
        roleSection(r, 3).replace(`### ${r.req_code} — `, `### ${r.req_code}${marker} — `),
        "---",
        ""
      );
    }
  }

  const other = reqs.filter((r) => (r.status || "Active") !== "Active");
  if (other.length) {
    lines.push("## 4. Non-active roles (for reference only — do not source)", "");
    for (const r of other) lines.push(`- \`${r.req_code}\` ${r.title} — **${r.status}**`);
    lines.push("");
  }

  lines.push(
    "---",
    "",
    "## Hard rules for every sourcing run",
    "",
    "- Never send an email automatically. Drafts only.",
    "- Outreach is sent on behalf of the company. Sign off with the block above —",
    "  never with a personal name, and never in the first person singular.",
    "- Never fabricate candidate details — record only what is publicly visible.",
    "- Never contact the same candidate twice for the same role.",
    "- Never shortlist a deal-breaker candidate, however well they score.",
    "- Respect the daily sourcing cap for the active role.",
    "",
    `*Exported from the YogyaChayan web app at ${now}. Re-export from the Candidate Board to update.*`
  );

  return lines.join("\n");
}

/**
 * Mirror of the active_req.json the Python script writes.
 *
 * Throws when `activeCode` names a role that isn't in `requirements`. That
 * combination means the caller is working from a stale role list, and silently
 * falling back to some *other* role is far worse than failing: it writes a brief
 * whose pointer says one role and whose payload describes another, and Cowork
 * then sources against the wrong JD without anyone noticing.
 */
export function buildActiveReq({ company = {}, requirements = [], activeCode, profileName = "Main" }) {
  const reqs = requirements.map(normaliseReq);

  let active;
  if (activeCode) {
    active = reqs.find((r) => r.req_code === activeCode);
    if (!active) {
      throw new Error(
        `The role marked "Sourcing now" (${activeCode}) is not in the list of roles being ` +
        `exported (${reqs.map((r) => r.req_code).join(", ") || "none"}). ` +
        `Reload the page so the board picks up your latest roles, then export again.`
      );
    }
  } else {
    active = reqs.find((r) => (r.status || "Active") === "Active") ?? null;
  }
  if (!active) return null;

  return {
    req_code:         active.req_code,
    title:            active.title,
    req_file:         "company_profile.md",
    role_file:        `reqs/${active.req_code}.md`,
    tracker_file:     "candidates_tracker.xlsx",
    profile_name:     profileName,
    company_name:     company.companyName || company.company_name || "",
    score_threshold:  active.score_threshold,
    daily_source_cap: active.daily_source_cap,
    must_have_skills: active.must_have_skills ?? [],
    deal_breakers:    active.deal_breakers ?? [],
    outreach_sends_as: outreachIdentity(company).sendsAs,
    outreach_mailbox:  company.employerEmail || "",
    synced_at:        new Date().toISOString(),
    exported_by:      "web-app",
  };
}

/**
 * Write the whole brief into the connected folder.
 * Returns { ok, written: string[], error }.
 */
export async function exportBriefToFolder(dirHandle, payload) {
  if (!dirHandle) return { ok: false, error: "No folder connected." };

  const written = [];
  const writeText = async (handle, name, text) => {
    const fh = await handle.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
  };

  try {
    await writeText(dirHandle, "company_profile.md", buildCompanyMd(payload));
    written.push("company_profile.md");

    const activeReq = buildActiveReq(payload);
    if (activeReq) {
      await writeText(dirHandle, "active_req.json", JSON.stringify(activeReq, null, 2));
      written.push("active_req.json");
    }

    // One file per role, so Cowork can read a single JD in isolation.
    const reqsDir = await dirHandle.getDirectoryHandle("reqs", { create: true });
    for (const raw of payload.requirements ?? []) {
      const r = normaliseReq(raw);
      if (!r.req_code) continue;
      await writeText(
        reqsDir,
        `${r.req_code}.md`,
        `# ${r.req_code} — ${r.title}\n\n${roleSection(r, 2)}`
      );
      written.push(`reqs/${r.req_code}.md`);
    }

    return { ok: true, written, activeCode: activeReq?.req_code ?? null };
  } catch (e) {
    return { ok: false, error: e?.message ?? String(e), written };
  }
}
