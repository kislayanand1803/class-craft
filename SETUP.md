# 🛠 ClassCraft — Setup Guide

A complete, step-by-step guide to run ClassCraft on your own computer, create the database, connect everything, and push the project to GitHub.

**Time needed:** ~15–20 minutes · **Cost:** free (Supabase free tier is enough)

---

## 📋 Table of contents

1. [What you'll set up](#1-what-youll-set-up)
2. [Prerequisites](#2-prerequisites)
3. [Get the code](#3-get-the-code)
4. [Install the frontend packages](#4-install-the-frontend-packages)
5. [Create the Supabase project & database](#5-create-the-supabase-project--database)
6. [Configure authentication](#6-configure-authentication)
7. [Connect the database to the app](#7-connect-the-database-to-the-app)
8. [Set up and start the solver](#8-set-up-and-start-the-solver)
9. [Run the web app](#9-run-the-web-app)
10. [First-run walkthrough](#10-first-run-walkthrough)
11. [Push the project to GitHub](#11-push-the-project-to-github)
12. [Deploying online (optional)](#12-deploying-online-optional)
13. [Troubleshooting](#13-troubleshooting)

---

## 1. What you'll set up

ClassCraft has **three moving parts**. You'll start all three:

```
┌──────────────────┐      ┌───────────────────┐      ┌──────────────────┐
│  Web app (React) │ ───▶ │ Supabase          │      │ Solver (Python)  │
│  localhost:5173  │ ◀─── │ database + login  │      │ localhost:8000   │
│                  │ ───────────────────────────────▶ │ builds timetable │
└──────────────────┘      └───────────────────┘      └──────────────────┘
```

| Part | What it does | Where it runs |
|---|---|---|
| **Web app** | The interface everyone uses | Your computer → `http://localhost:5173` |
| **Supabase** | Stores data + handles logins | Online (free account) |
| **Solver** | Generates clash-free timetables | Your computer → `http://localhost:8000` |

> 💡 The solver is optional for *trying* the app — you can build timetables by hand in the Studio — but you need it for **Auto-Generate**.

---

## 2. Prerequisites

Install these once. Check each with the command shown in your terminal.

| Tool | Version | Download | Check it |
|---|---|---|---|
| **Node.js** | **20.19+** or 22.12+ (LTS recommended) | https://nodejs.org | `node -v` |
| **Python** | **3.10 – 3.12** | https://www.python.org/downloads | `python --version` (Windows) · `python3 --version` (Mac/Linux) |
| **Git** | any recent | https://git-scm.com/downloads | `git --version` |
| **Supabase account** | free | https://supabase.com | — |

> 🪟 **Windows + Python:** during install, tick **"Add python.exe to PATH"**.
> 🪟 **Terminal:** use PowerShell or Windows Terminal. Mac/Linux users: Terminal.

---

## 3. Get the code

**If you already have the project folder** (e.g. `timetable-generator`), just open a terminal inside it:

```bash
cd path/to/your/project
```

**If you're cloning it from GitHub:**

```bash
git clone https://github.com/YOUR-USERNAME/classcraft.git
cd classcraft
```

Your folder should contain `src/`, `solver/`, `database/`, `package.json`, `README.md` and `SETUP.md`.

---

## 4. Install the frontend packages

From the project root:

```bash
npm install
```

This reads `package.json` and installs everything (React, Supabase client, Tailwind, etc.) into `node_modules/`.

<details>
<summary><b>Setting up a brand-new project from scratch instead?</b> (click to expand)</summary>

If you don't have a `package.json` yet, create a Vite + React + TypeScript project and add the packages ClassCraft uses:

```bash
npm create vite@latest classcraft -- --template react-ts
cd classcraft
npm install
npm install react-router-dom @supabase/supabase-js lucide-react qrcode.react xlsx jspdf jspdf-autotable
npm install tailwindcss @tailwindcss/vite
```

Then:
1. In `vite.config.ts`, add the Tailwind plugin:
   ```ts
   import { defineConfig } from "vite";
   import react from "@vitejs/plugin-react";
   import tailwindcss from "@tailwindcss/vite";

   export default defineConfig({ plugins: [react(), tailwindcss()] });
   ```
2. Copy ClassCraft's `src/`, `solver/`, `database/` folders into the project (overwrite the template files).
3. `src/index.css` must begin with `@import "tailwindcss";` (the provided file already does).
</details>

---

## 5. Create the Supabase project & database

### 5.1 Create the project

1. Go to **https://supabase.com** → **Sign in** → **New project**.
2. Fill in:
   - **Name:** `classcraft`
   - **Database password:** create a strong one and **save it** somewhere safe
   - **Region:** the one closest to you (e.g. *Mumbai* for India)
3. Click **Create new project** and wait ~1–2 minutes until it says the project is ready.

### 5.2 Create the tables with the SQL file

1. In the left sidebar open **SQL Editor** → **New query**.
2. Open **`database/schema.sql`** from this repo in any text editor, **select all (Ctrl+A) → copy**.
3. Paste it into the Supabase SQL Editor and click **Run** (or press `Ctrl+Enter`).
4. You should see **"Success. No rows returned"**.

### 5.3 Verify it worked

Open **Table Editor** in the sidebar. You should see these **9 tables**:

`institutions` · `profiles` · `rooms` · `student_groups` · `subjects` · `faculty` · `course_allocations` · `timetable_entries` · `substitutions`

Each table should show a small 🔒 / "RLS enabled" badge — that's the security layer, and it's what you want.

> ✅ The script is **safe to run again** if you ever need to — it won't delete your data.

**What the script creates:**
- the 9 tables with all relationships (deleting a class/teacher/subject cleans up what depends on it)
- indexes for speed
- **Row Level Security** so each school only sees its own data and visitors can't read private info
- a small function the login page uses to check "is this faculty email registered?" safely

---

## 6. Configure authentication

In the Supabase dashboard: **Authentication** (left sidebar).

### 6.1 Email sign-in (required)

**Authentication → Providers → Email** should be **enabled** (it is by default).

**Confirm email** — choose one:
| While testing locally | In production |
|---|---|
| Turn **OFF** "Confirm email" so you can sign up and log in instantly | Keep it **ON** (more secure — verifies people own their email) |

### 6.2 Redirect URLs (required for magic links & Google)

**Authentication → URL Configuration:**

- **Site URL:** `http://localhost:5173`
- **Redirect URLs** → *Add URL* (add all three):
  ```
  http://localhost:5173/**
  http://localhost:5173/admin/dashboard
  http://localhost:5173/faculty/dashboard
  ```

Click **Save**. (When you deploy online, add your live website address here too.)

### 6.3 Google sign-in (optional)

Only needed if you want the **"Continue with Google"** button on the admin login.

1. Supabase: **Authentication → Providers → Google** → copy the **Callback URL** shown.
2. Go to **https://console.cloud.google.com** → create/select a project → **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**.
3. Under **Authorized redirect URIs**, paste the Supabase callback URL → **Create**.
4. Copy the **Client ID** and **Client secret** back into Supabase's Google provider → toggle **Enable** → **Save**.

Skip this and the button simply won't work — email/password login is unaffected.

---

## 7. Connect the database to the app

### 7.1 Copy your keys

In Supabase: **Project Settings** (⚙️ gear, bottom-left) → **API Keys** (or **API**).

You need two values:

| Value | Where to find it |
|---|---|
| **Project URL** | looks like `https://abcdefghijk.supabase.co` |
| **Publishable key** (or legacy **anon public** key) | a long string — either works |

> 🚫 **Never use the `service_role` / secret key in this app.** It bypasses all security. Only the publishable/anon key belongs in the frontend.

### 7.2 Create `.env.local`

In the project root, copy the example file:

```bash
# Mac / Linux / Git Bash
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

Open **`.env.local`** and fill it in:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR-PUBLISHABLE-OR-ANON-KEY
VITE_SOLVER_URL=http://localhost:8000
```

Save the file. **Restart the dev server** whenever you change it (Vite reads it only at startup).

> `.env.local` is listed in `.gitignore`, so it will **not** be uploaded to GitHub. Keep it that way.

---

## 8. Set up and start the solver

The solver is a small Python program. Open a **second terminal** (leave the first for the web app).

### 8.1 Create an isolated environment & install

```bash
cd solver

# Create the virtual environment
python -m venv .venv          # Mac/Linux: python3 -m venv .venv

# Activate it
.venv\Scripts\Activate.ps1    # Windows PowerShell
# .venv\Scripts\activate.bat  # Windows Command Prompt
# source .venv/bin/activate   # Mac / Linux

# Install the solver's packages
pip install -r requirements.txt
```

> 🪟 **PowerShell says "running scripts is disabled"?** Run once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` → type `Y`, then activate again.

When active, your prompt starts with `(.venv)`.

### 8.2 Start it

```bash
uvicorn main:app --reload --port 8000
```

You should see `Uvicorn running on http://127.0.0.1:8000`.

### 8.3 Check it's alive

Open **http://localhost:8000/health** in your browser. Expected:

```json
{"status":"ok","engine":"OR-Tools CP-SAT","features":["availability","fixed_entries","parallel_batches"]}
```

(Bonus: **http://localhost:8000/docs** shows interactive API docs.)

Leave this terminal running while you use Auto-Generate.

---

## 9. Run the web app

Back in the **first terminal**, at the project root:

```bash
npm run dev
```

Open **http://localhost:5173** — you should see the ClassCraft login page. 🎉

Handy commands:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build in `dist/` |
| `npm run preview` | Preview the production build locally |

---

## 10. First-run walkthrough

Follow this to confirm everything is connected.

### As the admin

1. On the login page choose **Admin** → click **Create Workspace**.
2. Enter your email + password → **Register Institution**.
   *(If you kept "Confirm email" on, click the link in your inbox first, then sign in.)*
3. The **setup wizard** opens: pick **School** or **College** → name it → choose working days → set bell timings → **Launch Dashboard**.
4. Add data in this order (the **Overview** page shows your progress and next step):
   1. **Faculty / Teachers** — add a few (or use **Template → Import Excel**)
   2. **Rooms & Labs** — at least one classroom (and a lab if you have lab subjects)
   3. **Classes / Batches** — e.g. `10-A, 10-B` (comma-separated creates both)
   4. **Subjects** — with weekly hours (labs default to a 2-slot block)
   5. **Course Allocations** — who teaches what to which class
5. Open **Timetable Studio** → click **Auto-Generate**. 🎊
   - The Overview page's **Solver** card should show **● Online**. If **Offline**, see [Troubleshooting](#13-troubleshooting).
   - If the pre-flight check lists problems, click one to jump to where it's fixed.

### As a student (no login)

On the Overview page click **QR** or **Copy** beside a class, open the link in a private window — you'll see the live timetable.

### As faculty

1. In **Faculty**, make sure the teacher has an **email**.
2. Open the app in a private window → **Faculty** tab → enter that email → **Send Magic Login Link** (or use "activate with password").
3. They land on **their dashboard** with today's schedule and proxy duties.

---

## 11. Push the project to GitHub

### 11.1 One-time check — keep secrets out

Make sure `.gitignore` is in the project root and that `.env.local` is **not** tracked:

```bash
git status
```

You should **not** see `.env.local` or `node_modules/` or `.venv/` in the list.

### 11.2 Create the repository on GitHub

1. Go to **https://github.com/new**.
2. **Repository name:** `classcraft` · choose **Public** or **Private**.
3. ❗ Leave **"Add a README"**, **.gitignore** and **license** **unchecked** (you already have them).
4. Click **Create repository**. GitHub shows you a URL like `https://github.com/YOUR-USERNAME/classcraft.git`.

### 11.3 Commit and push

In your project root:

```bash
git init
git add .
git commit -m "Initial commit: ClassCraft timetable generator"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/classcraft.git
git push -u origin main
```

> 🔑 **Asked to log in?** GitHub no longer accepts account passwords on the command line. Sign in through the browser prompt (Git Credential Manager does this automatically), or create a **Personal Access Token** at *GitHub → Settings → Developer settings → Personal access tokens* and use it as the password.

Refresh the repo page — your README, with the diagrams, appears on the front page.

### 11.4 Later updates

```bash
git add .
git commit -m "Describe what you changed"
git push
```

### 11.5 ⚠️ If you ever commit a secret by accident

Removing the file in a later commit is **not enough** — it stays in history. Instead: go to Supabase → **Project Settings → API Keys** and **rotate/regenerate** the key, then update `.env.local`.

---

## 12. Deploying online (optional)

When you want teachers and students to use it from anywhere:

| Part | Suggested free/cheap host | Notes |
|---|---|---|
| **Web app** | Vercel, Netlify or Cloudflare Pages | Build command `npm run build` · output folder `dist` · add the 3 `VITE_…` variables in the host's settings |
| **Solver** | Render, Railway or Fly.io | Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT` · root directory `solver` |
| **Database** | Already online (Supabase) | — |

After deploying:
1. Set `VITE_SOLVER_URL` on the web host to your **solver's public https URL**, then redeploy the web app.
2. In Supabase **Authentication → URL Configuration**, set the **Site URL** to your live website and add `https://YOUR-SITE/**` to **Redirect URLs**.
3. Single-page-app routing: make sure the host rewrites all paths to `index.html` (Vercel/Netlify/Cloudflare Pages do this for Vite apps by default or with a one-line setting) so links like `/t/school/10-a` work when opened directly.
4. Turn **Confirm email ON** in Supabase.

---

## 13. Troubleshooting

| Symptom | Likely cause → fix |
|---|---|
| **Blank page / "Supabase env variables are missing"** in the browser console | `.env.local` missing or misspelled. Names must be exactly `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. **Restart `npm run dev`.** |
| **`Invalid API key`** or **`Failed to fetch`** on login | Wrong key/URL copied. Re-copy from *Project Settings → API Keys*. No spaces or quotes. |
| **"relation … does not exist"** | `schema.sql` wasn't run (or failed). Re-run it in the SQL Editor and check the 9 tables exist. |
| **"new row violates row-level security policy"** | You're signed out/expired, or the SQL file wasn't fully applied. Sign in again; re-run `schema.sql`. |
| Sign-up works but you **can't log in** | "Confirm email" is ON — click the link sent to your inbox (check spam), or turn it off for local testing. |
| **Magic link opens a wrong/blank page** | Add the redirect URLs from [6.2](#62-redirect-urls-required-for-magic-links--google). |
| Faculty login says **"Email not registered"** | The admin must first add that exact email under **Faculty**. Matching ignores upper/lower case. |
| Faculty sees **"Profile not linked"** | The email they signed in with differs from the one in the Faculty list. |
| Overview shows solver **Offline** | Start it ([step 8](#8-set-up-and-start-the-solver)); confirm `http://localhost:8000/health` opens; check `VITE_SOLVER_URL`. |
| **`uvicorn` not recognized** | The virtual environment isn't active. Activate it (`(.venv)` should show in the prompt) and re-run `pip install -r requirements.txt`. |
| **`ortools` fails to install** | Use Python **3.10–3.12** (very new Python versions may lack wheels yet). Run `python --version`. |
| Auto-Generate says **"No clash-free timetable possible"** | Follow the message: add rooms, raise a teacher's *Max/Day*, free blocked slots, unlock manual classes, or reduce weekly hours. The Overview **health check** usually points to the exact cause. |
| Auto-Generate says **"ran out of time"** | Click again, reduce locked classes, or add more rooms. |
| A student link shows **"Timetable Not Found"** | Check the institution code and class code (lowercase, e.g. `/t/my-school/10-a`), and that the class exists. |
| **Excel import** adds nothing | The first row must be headers named like the template (`name`, `email`, …). Use **Template** to download a correct file. |
| `npm install` errors about **engine / Node version** | Upgrade Node to 20.19+ or 22.12+. |
| Styles look unstyled / plain | `src/index.css` must start with `@import "tailwindcss";` and `@tailwindcss/vite` must be in `vite.config.ts`. |

Still stuck? Open the browser **Developer Tools → Console** (F12) and the solver terminal — the real error message is almost always shown there.

---

## ✅ Quick-start cheat sheet

```bash
# 1) frontend packages
npm install

# 2) database: paste database/schema.sql into Supabase → SQL Editor → Run

# 3) connect
cp .env.example .env.local        # then fill in the 3 values

# 4) solver  (second terminal)
cd solver && python -m venv .venv && .venv\Scripts\Activate.ps1
pip install -r requirements.txt && uvicorn main:app --reload --port 8000

# 5) web app (first terminal, project root)
npm run dev                        # → http://localhost:5173
```
