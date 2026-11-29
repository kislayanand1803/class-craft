import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Share2,
  Check,
  FileDown,
  Coffee,
  Radio,
  UserCheck,
  SearchX,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { addTimetablePage, newPdf } from "../lib/pdf";
import {
  DAY_NAMES,
  cx,
  localDateStr,
  slotName,
  toMinutes,
  type Substitution,
} from "../lib/utils";
import type {
  Faculty,
  Institution,
  Room,
  StudentGroup,
  Subject,
  TimetableEntry,
} from "../types/database";
import {
  BrandLogo,
  BrandName,
  PageLoader,
  Toaster,
  toast,
} from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";

export default function StudentTimetablePage() {
  const { institutionCode, classCode } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [institution, setInstitution] = useState<Institution | null>(null);
  const [group, setGroup] = useState<StudentGroup | null>(null);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [subs, setSubs] = useState<Substitution[]>([]);

  const todayName = DAY_NAMES[new Date().getDay()];
  const [dayTab, setDayTab] = useState(todayName);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const { data: inst } = await supabase
          .from("institutions")
          .select("*")
          .eq("code", institutionCode?.toLowerCase())
          .maybeSingle();
        if (!inst)
          throw new Error(`Institution "${institutionCode}" not found.`);
        const { data: grp } = await supabase
          .from("student_groups")
          .select("*")
          .eq("institution_id", inst.id)
          .eq("code", classCode?.toLowerCase())
          .maybeSingle();
        if (!grp)
          throw new Error(
            `Class/Batch "${classCode}" not found in ${inst.name}.`,
          );

        const [e, s, f, r] = await Promise.all([
          supabase
            .from("timetable_entries")
            .select("*")
            .eq("institution_id", inst.id)
            .eq("group_id", grp.id),
          supabase.from("subjects").select("*").eq("institution_id", inst.id),
          supabase.from("faculty").select("*").eq("institution_id", inst.id),
          supabase.from("rooms").select("*").eq("institution_id", inst.id),
        ]);
        const list = (e.data as TimetableEntry[]) || [];
        // Today's proxies — students should know when a substitute takes the class.
        let subList: Substitution[] = [];
        if (list.length) {
          const sb = await supabase
            .from("substitutions")
            .select("*")
            .eq("institution_id", inst.id)
            .eq("date", localDateStr())
            .in(
              "entry_id",
              list.map((x) => x.id),
            );
          subList = (sb.data as Substitution[]) || [];
        }
        if (cancelled) return;
        setInstitution(inst as Institution);
        setGroup(grp as StudentGroup);
        setEntries(list);
        setSubjects((s.data as Subject[]) || []);
        setFaculty((f.data as Faculty[]) || []);
        setRooms((r.data as Room[]) || []);
        setSubs(subList);
        const days = (inst as Institution).working_days;
        setDayTab(days.includes(todayName) ? todayName : days[0]);
      } catch (err) {
        if (!cancelled)
          setError(
            err instanceof Error ? err.message : "Could not load timetable.",
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [institutionCode, classCode, todayName]);

  const subj = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const fac = useMemo(() => new Map(faculty.map((f) => [f.id, f])), [faculty]);
  const room = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const subFor = (entryId: string) => subs.find((s) => s.entry_id === entryId);

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share)
        await navigator.share({
          title: `${institution?.name} — ${group?.name}`,
          url,
        });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        toast("Link copied");
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* user cancelled */
    }
  };

  if (loading) return <PageLoader label="Loading timetable…" />;

  if (error || !institution || !group) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <div className="card max-w-md w-full p-7 text-center space-y-4 anim-fade-up">
          <div className="mx-auto w-14 h-14 rounded-2xl grid place-items-center bg-bad/10">
            <SearchX className="w-7 h-7 text-bad" />
          </div>
          <h1 className="font-display text-lg font-bold text-fg">
            Timetable not found
          </h1>
          <p className="text-sm text-muted">{error}</p>
          <Link to="/login" className="btn btn-primary">
            <ArrowLeft className="w-4 h-4" /> Back to lookup
          </Link>
        </div>
      </div>
    );
  }

  const periods = Array.from(
    { length: institution.periods_per_day },
    (_, i) => i + 1,
  );
  const timing = (p: number) =>
    institution.period_timings?.find((t) => t.slot === p);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const isNow = (day: string, p: number) => {
    const t = timing(p);
    return (
      day === todayName &&
      !!t &&
      nowMin >= toMinutes(t.start) &&
      nowMin < toMinutes(t.end)
    );
  };

  const handlePdf = () => {
    const doc = newPdf();
    addTimetablePage(doc, {
      institution,
      title: "Class Timetable",
      subtitle: group.name,
      getCell: (d, p) =>
        entries
          .filter((e) => e.day_of_week === d && e.period_index === p)
          .map((e) => ({
            line1:
              subj.get(e.subject_id)?.code ||
              subj.get(e.subject_id)?.name ||
              "",
            line2: `${fac.get(e.faculty_id)?.short_code || ""} | ${room.get(e.room_id || "")?.name || ""}`,
            color: subj.get(e.subject_id)?.color_hex || "#6366f1",
          })),
    });
    doc.save(`${institution.code}_${group.code}_timetable.pdf`);
  };

  const Card = ({ e, day }: { e: TimetableEntry; day: string }) => {
    const s = subj.get(e.subject_id);
    const sub = day === todayName ? subFor(e.id) : undefined;
    const f = fac.get(sub ? sub.substitute_faculty_id : e.faculty_id);
    return (
      <div
        style={{ "--c": s?.color_hex || "#10b981" } as React.CSSProperties}
        className={cx("tt-card", isNow(day, e.period_index) && "picked")}
      >
        <div className="font-semibold text-fg truncate">
          {s?.name || "Class"}
        </div>
        <div className="text-[11px] text-muted mt-0.5 truncate">
          {f?.short_code || f?.name || ""} •{" "}
          {room.get(e.room_id || "")?.name || ""}
        </div>
        {sub && (
          <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-warn">
            <UserCheck className="w-3 h-3" />
            Substitute today
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 anim-fade-up">
          <div className="flex items-center gap-3.5">
            <BrandLogo size={46} />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-fg">
                {group.name}
              </h1>
              <p className="text-xs text-muted flex items-center gap-1.5">
                {institution.name} •{" "}
                <span className="inline-flex items-center gap-1 text-ok font-semibold">
                  <Radio className="w-3 h-3 animate-pulse" />
                  Live
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <button onClick={handleShare} className="btn btn-soft">
              {copied ? (
                <Check className="w-4 h-4 text-ok" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">
                {copied ? "Copied" : "Share"}
              </span>
            </button>
            <button
              onClick={handlePdf}
              disabled={entries.length === 0}
              className="btn btn-soft"
            >
              <FileDown className="w-4 h-4" />
              <span className="hidden sm:inline">PDF</span>
            </button>
            <Link to="/login" className="btn btn-soft">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Switch class</span>
            </Link>
          </div>
        </header>

        {entries.length === 0 && (
          <div className="card p-10 text-center anim-fade-up">
            <Coffee className="w-8 h-8 mx-auto text-faint mb-3" />
            <div className="text-sm font-semibold text-fg">
              Timetable not published yet
            </div>
            <p className="text-xs text-muted mt-1">
              Check back soon — it will appear here automatically.
            </p>
          </div>
        )}

        {/* Mobile: day view */}
        <div className="md:hidden space-y-3 anim-fade-up">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {institution.working_days.map((d) => (
              <button
                key={d}
                onClick={() => setDayTab(d)}
                className={cx(
                  "btn btn-sm shrink-0",
                  dayTab === d ? "btn-primary" : "btn-soft",
                )}
              >
                {d}
                {d === todayName && " •"}
              </button>
            ))}
          </div>
          <div className="space-y-2" key={dayTab}>
            {periods.map((p) => {
              const t = timing(p);
              const items = entries.filter(
                (e) => e.day_of_week === dayTab && e.period_index === p,
              );
              if (t?.is_break)
                return (
                  <div
                    key={p}
                    className="px-4 py-2.5 rounded-xl bg-warn/10 border border-warn/30 text-xs font-bold text-warn uppercase tracking-widest flex items-center gap-2"
                  >
                    <Coffee className="w-3.5 h-3.5" />
                    {t.label || "Break"}{" "}
                    <span className="ml-auto font-normal tabular-nums normal-case tracking-normal">
                      {t.start}–{t.end}
                    </span>
                  </div>
                );
              return (
                <div key={p} className="flex gap-3 anim-fade-up">
                  <div className="w-14 shrink-0 text-right pt-1">
                    <div className="text-xs font-bold text-fg">
                      {slotName(institution, p)}
                    </div>
                    {t && (
                      <div className="text-[10px] text-faint tabular-nums">
                        {t.start}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-h-[2.75rem]">
                    {items.length ? (
                      <div className="space-y-1">
                        {items.map((e) => (
                          <Card key={e.id} e={e} day={dayTab} />
                        ))}
                      </div>
                    ) : (
                      <div className="h-full min-h-[2.75rem] rounded-xl border border-dashed border-line grid place-items-center text-[11px] text-faint">
                        Free
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop: week grid */}
        <div className="hidden md:block card overflow-x-auto anim-fade-up">
          <table className="w-full border-collapse text-left min-w-[760px]">
            <thead>
              <tr className="bg-surface-2 border-b border-line">
                <th className="p-3 text-[10px] font-bold text-faint uppercase w-20 border-r border-line">
                  Day
                </th>
                {periods.map((p) => {
                  const t = timing(p);
                  return (
                    <th
                      key={p}
                      className="p-3 text-center border-r border-line last:border-r-0"
                    >
                      <div
                        className={cx(
                          "text-xs font-bold",
                          t?.is_break ? "text-warn" : "text-fg",
                        )}
                      >
                        {slotName(institution, p)}
                      </div>
                      {t && (
                        <div className="text-[10px] text-faint font-normal mt-0.5 tabular-nums">
                          {t.start} – {t.end}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {institution.working_days.map((day) => (
                <tr
                  key={day}
                  className={cx(
                    "border-b border-line last:border-b-0",
                    day === todayName && "bg-brand/[0.05]",
                  )}
                >
                  <td className="p-3 font-bold text-xs border-r border-line bg-surface-2/60">
                    <span
                      className={
                        day === todayName ? "text-brand" : "text-muted"
                      }
                    >
                      {day}
                      {day === todayName && " •"}
                    </span>
                  </td>
                  {periods.map((p) => {
                    if (timing(p)?.is_break)
                      return (
                        <td
                          key={p}
                          className="p-2 text-center align-middle border-r border-line last:border-r-0"
                          style={{
                            background:
                              "repeating-linear-gradient(135deg, color-mix(in srgb, var(--warn) 12%, transparent) 0 8px, transparent 8px 16px)",
                          }}
                        >
                          <span className="text-[10px] font-bold uppercase tracking-widest text-warn">
                            {timing(p)?.label || "Break"}
                          </span>
                        </td>
                      );
                    const items = entries.filter(
                      (e) => e.day_of_week === day && e.period_index === p,
                    );
                    return (
                      <td
                        key={p}
                        className="p-1.5 align-top border-r border-line last:border-r-0 h-[5rem] min-w-[7.5rem]"
                      >
                        {items.length === 0 ? (
                          <div className="h-full min-h-[4rem] grid place-items-center text-faint text-xs">
                            —
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {items.map((e) => (
                              <Card key={e.id} e={e} day={day} />
                            ))}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer className="text-center text-[11px] text-faint pb-4">
          Powered by <BrandName className="text-xs" />
        </footer>
      </div>
      <Toaster />
    </div>
  );
}
