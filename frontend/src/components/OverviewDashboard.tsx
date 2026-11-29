import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users,
  Layers,
  DoorOpen,
  BookOpen,
  Link2,
  CalendarClock,
  CheckCircle2,
  Circle,
  ArrowRight,
  Copy,
  Check,
  Cpu,
  QrCode,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import QRCodeModal from "./QRCodeModal";
import { supabase } from "../lib/supabase";
import { SOLVER_URL } from "../lib/utils";
import { preflight, type NavTab } from "../lib/validate";
import type {
  CourseAllocation,
  Faculty,
  Institution,
  Room,
  StudentGroup,
  Subject,
} from "../types/database";
import {
  AnimatedNumber,
  EmptyState,
  ProgressRing,
  SectionTitle,
  toast,
} from "./ui";

interface OverviewProps {
  institution: Institution;
  onNavigate: (tab: NavTab) => void;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default function OverviewDashboard({
  institution,
  onNavigate,
}: OverviewProps) {
  const isSchool = institution.mode === "school";

  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allocations, setAllocations] = useState<CourseAllocation[]>([]);
  const [entryCount, setEntryCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const [solverOnline, setSolverOnline] = useState<boolean | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<{
    title: string;
    url: string;
  } | null>(null);

  const load = useCallback(async () => {
    const id = institution.id;
    const [fac, grp, rm, subj, alloc, ent] = await Promise.all([
      supabase.from("faculty").select("*").eq("institution_id", id),
      supabase
        .from("student_groups")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase.from("rooms").select("*").eq("institution_id", id),
      supabase.from("subjects").select("*").eq("institution_id", id),
      supabase.from("course_allocations").select("*").eq("institution_id", id),
      supabase
        .from("timetable_entries")
        .select("id", { count: "exact", head: true })
        .eq("institution_id", id),
    ]);
    setFaculty((fac.data as Faculty[]) || []);
    setGroups((grp.data as StudentGroup[]) || []);
    setRooms((rm.data as Room[]) || []);
    setSubjects((subj.data as Subject[]) || []);
    setAllocations((alloc.data as CourseAllocation[]) || []);
    setEntryCount(ent.count || 0);
    setLoaded(true);
  }, [institution.id]);

  const checkSolver = useCallback(async () => {
    setSolverOnline(null);
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch(`${SOLVER_URL}/health`, { signal: ctrl.signal });
      setSolverOnline(res.ok);
    } catch {
      setSolverOnline(false);
    } finally {
      window.clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    load();
    checkSolver();
  }, [load, checkSolver]);

  const checklist: { label: string; done: boolean; tab: NavTab }[] = [
    {
      label: `Add ${isSchool ? "teachers" : "faculty"}`,
      done: faculty.length > 0,
      tab: "faculty",
    },
    { label: "Add rooms & labs", done: rooms.length > 0, tab: "rooms" },
    {
      label: `Add ${isSchool ? "classes & sections" : "batches & semesters"}`,
      done: groups.length > 0,
      tab: "groups",
    },
    {
      label: `Add ${isSchool ? "subjects" : "courses & labs"}`,
      done: subjects.length > 0,
      tab: "subjects",
    },
    {
      label: "Map course allocations",
      done: allocations.length > 0,
      tab: "allocations",
    },
    { label: "Generate the timetable", done: entryCount > 0, tab: "timetable" },
  ];
  const done = checklist.filter((c) => c.done).length;
  const pct = Math.round((done / checklist.length) * 100);
  const nextStep = checklist.find((c) => !c.done);

  const issues = useMemo(
    () =>
      loaded
        ? preflight({
            institution,
            faculty,
            groups,
            rooms,
            subjects,
            allocations,
          })
        : [],
    [loaded, institution, faculty, groups, rooms, subjects, allocations],
  );
  const blocking = issues.filter((i) => i.level !== "info");

  const stats: {
    label: string;
    value: number;
    icon: LucideIcon;
    tab: NavTab;
    tone: string;
  }[] = [
    {
      label: isSchool ? "Teachers" : "Faculty",
      value: faculty.length,
      icon: Users,
      tab: "faculty",
      tone: "#6366f1",
    },
    {
      label: isSchool ? "Classes" : "Batches",
      value: groups.length,
      icon: Layers,
      tab: "groups",
      tone: "#0ea5e9",
    },
    {
      label: "Rooms & Labs",
      value: rooms.length,
      icon: DoorOpen,
      tab: "rooms",
      tone: "#f59e0b",
    },
    {
      label: isSchool ? "Subjects" : "Courses",
      value: subjects.length,
      icon: BookOpen,
      tab: "subjects",
      tone: "#ec4899",
    },
    {
      label: "Allocations",
      value: allocations.length,
      icon: Link2,
      tab: "allocations",
      tone: "#8b5cf6",
    },
    {
      label: "Scheduled Slots",
      value: entryCount,
      icon: CalendarClock,
      tab: "timetable",
      tone: "#10b981",
    },
  ];

  const linkFor = (code: string) =>
    `${window.location.origin}/t/${institution.code}/${code}`;

  const copy = async (text: string, id: string, msg = "Link copied") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast(msg);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      toast("Couldn't access clipboard — copy manually.", "error");
    }
  };

  const copyAll = () =>
    copy(
      [
        `*${institution.name} — Class Timetables*`,
        "",
        ...groups.map((g) => `${g.name}: ${linkFor(g.code)}`),
      ].join("\n"),
      "__all",
      "All links copied for WhatsApp",
    );

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div
        className="relative overflow-hidden rounded-2xl p-6 sm:p-7 text-white anim-fade-up"
        style={{ background: "var(--brand-grad)" }}
      >
        <div className="absolute -right-10 -top-16 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute right-24 -bottom-20 w-56 h-56 rounded-full bg-cyan-300/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="max-w-xl">
            <div className="text-white/75 text-sm">{greeting()} 👋</div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold mt-1">
              {institution.name}
            </h2>
            <p className="text-white/80 text-sm mt-2">
              {done === checklist.length
                ? "Everything is set up. Tweak your timetable in the Studio or assign today's proxies."
                : `${checklist.length - done} step${checklist.length - done > 1 ? "s" : ""} left before your first clash-free timetable.`}
            </p>
            {nextStep && (
              <button
                onClick={() => onNavigate(nextStep.tab)}
                className="btn mt-4 bg-white text-indigo-700 hover:bg-white/90 shadow-lg"
              >
                <Sparkles className="w-4 h-4" /> Next: {nextStep.label}{" "}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="bg-white/15 backdrop-blur rounded-2xl p-4 border border-white/25 [&_circle:first-of-type]:stroke-white/25 [&_div]:text-white">
            <ProgressRing pct={pct} size={104} />
          </div>
        </div>
      </div>

      {/* Solver banner */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 anim-fade-up">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl grid place-items-center"
            style={{ background: "var(--brand-grad-soft)" }}
          >
            <Cpu className="w-5 h-5 text-brand" />
          </div>
          <div>
            <div className="text-sm font-semibold text-fg">
              OR-Tools Constraint Solver
            </div>
            <div className="text-xs text-muted">
              {solverOnline === null
                ? "Checking connection…"
                : solverOnline
                  ? "Connected and ready to generate clash-free schedules"
                  : "Offline — run uvicorn in the solver/ folder to auto-generate (manual scheduling still works)"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`chip ${solverOnline ? "!text-ok !border-ok/30 !bg-ok/10" : solverOnline === false ? "!text-warn !border-warn/30 !bg-warn/10" : ""}`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full bg-current"
              style={{
                animation:
                  solverOnline === null ? "pulse-dot 1s infinite" : undefined,
              }}
            />
            {solverOnline === null
              ? "Checking"
              : solverOnline
                ? "Online"
                : "Offline"}
          </span>
          <button className="icon-btn" onClick={checkSolver} title="Re-check">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 stagger">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <button
              key={s.label}
              onClick={() => onNavigate(s.tab)}
              className="card card-hover p-4 text-left group cursor-pointer relative overflow-hidden"
            >
              <div
                className="absolute -right-6 -top-6 w-24 h-24 rounded-full opacity-[.12] blur-xl transition-opacity group-hover:opacity-30"
                style={{ background: s.tone }}
              />
              <div className="relative flex items-center justify-between mb-3">
                <div
                  className="w-10 h-10 rounded-xl grid place-items-center"
                  style={{ background: `${s.tone}22`, color: s.tone }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-faint group-hover:text-fg group-hover:translate-x-1 transition-all" />
              </div>
              <div className="relative font-display text-3xl font-extrabold text-fg">
                <AnimatedNumber value={s.value} />
              </div>
              <div className="relative text-xs text-muted mt-0.5">
                {s.label}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Checklist */}
        <div className="card p-5 space-y-4">
          <SectionTitle
            title="Setup roadmap"
            hint="Tick every step to unlock auto-generation."
            right={
              <span className="chip">
                {done}/{checklist.length}
              </span>
            }
          />
          <div className="space-y-2">
            {checklist.map((step, i) => (
              <button
                key={step.label}
                onClick={() => onNavigate(step.tab)}
                style={{ animationDelay: `${i * 50}ms` }}
                className="anim-fade-up w-full flex items-center justify-between p-3 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-sm transition cursor-pointer group"
              >
                <span className="flex items-center gap-3">
                  {step.done ? (
                    <CheckCircle2 className="w-5 h-5 text-ok shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-faint shrink-0" />
                  )}
                  <span
                    className={
                      step.done
                        ? "text-muted line-through"
                        : "text-fg font-medium"
                    }
                  >
                    {step.label}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 text-faint group-hover:text-fg group-hover:translate-x-1 transition-all" />
              </button>
            ))}
          </div>
        </div>

        {/* Health check */}
        <div className="card p-5 space-y-4">
          <SectionTitle
            icon={ShieldCheck}
            title="Pre-flight health check"
            hint="Problems here would stop the solver — fix them first."
          />
          {!loaded ? (
            <div className="space-y-2">
              <div className="skeleton h-12" />
              <div className="skeleton h-12" />
            </div>
          ) : issues.length === 0 ? (
            <div className="alert alert-ok">
              <CheckCircle2 className="w-4 h-4 mt-0.5" /> All checks passed.
              Your data is ready for scheduling.
            </div>
          ) : (
            <div className="space-y-2 max-h-[22rem] overflow-y-auto pr-1">
              {issues.slice(0, 12).map((i, idx) => (
                <button
                  key={idx}
                  onClick={() => i.tab && onNavigate(i.tab)}
                  className={`w-full text-left alert ${i.level === "error" ? "alert-error" : i.level === "warn" ? "alert-warn" : "alert-info"} !text-xs hover:brightness-110 transition cursor-pointer`}
                >
                  <span className="flex-1 leading-relaxed text-fg/90">
                    {i.message}
                  </span>
                  {i.tab && (
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                </button>
              ))}
              {issues.length > 12 && (
                <div className="text-xs text-faint text-center">
                  +{issues.length - 12} more
                </div>
              )}
            </div>
          )}
          {loaded && blocking.length === 0 && issues.length > 0 && (
            <div className="text-xs text-muted">
              Only informational notes — you're good to generate.
            </div>
          )}
        </div>
      </div>

      {/* Student links */}
      <div className="card p-5 space-y-4">
        <SectionTitle
          title="Public student timetable links"
          hint="Share in class WhatsApp groups — no student login needed."
          right={
            groups.length > 0 ? (
              <button className="btn btn-soft btn-sm" onClick={copyAll}>
                {copiedId === "__all" ? (
                  <Check className="w-3.5 h-3.5 text-ok" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}{" "}
                Copy all
              </button>
            ) : undefined
          }
        />
        {groups.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={`No ${isSchool ? "classes" : "batches"} yet`}
            hint="Add them to generate shareable student links and QR codes."
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
            {groups.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-surface-2 border border-line"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-fg truncate">
                    {g.name}
                  </div>
                  <div className="text-[11px] font-mono text-ok truncate">
                    /t/{institution.code}/{g.code}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    className="icon-btn"
                    title="Copy link"
                    onClick={() => copy(linkFor(g.code), g.id)}
                  >
                    {copiedId === g.id ? (
                      <Check className="w-4 h-4 text-ok" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  <a
                    className="icon-btn"
                    title="Open"
                    href={linkFor(g.code)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <button
                    className="icon-btn"
                    title="Printable QR"
                    onClick={() =>
                      setQrTarget({
                        title: `${institution.name} - ${g.name}`,
                        url: linkFor(g.code),
                      })
                    }
                  >
                    <QrCode className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {qrTarget && (
        <QRCodeModal
          title={qrTarget.title}
          url={qrTarget.url}
          onClose={() => setQrTarget(null)}
        />
      )}
    </div>
  );
}
