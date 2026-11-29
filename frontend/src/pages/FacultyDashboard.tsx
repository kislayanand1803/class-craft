import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LogOut,
  BellRing,
  BookOpen,
  Clock,
  FileDown,
  CalendarCheck,
  Radio,
  Coffee,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { addTimetablePage, newPdf } from "../lib/pdf";
import {
  DAY_NAMES,
  cx,
  errMsg,
  escapeLike,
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
  Alert,
  AnimatedNumber,
  BrandLogo,
  EmptyState,
  PageLoader,
  Toaster,
  toast,
} from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";

export default function FacultyDashboard() {
  const navigate = useNavigate();
  const todayStr = localDateStr();
  const todayName = DAY_NAMES[new Date().getDay()];

  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<Faculty | null>(null);
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [extraEntries, setExtraEntries] = useState<TimetableEntry[]>([]);
  const [proxies, setProxies] = useState<Substitution[]>([]);
  const [covered, setCovered] = useState<Substitution[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [allFaculty, setAllFaculty] = useState<Faculty[]>([]);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) return navigate("/login", { replace: true });
        const email = session.user.email || "";
        setUserEmail(email);

        let fac: Faculty | null = null;
        const byUser = await supabase
          .from("faculty")
          .select("*")
          .eq("user_id", session.user.id)
          .limit(1);
        if (byUser.data?.[0]) fac = byUser.data[0] as Faculty;
        else {
          const byMail = await supabase
            .from("faculty")
            .select("*")
            .ilike("email", escapeLike(email))
            .limit(1);
          if (byMail.data?.[0]) fac = byMail.data[0] as Faculty;
        }
        if (!fac)
          throw new Error(
            `No faculty profile found for ${email}. Ask your timetable coordinator to add this email under Faculty.`,
          );
        if (cancelled) return;
        setMe(fac);
        const iid = fac.institution_id;

        const [inst, mine, prox, cov, subj, grp, rm, allFac] =
          await Promise.all([
            supabase.from("institutions").select("*").eq("id", iid).single(),
            supabase
              .from("timetable_entries")
              .select("*")
              .eq("institution_id", iid)
              .eq("faculty_id", fac.id),
            supabase
              .from("substitutions")
              .select("*")
              .eq("institution_id", iid)
              .eq("substitute_faculty_id", fac.id)
              .gte("date", todayStr)
              .order("date"),
            supabase
              .from("substitutions")
              .select("*")
              .eq("institution_id", iid)
              .eq("original_faculty_id", fac.id)
              .gte("date", todayStr)
              .order("date"),
            supabase.from("subjects").select("*").eq("institution_id", iid),
            supabase
              .from("student_groups")
              .select("*")
              .eq("institution_id", iid),
            supabase.from("rooms").select("*").eq("institution_id", iid),
            supabase.from("faculty").select("*").eq("institution_id", iid),
          ]);
        if (inst.error) throw inst.error;
        const proxList = (prox.data as Substitution[]) || [];
        const mineList = (mine.data as TimetableEntry[]) || [];
        const missing = proxList
          .map((p) => p.entry_id)
          .filter((id) => !mineList.some((e) => e.id === id));
        if (missing.length) {
          const ex = await supabase
            .from("timetable_entries")
            .select("*")
            .in("id", missing);
          if (!cancelled) setExtraEntries((ex.data as TimetableEntry[]) || []);
        }
        if (cancelled) return;
        setInstitution(inst.data as Institution);
        setEntries(mineList);
        setProxies(proxList);
        setCovered((cov.data as Substitution[]) || []);
        setSubjects((subj.data as Subject[]) || []);
        setGroups((grp.data as StudentGroup[]) || []);
        setRooms((rm.data as Room[]) || []);
        setAllFaculty((allFac.data as Faculty[]) || []);
      } catch (err) {
        if (!cancelled) setError(errMsg(err, "Could not load your schedule."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, todayStr]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/login", { replace: true });
  };

  const subj = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const grp = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const room = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const entryById = useMemo(
    () => new Map([...entries, ...extraEntries].map((e) => [e.id, e])),
    [entries, extraEntries],
  );
  const facName = (id: string) =>
    allFaculty.find((f) => f.id === id)?.name || "a colleague";

  // Substituted-away classes today are not mine to teach
  const coveredToday = new Set(
    covered.filter((c) => c.date === todayStr).map((c) => c.entry_id),
  );
  const proxyToday = proxies
    .filter((p) => p.date === todayStr)
    .map((p) => entryById.get(p.entry_id))
    .filter(Boolean) as TimetableEntry[];

  const todayItems = useMemo(() => {
    const own = entries
      .filter((e) => e.day_of_week === todayName)
      .map((e) => ({ e, proxy: false, away: coveredToday.has(e.id) }));
    const px = proxyToday.map((e) => ({ e, proxy: true, away: false }));
    return [...own, ...px].sort((a, b) => a.e.period_index - b.e.period_index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, proxyToday.length, covered, todayName]);

  if (loading) return <PageLoader label="Loading your schedule…" />;

  if (error || !institution || !me) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <div className="card max-w-md w-full p-6 space-y-4 text-center anim-fade-up">
          <div className="mx-auto w-fit">
            <BrandLogo size={48} />
          </div>
          <h1 className="font-display text-lg font-bold text-fg">
            Profile not linked
          </h1>
          <Alert kind="warn">{error}</Alert>
          <button onClick={handleLogout} className="btn btn-soft">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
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
  const status = (p: number) => {
    const t = timing(p);
    if (!t) return "upcoming";
    const s = toMinutes(t.start),
      e = toMinutes(t.end);
    return nowMin >= e ? "done" : nowMin >= s ? "ongoing" : "upcoming";
  };
  const activeItems = todayItems.filter((i) => !i.away);
  const ongoing = activeItems.find(
    (i) => status(i.e.period_index) === "ongoing",
  );
  const next = activeItems.find((i) => status(i.e.period_index) === "upcoming");
  const focus = ongoing || next;
  const focusTiming = focus ? timing(focus.e.period_index) : undefined;
  const minsToStart = focusTiming ? toMinutes(focusTiming.start) - nowMin : 0;

  const myToday =
    entries.filter(
      (e) => e.day_of_week === todayName && !coveredToday.has(e.id),
    ).length + proxyToday.length;

  const handleExportPDF = () => {
    const doc = newPdf();
    addTimetablePage(doc, {
      institution,
      title: "Faculty Timetable",
      subtitle: `${me.name} (${me.department || "Staff"})`,
      getCell: (d, p) =>
        entries
          .filter((e) => e.day_of_week === d && e.period_index === p)
          .map((e) => ({
            line1:
              subj.get(e.subject_id)?.code ||
              subj.get(e.subject_id)?.name ||
              "",
            line2: `${grp.get(e.group_id)?.name || ""} | ${room.get(e.room_id || "")?.name || ""}`,
            color: subj.get(e.subject_id)?.color_hex || "#6366f1",
          })),
    });
    doc.save(`${me.name.replace(/\s+/g, "_")}_timetable.pdf`);
    toast("PDF downloaded");
  };

  const dayCounts = institution.working_days.map((d) => ({
    d,
    n: entries.filter((e) => e.day_of_week === d).length,
  }));
  const maxBar = Math.max(
    me.max_daily_periods,
    ...dayCounts.map((x) => x.n),
    1,
  );

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 anim-fade-up">
          <div className="flex items-center gap-3.5">
            <BrandLogo size={46} />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-fg">
                {me.name}
              </h1>
              <p className="text-xs text-muted">
                {institution.name} • {me.department || "Faculty"} • {userEmail}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon" />
            <button
              onClick={handleExportPDF}
              disabled={entries.length === 0}
              className="btn btn-soft"
            >
              <FileDown className="w-4 h-4" />{" "}
              <span className="hidden sm:inline">Download PDF</span>
            </button>
            <button
              onClick={handleLogout}
              className="btn btn-soft hover:!text-bad"
            >
              <LogOut className="w-4 h-4" />{" "}
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {/* Hero: next class */}
        <div
          className="relative overflow-hidden rounded-2xl p-6 text-white anim-fade-up"
          style={{ background: "var(--brand-grad)" }}
        >
          <div className="absolute -right-12 -top-16 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            {focus ? (
              <div>
                <div className="flex items-center gap-2 text-white/80 text-xs font-semibold uppercase tracking-wider">
                  {ongoing ? (
                    <>
                      <Radio className="w-3.5 h-3.5 animate-pulse" /> Happening
                      now
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5" /> Up next
                      {minsToStart > 0
                        ? ` · in ${minsToStart >= 60 ? `${Math.floor(minsToStart / 60)}h ${minsToStart % 60}m` : `${minsToStart} min`}`
                        : ""}
                    </>
                  )}
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold mt-1.5">
                  {subj.get(focus.e.subject_id)?.name}
                  {focus.proxy && (
                    <span className="ml-2 text-xs align-middle bg-white/25 px-2 py-0.5 rounded-full">
                      PROXY
                    </span>
                  )}
                </div>
                <div className="text-white/85 text-sm mt-1">
                  {grp.get(focus.e.group_id)?.name} •{" "}
                  {room.get(focus.e.room_id || "")?.name || "No room"} •{" "}
                  {focusTiming
                    ? `${focusTiming.start}–${focusTiming.end}`
                    : slotName(institution, focus.e.period_index)}
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 text-white/80 text-xs font-semibold uppercase tracking-wider">
                  <Coffee className="w-3.5 h-3.5" /> {todayName}
                </div>
                <div className="font-display text-2xl font-extrabold mt-1.5">
                  {myToday === 0
                    ? "No classes today 🎉"
                    : "All done for today ✅"}
                </div>
                <div className="text-white/80 text-sm mt-1">
                  Enjoy the free time.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 stagger">
          {[
            {
              icon: Clock,
              tone: "#6366f1",
              v: myToday,
              l: `Classes today (${todayName})`,
            },
            {
              icon: BookOpen,
              tone: "#0ea5e9",
              v: entries.length,
              l: `Weekly load (max ${me.max_daily_periods}/day)`,
            },
            {
              icon: BellRing,
              tone: "#f59e0b",
              v: proxies.length,
              l: "Upcoming proxy duties",
            },
          ].map((c) => (
            <div key={c.l} className="card p-4 flex items-center gap-3.5">
              <div
                className="w-11 h-11 rounded-xl grid place-items-center"
                style={{ background: `${c.tone}22`, color: c.tone }}
              >
                <c.icon className="w-5 h-5" />
              </div>
              <div>
                <div className="font-display text-2xl font-extrabold text-fg">
                  <AnimatedNumber value={c.v} />
                </div>
                <div className="text-xs text-muted">{c.l}</div>
              </div>
            </div>
          ))}
        </div>

        {proxies.length > 0 && (
          <div className="alert alert-warn !block space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <BellRing className="w-4 h-4" /> Substitution duties assigned to
              you
            </div>
            <div className="divide-y divide-warn/20">
              {proxies.map((p) => {
                const e = entryById.get(p.entry_id);
                if (!e) return null;
                return (
                  <div
                    key={p.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm text-fg"
                  >
                    <div>
                      <span className="chip !text-warn !border-warn/30 mr-2">
                        {p.date === todayStr ? "TODAY" : p.date} ·{" "}
                        {slotName(institution, e.period_index)}
                      </span>
                      <b>{grp.get(e.group_id)?.name}</b> —{" "}
                      {subj.get(e.subject_id)?.name}{" "}
                      <span className="text-muted text-xs">
                        ({room.get(e.room_id || "")?.name || "Room"})
                      </span>
                    </div>
                    <span className="text-xs text-muted">
                      Covering for {facName(p.original_faculty_id)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {covered.length > 0 && (
          <Alert kind="info">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 mt-0.5" />
              <span>
                {covered.length} of your upcoming class
                {covered.length > 1 ? "es are" : " is"} being covered:{" "}
                {covered
                  .slice(0, 3)
                  .map((c) => {
                    const e = entryById.get(c.entry_id);
                    return `${c.date === todayStr ? "today" : c.date}${e ? ` ${slotName(institution, e.period_index)}` : ""} by ${facName(c.substitute_faculty_id)}`;
                  })
                  .join("; ")}
                {covered.length > 3 ? "…" : ""}
              </span>
            </div>
          </Alert>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Today timeline */}
          <div className="card p-5 lg:col-span-1">
            <h3 className="font-semibold text-fg text-sm flex items-center gap-2 mb-4">
              <CalendarCheck className="w-4 h-4 text-brand" /> Today's schedule
            </h3>
            {todayItems.length === 0 ? (
              <EmptyState icon={Coffee} title="Nothing scheduled today" />
            ) : (
              <ol className="relative border-l border-line ml-2 space-y-4 stagger">
                {todayItems.map(({ e, proxy, away }) => {
                  const s = subj.get(e.subject_id);
                  const st = away ? "done" : status(e.period_index);
                  const t = timing(e.period_index);
                  return (
                    <li key={e.id + proxy} className="pl-5 relative">
                      <span
                        className={cx(
                          "absolute -left-[7px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-surface",
                          st === "ongoing" && "anim-glow",
                        )}
                        style={{
                          background:
                            st === "done"
                              ? "var(--faint)"
                              : s?.color_hex || "var(--brand)",
                        }}
                      />
                      <div
                        className={cx(
                          "text-xs tabular-nums",
                          st === "ongoing" ? "text-ok font-bold" : "text-faint",
                        )}
                      >
                        {t
                          ? `${t.start} – ${t.end}`
                          : slotName(institution, e.period_index)}
                        {st === "ongoing" && " · now"}
                      </div>
                      <div
                        className={cx(
                          "text-sm font-semibold",
                          st === "done" ? "text-muted" : "text-fg",
                          away && "line-through",
                        )}
                      >
                        {s?.name}
                        {proxy && (
                          <span className="chip ml-2 !text-warn">proxy</span>
                        )}
                        {away && <span className="chip ml-2">covered</span>}
                      </div>
                      <div className="text-xs text-muted">
                        {grp.get(e.group_id)?.name} •{" "}
                        {room.get(e.room_id || "")?.name || "No room"}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            <h4 className="text-xs font-bold text-faint uppercase tracking-wider mt-6 mb-2">
              Daily load
            </h4>
            <div className="space-y-1.5">
              {dayCounts.map(({ d, n }) => (
                <div key={d} className="flex items-center gap-2 text-xs">
                  <span
                    className={cx(
                      "w-8 font-semibold",
                      d === todayName ? "text-brand" : "text-muted",
                    )}
                  >
                    {d}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-surface-3 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${(n / maxBar) * 100}%`,
                        background:
                          n > me.max_daily_periods
                            ? "var(--bad)"
                            : "var(--brand-grad)",
                      }}
                    />
                  </div>
                  <span className="w-4 text-right text-muted tabular-nums">
                    {n}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Weekly grid */}
          <div className="card overflow-x-auto lg:col-span-2">
            <table className="w-full border-collapse text-left min-w-[640px]">
              <thead>
                <tr className="bg-surface-2 border-b border-line">
                  <th className="p-3 text-[10px] font-bold text-faint uppercase w-16 border-r border-line">
                    Day
                  </th>
                  {periods.map((p) => {
                    const t = timing(p);
                    return (
                      <th
                        key={p}
                        className="p-2.5 text-center border-r border-line last:border-r-0"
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
                          <div className="text-[10px] text-faint font-normal tabular-nums">
                            {t.start}–{t.end}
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
                      </span>
                    </td>
                    {periods.map((p) => {
                      if (timing(p)?.is_break)
                        return (
                          <td
                            key={p}
                            className="text-center border-r border-line last:border-r-0"
                            style={{
                              background:
                                "repeating-linear-gradient(135deg, color-mix(in srgb, var(--warn) 12%, transparent) 0 8px, transparent 8px 16px)",
                            }}
                          >
                            <Coffee className="w-3.5 h-3.5 mx-auto text-warn" />
                          </td>
                        );
                      const items = entries.filter(
                        (e) => e.day_of_week === day && e.period_index === p,
                      );
                      return (
                        <td
                          key={p}
                          className="p-1.5 align-top border-r border-line last:border-r-0 h-[4.75rem] min-w-[6.5rem]"
                        >
                          {items.length === 0 ? (
                            <div className="h-full min-h-[3.75rem] grid place-items-center text-[10px] text-faint">
                              Free
                            </div>
                          ) : (
                            items.map((e) => {
                              const s = subj.get(e.subject_id);
                              return (
                                <div
                                  key={e.id}
                                  style={
                                    {
                                      "--c": s?.color_hex || "#6366f1",
                                    } as React.CSSProperties
                                  }
                                  className={cx(
                                    "tt-card",
                                    day === todayName &&
                                      coveredToday.has(e.id) &&
                                      "dim",
                                  )}
                                >
                                  <div className="font-semibold text-fg truncate">
                                    {s?.name}
                                  </div>
                                  <div className="text-[11px] text-muted truncate">
                                    {grp.get(e.group_id)?.name} •{" "}
                                    {room.get(e.room_id || "")?.name || "—"}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <Toaster />
    </div>
  );
}
