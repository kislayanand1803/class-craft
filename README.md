<div align="center">

# 📅 ClassCraft

**Smart timetable generator for schools and colleges.**
Clash-free schedules in minutes — labs, rooms, faculty limits and daily proxies handled for you.

![React](https://img.shields.io/badge/React-frontend-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-typed-3178c6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-v4-38bdf8?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ecf8e?logo=supabase&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-OR--Tools-009688?logo=fastapi&logoColor=white)

</div>

> 👉 **Want to run it?** Jump to the **[Setup Guide](SETUP.md)** — it takes about 15 minutes.

---

## ✨ What is ClassCraft?

Building a timetable by hand is slow and error-prone: one teacher can't be in two rooms, a lab needs two back-to-back periods, and a sick teacher means someone has to be found *right now*. ClassCraft turns that into a guided process:

1. Enter your teachers, classes, rooms and subjects (or import them from Excel).
2. Say who teaches what to which class.
3. Press **Auto-Generate** — a constraint solver builds a clash-free timetable.
4. Fine-tune it by dragging classes around, then share it with students via a link or QR code.

It works for both **schools (K–12)** — classes, sections, homerooms — and **colleges** — departments, lab batches, multi-slot practicals.

## 👥 Three portals, one app

| Portal | Who | What they can do |
|---|---|---|
| **Admin** (`/admin/dashboard`) | Principal / timetable coordinator | Set up everything, generate and edit timetables, assign daily proxies, export PDFs, share links |
| **Faculty** (`/faculty/dashboard`) | Teachers / lecturers | See today's schedule and next class, weekly grid, proxy duties assigned to them, download their PDF |
| **Student** (`/t/<institution>/<class>`) | Students & parents | View their live timetable with **no login** — via WhatsApp link or printed QR code. Shows today's substitute teachers |

## 🚀 Features

**Setup**
- 3-step onboarding wizard (school/college, working days, bell timings, lunch break)
- Manage faculty, classes/batches, rooms & labs, subjects — add, **edit**, search, filter, delete (with confirmation)
- **Excel import** with downloadable templates for faculty, rooms, classes, subjects and allocations
- Type `10-A, 10-B, 10-C` to create several classes at once
- Assign one subject to **many classes in one click**
- Faculty **availability grid** — block the slots a teacher can't teach

**Scheduling**
- **One-click auto-generation** using Google OR-Tools (CP-SAT)
- **Pre-flight health check** catches impossible setups *before* the solver runs (e.g. a teacher allocated more hours than their daily limit allows) and links straight to the fix
- **Timetable Studio**: view by class, faculty or room · drag-and-drop **or tap-to-move** (works on phones) · click an empty cell to add a class manually · live clash detection · undo · lab blocks move as one unit
- **Keep manual edits** when regenerating — the solver schedules around locked classes
- Automatic rollback if a regeneration fails

**Daily operations**
- **Proxy manager**: pick an absent teacher → see who is free → assign (or **auto-assign** all periods) → copy a formatted list for the staff WhatsApp group

**Sharing & export**
- Public student links + **printable QR poster**
- Colour-coded **PDF export** for one class, teacher or room — or all at once

**Experience**
- Light / dark mode, smooth animations, fully responsive
- Role-aware security (row-level security in the database)

## 🧩 How it works

```mermaid
flowchart LR
    A[Admin enters data<br/>or imports Excel] --> B[(Supabase<br/>PostgreSQL)]
    B --> C{Auto-Generate}
    C -->|rooms, faculty, groups,<br/>subjects, allocations,<br/>locked classes| D[FastAPI Solver<br/>OR-Tools CP-SAT]
    D -->|clash-free entries| B
    B --> E[Admin: Timetable Studio<br/>drag, add, undo]
    B --> F[Faculty portal]
    B --> G[Student page<br/>public link / QR]
    E -->|proxies| B
```

**The solver in plain words.** Every subject allocation is split into *sessions* (e.g. 4 hrs/week = 4 sessions; a 2-slot lab = 1 two-period block). For each session the solver picks a day, a start period and a room, subject to these rules:

| Hard rules (never broken) | Soft goal (optimised) |
|---|---|
| A teacher teaches one class at a time | Spread a subject's sessions across different days |
| A room hosts one class at a time | |
| A class attends one session at a time | |
| A parent section and its lab batches never overlap (but sibling batches **can** run in parallel) | |
| Teacher's max periods per day | |
| Teacher's blocked (unavailable) slots | |
| Nothing is scheduled in break slots | |
| Lab blocks stay consecutive | |
| Room type and capacity fit the class | |
| Locked (manually placed) classes are kept | |

If no solution exists, the solver says why (e.g. *"'Theory' for CSE-5A has nowhere to go — the teacher's blocked slots, breaks or room availability leave no free time"*).

## 🛠 Tech stack

| Layer | Technology |
|---|---|
| Frontend | **React**, **TypeScript**, **Vite**, **React Router** |
| Styling | **Tailwind CSS v4** with a CSS-variable design system (light/dark themes), pure-CSS animations |
| Icons / QR / Export | `lucide-react`, `qrcode.react`, `jspdf` + `jspdf-autotable`, `xlsx` |
| Backend-as-a-service | **Supabase** — PostgreSQL, Auth (email/password, magic link, Google), Row Level Security |
| Solver | **Python**, **FastAPI**, **Google OR-Tools CP-SAT**, Pydantic |

## 📁 Project structure

```
classcraft/
├── database/
│   └── schema.sql            # tables, indexes, row-level security, helper functions
├── solver/
│   ├── main.py               # FastAPI + OR-Tools timetable solver
│   └── requirements.txt
├── src/
│   ├── pages/                # LoginPage, AdminDashboard, FacultyDashboard, StudentTimetablePage
│   ├── components/
│   │   ├── managers/         # Faculty, Groups, Rooms, Subjects, Allocations
│   │   ├── TimetableStudio.tsx, ProxyManager.tsx, OverviewDashboard.tsx
│   │   ├── SettingsManager.tsx, OnboardingWizard.tsx, QRCodeModal.tsx
│   │   └── ui.tsx, ThemeToggle.tsx   # shared UI kit (toasts, modals, loaders)
│   ├── lib/                  # supabase client, excel, pdf, validation, theme, utils
│   ├── types/database.ts     # TypeScript row types
│   ├── index.css             # design tokens + component styles
│   ├── App.tsx, main.tsx     # routing & entry
├── public/
├── .env.example              # copy to .env.local
├── README.md
└── SETUP.md                  # step-by-step installation guide
```

## 🗄 Data model

```mermaid
erDiagram
    institutions ||--o{ profiles : has
    institutions ||--o{ faculty : employs
    institutions ||--o{ rooms : owns
    institutions ||--o{ student_groups : has
    institutions ||--o{ subjects : offers
    student_groups ||--o{ student_groups : "parent / lab batch"
    student_groups ||--o{ course_allocations : "gets"
    subjects ||--o{ course_allocations : "taught as"
    faculty ||--o{ course_allocations : teaches
    course_allocations }o--|| institutions : in
    timetable_entries }o--|| student_groups : for
    timetable_entries }o--|| subjects : of
    timetable_entries }o--|| faculty : by
    timetable_entries }o--o| rooms : in
    timetable_entries ||--o{ substitutions : "covered by"
```

Everything hangs off `institutions`; deleting an institution (or a class, teacher, subject…) cascades to the rows that depend on it. See [`database/schema.sql`](database/schema.sql) for full column definitions.

## 🔐 Security model

Security is enforced in the **database** with Row Level Security — not just in the UI.

- **Admins** can read and write only their own institution's data.
- **Faculty** can read their institution's data (matched by their login email) but cannot change it.
- **Signed-out visitors** can read what student pages need (timetables, subjects, rooms, class names, teacher *names/codes*) and nothing else. Faculty **emails and availability are never exposed**, and visitors can't write anything.
- Nobody can promote themselves to admin; a faculty user opening the admin URL is redirected.
- The login page checks "is this email registered?" through a database function that answers only yes/no.

The browser only ever holds the Supabase **publishable/anon** key, which is safe to expose *because* of these policies. Never put a `service_role` key in the frontend.

## ⚠️ Known limitations

- The solver runs as a separate Python service, so it must be started (and hosted) alongside the web app. Without it you can still build timetables manually in the Studio.
- Locked-class support means *manually placed* classes; there is no per-cell lock toggle yet.
- Parallel lab batches are modelled through the parent/child section relationship; other cross-group sharing (electives spanning sections) isn't modelled yet.

## 🗺 Ideas for next steps

Electives shared across sections · teacher preferences (preferred days/slots) · room-capacity warnings in the grid · iCal / Google Calendar export · multi-admin per institution · push/e-mail notifications for proxies.

---

<div align="center">Built with ❤️ for teachers who'd rather teach than schedule.</div>
