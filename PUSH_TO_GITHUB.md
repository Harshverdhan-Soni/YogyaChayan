# Pushing YogyaChayan to GitHub

Target: <https://github.com/Harshverdhan-Soni/YogyaChayan>

Run these from **Command Prompt on your own machine** — the Cowork sandbox can't reach
GitHub, and the desktop workspace has no network at all.

The repo root is the **app** folder, the inner one:

```
D:\My Data backup\Harshverdhan\Projects\EmployeeFinder\yogya-chayan\yogya-chayan
```

---

## ⚠️ Step 0 — the check that actually matters

Your `.env` holds a live Supabase URL and anon key. Once a secret is committed it stays in
git history even if you delete it later, so verify it's ignored **before** the first commit,
not after.

```cmd
cd /d "D:\My Data backup\Harshverdhan\Projects\EmployeeFinder\yogya-chayan\yogya-chayan"
git init
git check-ignore -v .env
```

You must see a line naming `.gitignore`. **If it prints nothing, stop** — `.env` is not
being ignored and committing would leak your keys.

Then confirm what git is actually about to take:

```cmd
git add -A
git status --short
```

Expect **51 files** (50 plus this guide). Scan the list: no `.env`, no `node_modules/`, no `dist/`,
no `yogyachayan_config.json`. If any of those appear, stop and tell me.

---

## Step 1 — identity (skip if git already knows you)

```cmd
git config user.name  "Harshverdhan Soni"
git config user.email "harshverdhansoni@gmail.com"
```

---

## Step 2 — commit and push

```cmd
git commit -m "YogyaChayan: AI talent sourcing engine"
git branch -M main
git remote add origin https://github.com/Harshverdhan-Soni/YogyaChayan.git
git push -u origin main
```

**If the repo already has a README** (you ticked "Add a README" when creating it), that push
is rejected as non-fast-forward. Reconcile first:

```cmd
git pull --rebase origin main
git push -u origin main
```

### Authentication

GitHub stopped accepting account passwords over HTTPS in 2021. When prompted:

- **Username:** `Harshverdhan-Soni`
- **Password:** a **Personal Access Token**, not your password —
  [github.com/settings/tokens](https://github.com/settings/tokens) → *Generate new token
  (classic)* → tick the **repo** scope.

Windows Credential Manager will remember it after the first push. If you have GitHub CLI
installed, `gh auth login` handles all of this for you.

---

## A wrinkle worth knowing: nested repos

`EmployeeFinder` is **already a git repo** with its own remote, and the app folder sits
inside it. After `git init`, the inner folder becomes its own repository — git treats the
inner `.git` as a boundary, so the two don't fight. But two things to watch:

**1. The parent may already be tracking these files.** Check from the EmployeeFinder folder:

```cmd
cd /d "D:\My Data backup\Harshverdhan\Projects\EmployeeFinder"
git ls-files yogya-chayan
```

If that lists files, they're committed in the *parent* repo too — including, possibly, an
`.env`. Worth auditing separately. To stop the parent tracking them going forward:

```cmd
git rm -r --cached yogya-chayan
echo yogya-chayan/>> .gitignore
git commit -m "Stop tracking yogya-chayan; it has its own repo now"
```

**2. Run git from the right folder.** `cd` into the inner app folder for anything
YogyaChayan-related, or you'll commit to the wrong repository.

### Cleaner alternative

If the nesting bothers you, move the app out from under the existing repo first:

```cmd
cd /d "D:\My Data backup\Harshverdhan\Projects"
move "EmployeeFinder\yogya-chayan\yogya-chayan" YogyaChayan
rmdir "EmployeeFinder\yogya-chayan"
cd YogyaChayan
```

Then run Steps 0–2 there. This also drops the confusing double folder name. Your Cowork
*working* folder is separate and unaffected.

---

## What gets pushed (50 files)

| | |
|---|---|
| `src/` | 10 files — the React app |
| `public/starter-kit/` | the employer kit: 8 Python scripts, 7 `.bat` wrappers, tracker, instructions |
| `yogyachayan_schema.sql` | the full Supabase schema |
| `README.md`, `SUPABASE_SETUP.md`, `folder-instructions.md` | docs |
| `.env.example` | placeholders only — the real `.env` stays local |
| config | `package.json`, `vite.config.js`, `tailwind.config.js`, `netlify.toml`, `postcss.config.js` |

Both `candidates_tracker.xlsx` files are verified **empty templates** — no candidate data,
no PII.

---

## After the first push

**Netlify**, if you deploy from GitHub: base directory `.` (the repo root *is* the app now),
build `npm run build`, publish `dist`. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and
`VITE_ENABLE_GOOGLE_AUTH` in Netlify's environment variables — Vite inlines them at build
time, so a build without them ships a broken app.

**Repo visibility.** Nothing secret is in the tree, so public is safe. But
`folder-instructions.md` and `README.md` describe your hiring process in detail — decide
whether that's something you want public.
