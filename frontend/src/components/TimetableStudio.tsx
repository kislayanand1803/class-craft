import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  FileDown,
  CalendarClock,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Undo2,
  Lock,
  X,
  MoveRight,
  AlertTriangle,
  ArrowRight,
  DoorOpen,
  CheckCircle2,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { addTimetablePage, newPdf, type PdfItem } from "../lib/pdf";
import {
  DAY_NAMES,
  SOLVER_URL,
  cx,
  errMsg,
  isFacultyUnavailable,
  slotName,
} from "../lib/utils";
import { preflight, type Issue, type NavTab } from "../lib/validate";
import type {
  CourseAllocation,
  Faculty,
  Institution,
  Room,
  StudentGroup,
  Subject,
  TimetableEntry,
} from "../types/database";
import { Alert, Modal, Spinner, toast, useConfirm } from "./ui";

type ViewMode = "group" | "faculty" | "room";
type Undo = { label: string; run: () => Promise<void> };

export default function TimetableStudio({
  institution,
  onNavigate,
}: {
  institution: Institution;
  onNavigate?: (t: NavTab) => void;
}) {
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allocations, setAllocations] = useState<CourseAllocation[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>("group");
  const [selectedId, setSelectedId] = useState("");

  const [picked, setPicked] = useState<TimetableEntry | null>(null);
  const [dragEntry, setDragEntry] = useState<TimetableEntry | null>(null);
  const [overSlot, setOverSlot] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [keepLocked, setKeepLocked] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [issuesModal, setIssuesModal] = useState<Issue[] | null>(null);
  const { confirm, confirmNode } = useConfirm();

  // manual add
  const [addCell, setAddCell] = useState<{
    day: string;
    period: number;
  } | null>(null);
  const [addAllocId, setAddAllocId] = useState("");
  const [addRoomId, setAddRoomId] = useState("");
  const [adding, setAdding] = useState(false);

  const todayName = DAY_NAMES[new Date().getDay()];

  const fetchAll = useCallback(async () => {
    const id = institution.id;
    const [e, g, f, r, s, a] = await Promise.all([
      supabase.from("timetable_entries").select("*").eq("institution_id", id),
      supabase
        .from("student_groups")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase
        .from("faculty")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase.from("rooms").select("*").eq("institution_id", id).order("name"),
      supabase
        .from("subjects")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase.from("course_allocations").select("*").eq("institution_id", id),
    ]);
    setEntries((e.data as TimetableEntry[]) || []);
    setGroups((g.data as StudentGroup[]) || []);
    setFaculty((f.data as Faculty[]) || []);
    setRooms((r.data as Room[]) || []);
    setSubjects((s.data as Subject[]) || []);
    setAllocations((a.data as CourseAllocation[]) || []);
    setLoaded(true);
  }, [institution.id]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const listFor = useCallback(
    (m: ViewMode) =>
      m === "group" ? groups : m === "faculty" ? faculty : rooms,
    [groups, faculty, rooms],
  );
  useEffect(() => {
    const list = listFor(viewMode) as { id: string }[];
    if (!list.some((x) => x.id === selectedId))
      setSelectedId(list[0]?.id || "");
  }, [viewMode, listFor, selectedId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicked(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const periods = useMemo(
    () => Array.from({ length: institution.periods_per_day }, (_, i) => i + 1),
    [institution.periods_per_day],
  );
  const getTiming = (p: number) =>
    institution.period_timings?.find((t) => t.slot === p);
  const isBreak = (p: number) => Boolean(getTiming(p)?.is_break);

  const subj = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const fac = useMemo(() => new Map(faculty.map((f) => [f.id, f])), [faculty]);
  const grp = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const room = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  /* ───────── block + clash logic ───────── */
  const blockOf = useCallback(
    (entry: TimetableEntry): TimetableEntry[] => {
      const s = subj.get(entry.subject_id);
      if (!s || s.consecutive_slots <= 1) return [entry];
      const sibs = entries
        .filter(
          (e) =>
            e.group_id === entry.group_id &&
            e.subject_id === entry.subject_id &&
            e.faculty_id === entry.faculty_id &&
            e.day_of_week === entry.day_of_week,
        )
        .sort((a, b) => a.period_index - b.period_index);
      let run: TimetableEntry[] = [];
      for (const e of sibs) {
        if (
          run.length &&
          e.period_index !== run[run.length - 1].period_index + 1
        ) {
          if (run.some((r) => r.id === entry.id)) break;
          run = [];
        }
        run.push(e);
      }
      return run.some((r) => r.id === entry.id) ? run : [entry];
    },
    [entries, subj],
  );

  const clashFor = useCallback(
    (
      c: { group_id: string; faculty_id: string; room_id: string | null },
      day: string,
      period: number,
      ignore: Set<string>,
    ): string | null => {
      if (period < 1 || period > institution.periods_per_day)
        return "Outside the day";
      if (isBreak(period)) return getTiming(period)?.label || "Break";
      if (isFacultyUnavailable(fac.get(c.faculty_id), day, period))
        return `${fac.get(c.faculty_id)?.short_code || "Faculty"} unavailable`;
      const here = entries.filter(
        (e) =>
          !ignore.has(e.id) &&
          e.day_of_week === day &&
          e.period_index === period,
      );
      const f = here.find((e) => e.faculty_id === c.faculty_id);
      if (f)
        return `Faculty busy (${grp.get(f.group_id)?.name || "other class"})`;
      const g = here.find((e) => e.group_id === c.group_id);
      if (g) return `Class busy (${subj.get(g.subject_id)?.name || "other"})`;
      if (c.room_id) {
        const r = here.find((e) => e.room_id === c.room_id);
        if (r)
          return `Room in use (${grp.get(r.group_id)?.name || "other class"})`;
      }
      return null;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [entries, fac, grp, subj, institution],
  );

  const moveClash = useCallback(
    (entry: TimetableEntry, day: string, period: number): string | null => {
      const block = blockOf(entry);
      const ids = new Set(block.map((b) => b.id));
      const offset = period - entry.period_index;
      for (const m of block) {
        const r = clashFor(m, day, m.period_index + offset, ids);
        if (r) return r;
      }
      return null;
    },
    [blockOf, clashFor],
  );

  /* ───────── mutations ───────── */
  const handleMove = async (
    entry: TimetableEntry,
    day: string,
    period: number,
  ) => {
    if (entry.day_of_week === day && entry.period_index === period)
      return setPicked(null);
    const clash = moveClash(entry, day, period);
    if (clash) {
      setError(
        `Can't move to ${day} ${slotName(institution, period)}: ${clash}.`,
      );
      return setPicked(null);
    }
    setError(null);
    const block = blockOf(entry);
    const offset = period - entry.period_index;
    const before = block.map((b) => ({
      id: b.id,
      day: b.day_of_week,
      period: b.period_index,
    }));
    const after = new Map(block.map((b) => [b.id, b.period_index + offset]));
    setEntries((p) =>
      p.map((e) =>
        after.has(e.id)
          ? {
              ...e,
              day_of_week: day,
              period_index: after.get(e.id)!,
              is_locked: true,
            }
          : e,
      ),
    );
    setPicked(null);
    setDragEntry(null);

    const results = await Promise.all(
      block.map((b) =>
        supabase
          .from("timetable_entries")
          .update({
            day_of_week: day,
            period_index: after.get(b.id)!,
            is_locked: true,
          })
          .eq("id", b.id),
      ),
    );
    const bad = results.find((r) => r.error);
    if (bad?.error) {
      setError(bad.error.message);
      fetchAll();
      return;
    }
    toast(
      `Moved to ${day} · ${slotName(institution, period)}${block.length > 1 ? ` (${block.length}-slot block)` : ""}`,
    );
    setUndo({
      label: "Undo move",
      run: async () => {
        await Promise.all(
          before.map((b) =>
            supabase
              .from("timetable_entries")
              .update({ day_of_week: b.day, period_index: b.period })
              .eq("id", b.id),
          ),
        );
        await fetchAll();
      },
    });
  };

  const handleDeleteEntry = async (entry: TimetableEntry) => {
    const block = blockOf(entry);
    const ok = await confirm({
      title: "Remove from timetable?",
      danger: true,
      confirmLabel: "Remove",
      message: (
        <>
          {subj.get(entry.subject_id)?.name} for {grp.get(entry.group_id)?.name}
          {block.length > 1 ? ` (${block.length}-slot block)` : ""} on{" "}
          {entry.day_of_week}. Any proxies for it are removed too.
        </>
      ),
    });
    if (!ok) return;
    const ids = block.map((b) => b.id);
    const { error: e } = await supabase
      .from("timetable_entries")
      .delete()
      .in("id", ids);
    if (e) return setError(e.message);
    setEntries((p) => p.filter((x) => !ids.includes(x.id)));
    setPicked(null);
    setUndo({
      label: "Undo remove",
      run: async () => {
        const { error: ie } = await supabase
          .from("timetable_entries")
          .insert(block);
        if (ie) throw ie;
        await fetchAll();
      },
    });
    toast("Removed", "info");
  };

  const handleRoomChange = async (entry: TimetableEntry, roomId: string) => {
    const block = blockOf(entry);
    const ids = new Set(block.map((b) => b.id));
    if (roomId) {
      for (const m of block) {
        const r = clashFor(
          { ...m, room_id: roomId },
          m.day_of_week,
          m.period_index,
          ids,
        );
        if (r?.startsWith("Room"))
          return setError(`${room.get(roomId)?.name} is not free: ${r}.`);
      }
    }
    const { error: e } = await supabase
      .from("timetable_entries")
      .update({ room_id: roomId || null })
      .in("id", [...ids]);
    if (e) return setError(e.message);
    setEntries((p) =>
      p.map((x) => (ids.has(x.id) ? { ...x, room_id: roomId || null } : x)),
    );
    setPicked((p) => (p ? { ...p, room_id: roomId || null } : p));
    toast("Room updated");
  };

  /* ───────── manual add ───────── */
  const placed = (a: CourseAllocation) =>
    entries.filter(
      (e) =>
        e.group_id === a.group_id &&
        e.subject_id === a.subject_id &&
        e.faculty_id === a.faculty_id,
    ).length;
  const remaining = (a: CourseAllocation) =>
    (subj.get(a.subject_id)?.weekly_hours || 0) - placed(a);

  const addCandidates = useMemo(() => {
    const list = allocations.filter((a) =>
      viewMode === "group"
        ? a.group_id === selectedId
        : viewMode === "faculty"
          ? a.faculty_id === selectedId
          : true,
    );
    return list.sort((x, y) => remaining(y) - remaining(x));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allocations, entries, viewMode, selectedId]);

  const addAlloc = allocations.find((a) => a.id === addAllocId);
  const addSubject = addAlloc ? subj.get(addAlloc.subject_id) : undefined;
  const addSpan = addSubject?.consecutive_slots || 1;

  const openAdd = (day: string, period: number) => {
    setAddCell({ day, period });
    const first =
      addCandidates.find((a) => remaining(a) > 0) || addCandidates[0];
    setAddAllocId(first?.id || "");
    setAddRoomId(viewMode === "room" ? selectedId : "");
  };

  // pick a sensible room when the allocation changes
  useEffect(() => {
    if (!addCell || !addAlloc || viewMode === "room") return;
    const g = grp.get(addAlloc.group_id);
    const span = Array.from({ length: addSpan }, (_, i) => addCell.period + i);
    const free = (r: Room) =>
      span.every(
        (p) =>
          !entries.some(
            (e) =>
              e.room_id === r.id &&
              e.day_of_week === addCell.day &&
              e.period_index === p,
          ),
      );
    const typed = rooms.filter(
      (r) =>
        r.room_type === (addAlloc.preferred_room_type || "classroom") &&
        free(r),
    );
    const best =
      typed.find((r) => !g || r.capacity >= g.student_count) || typed[0];
    setAddRoomId(best?.id || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addAllocId, addCell?.day, addCell?.period]);

  const addProblems = useMemo(() => {
    if (!addCell || !addAlloc) return [] as string[];
    const out: string[] = [];
    for (let i = 0; i < addSpan; i++) {
      const r = clashFor(
        {
          group_id: addAlloc.group_id,
          faculty_id: addAlloc.faculty_id,
          room_id: addRoomId || null,
        },
        addCell.day,
        addCell.period + i,
        new Set(),
      );
      if (r)
        out.push(
          addSpan > 1
            ? `${slotName(institution, addCell.period + i)}: ${r}`
            : r,
        );
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addCell, addAlloc, addRoomId, addSpan, clashFor]);

  const confirmAdd = async () => {
    if (!addCell || !addAlloc || addProblems.length) return;
    setAdding(true);
    const rows = Array.from({ length: addSpan }, (_, i) => ({
      institution_id: institution.id,
      group_id: addAlloc.group_id,
      subject_id: addAlloc.subject_id,
      faculty_id: addAlloc.faculty_id,
      room_id: addRoomId || null,
      day_of_week: addCell.day,
      period_index: addCell.period + i,
      is_locked: true,
    }));
    const { data, error: e } = await supabase
      .from("timetable_entries")
      .insert(rows)
      .select();
    setAdding(false);
    if (e) return setError(e.message);
    const created = (data as TimetableEntry[]) || [];
    setEntries((p) => [...p, ...created]);
    setAddCell(null);
    toast(`Added ${subj.get(addAlloc.subject_id)?.name}`);
    setUndo({
      label: "Undo add",
      run: async () => {
        await supabase
          .from("timetable_entries")
          .delete()
          .in(
            "id",
            created.map((c) => c.id),
          );
        await fetchAll();
      },
    });
  };

  const runUndo = async () => {
    if (!undo) return;
    try {
      await undo.run();
      toast("Undone", "info");
    } catch (err) {
      setError(errMsg(err));
    }
    setUndo(null);
  };

  /* ───────── auto-generate ───────── */
  const handleGenerate = async (skipChecks = false) => {
    setError(null);
    const issues = preflight({
      institution,
      faculty,
      groups,
      rooms,
      subjects,
      allocations,
    });
    const errors = issues.filter((i) => i.level === "error");
    if (!skipChecks && errors.length) return setIssuesModal(issues);

    const fixed = keepLocked ? entries.filter((e) => e.is_locked) : [];
    const replaceable = entries.filter(
      (e) => !fixed.some((f) => f.id === e.id),
    );
    if (entries.length > 0) {
      const ok = await confirm({
        title: "Replace the current timetable?",
        confirmLabel: "Regenerate",
        message: (
          <>
            This replaces <b>{replaceable.length}</b> scheduled slot
            {replaceable.length === 1 ? "" : "s"}
            {fixed.length > 0 ? (
              <>
                , and keeps your <b>{fixed.length}</b> manually placed (locked)
                slot{fixed.length === 1 ? "" : "s"}
              </>
            ) : (
              <>, including manual edits</>
            )}
            . If generation fails, your current timetable is restored
            automatically.
          </>
        ),
      });
      if (!ok) return;
    }

    setGenerating(true);
    const backup = replaceable;
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 150000);
      let response: Response;
      try {
        response = await fetch(`${SOLVER_URL}/solve`, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            working_days: institution.working_days,
            periods_per_day: institution.periods_per_day,
            break_slots:
              institution.period_timings
                ?.filter((t) => t.is_break)
                .map((t) => t.slot) || [],
            rooms,
            faculty,
            groups,
            subjects,
            allocations,
            fixed_entries: fixed.map((f) => ({
              group_id: f.group_id,
              subject_id: f.subject_id,
              faculty_id: f.faculty_id,
              room_id: f.room_id,
              day_of_week: f.day_of_week,
              period_index: f.period_index,
            })),
          }),
        });
      } finally {
        window.clearTimeout(timer);
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : "The solver could not find a clash-free timetable. Check room counts and faculty limits.",
        );

      const payload = (data.entries as Record<string, unknown>[]).map((e) => ({
        ...e,
        institution_id: institution.id,
      }));
      let delQ = supabase
        .from("timetable_entries")
        .delete()
        .eq("institution_id", institution.id);
      if (fixed.length > 0) delQ = delQ.eq("is_locked", false);
      const { error: delErr } =
        replaceable.length || fixed.length === 0 ? await delQ : { error: null };
      if (delErr) throw delErr;
      const { error: insErr } = await supabase
        .from("timetable_entries")
        .insert(payload);
      if (insErr) {
        if (backup.length)
          await supabase.from("timetable_entries").insert(backup);
        throw insErr;
      }
      await fetchAll();
      setUndo(null);
      toast(
        `Generated ${data.total_entries ?? payload.length} new slots${fixed.length ? `, kept ${fixed.length} locked` : ""} (${data.status ?? "ok"})`,
      );
    } catch (err) {
      const m = errMsg(err, "Generation failed.");
      setError(
        /Failed to fetch|abort|NetworkError/i.test(m)
          ? `Cannot reach the solver at ${SOLVER_URL}. Start it with uvicorn — or build the timetable manually by clicking any empty cell.`
          : m,
      );
      await fetchAll();
    } finally {
      setGenerating(false);
    }
  };

  /* ───────── view helpers ───────── */
  const filteredEntries = entries.filter(
    (e) =>
      selectedId &&
      (viewMode === "group"
        ? e.group_id === selectedId
        : viewMode === "faculty"
          ? e.faculty_id === selectedId
          : e.room_id === selectedId),
  );
  const cellEntries = (day: string, p: number) =>
    filteredEntries.filter(
      (e) => e.day_of_week === day && e.period_index === p,
    );
  const targetName = (id: string) =>
    (viewMode === "group"
      ? grp.get(id)?.name
      : viewMode === "faculty"
        ? fac.get(id)?.name
        : room.get(id)?.name) || "";

  const line2 = (e: TimetableEntry) => {
    const f = fac.get(e.faculty_id),
      g = grp.get(e.group_id),
      r = room.get(e.room_id || "");
    return viewMode === "group"
      ? `${f?.short_code || f?.name || ""} • ${r?.name || "No room"}`
      : viewMode === "faculty"
        ? `${g?.name || ""} • ${r?.name || "No room"}`
        : `${g?.name || ""} • ${f?.short_code || ""}`;
  };

  const pdfItems = (targetId: string, day: string, p: number): PdfItem[] =>
    entries
      .filter(
        (e) =>
          e.day_of_week === day &&
          e.period_index === p &&
          (viewMode === "group"
            ? e.group_id === targetId
            : viewMode === "faculty"
              ? e.faculty_id === targetId
              : e.room_id === targetId),
      )
      .map((e) => ({
        line1:
          subj.get(e.subject_id)?.code || subj.get(e.subject_id)?.name || "",
        line2: line2(e).replace(" • ", " | "),
        color: subj.get(e.subject_id)?.color_hex || "#6366f1",
      }));

  const exportPdf = (all: boolean) => {
    const targets = all
      ? (listFor(viewMode) as { id: string }[]).map((x) => x.id)
      : [selectedId];
    const doc = newPdf();
    const label =
      viewMode === "group"
        ? "Class / Batch"
        : viewMode === "faculty"
          ? "Faculty"
          : "Room";
    targets.forEach((id, i) =>
      addTimetablePage(doc, {
        institution,
        title: "Weekly Timetable",
        subtitle: `${label}: ${targetName(id)}`,
        getCell: (d, p) => pdfItems(id, d, p),
        addPage: i > 0,
      }),
    );
    doc.save(
      `${institution.code}_${all ? `all_${viewMode}s` : targetName(selectedId) || "timetable"}.pdf`.replace(
        /\s+/g,
        "_",
      ),
    );
  };

  const totalRequired = allocations.reduce(
    (n, a) => n + (subj.get(a.subject_id)?.weekly_hours || 0),
    0,
  );
  const coveragePct = totalRequired
    ? Math.min(100, Math.round((entries.length / totalRequired) * 100))
    : 0;
  const groupCoverage =
    viewMode === "group"
      ? allocations.filter((a) => a.group_id === selectedId)
      : [];
  const active = picked || dragEntry;
  const legend = [...new Set(filteredEntries.map((e) => e.subject_id))]
    .map((id) => subj.get(id))
    .filter(Boolean) as Subject[];

  const idx = (listFor(viewMode) as { id: string }[]).findIndex(
    (x) => x.id === selectedId,
  );
  const step = (d: number) => {
    const l = listFor(viewMode) as { id: string }[];
    if (l.length) setSelectedId(l[(idx + d + l.length) % l.length].id);
  };

  if (!loaded)
    return (
      <div className="space-y-3">
        <div className="skeleton h-16" />
        <div className="skeleton h-96" />
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-surface-2 p-1 rounded-xl border border-line">
            {(["group", "faculty", "room"] as ViewMode[]).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setViewMode(m);
                  setPicked(null);
                }}
                className={cx(
                  "px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer",
                  viewMode === m
                    ? "text-white shadow"
                    : "text-muted hover:text-fg",
                )}
                style={
                  viewMode === m
                    ? { background: "var(--brand-grad)" }
                    : undefined
                }
              >
                {m === "group"
                  ? institution.mode === "school"
                    ? "Class"
                    : "Batch"
                  : m}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              className="icon-btn !bg-surface-2"
              onClick={() => step(-1)}
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setPicked(null);
              }}
              className="input !w-auto min-w-[190px] !py-2"
            >
              {(listFor(viewMode) as { id: string; name: string }[]).map(
                (x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ),
              )}
            </select>
            <button
              className="icon-btn !bg-surface-2"
              onClick={() => step(1)}
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {undo && (
            <button onClick={runUndo} className="btn btn-soft btn-sm anim-fade">
              <Undo2 className="w-3.5 h-3.5" />
              {undo.label}
            </button>
          )}
          <div className="relative group/exp">
            <button
              disabled={filteredEntries.length === 0}
              className="btn btn-soft"
            >
              <FileDown className="w-4 h-4" /> Export PDF
            </button>
            <div className="absolute right-0 top-full pt-1 z-20 hidden group-hover/exp:block group-focus-within/exp:block">
              <div className="card p-1.5 w-52 shadow-[var(--shadow-lg)]">
                <button
                  className="nav-link !py-2"
                  onClick={() => exportPdf(false)}
                >
                  This {viewMode === "group" ? "class" : viewMode}
                </button>
                <button
                  className="nav-link !py-2"
                  onClick={() => exportPdf(true)}
                >
                  All {viewMode === "group" ? "classes" : viewMode + "s"} (1
                  page each)
                </button>
              </div>
            </div>
          </div>
          {entries.some((e) => e.is_locked) && (
            <label
              className="flex items-center gap-2 text-xs text-muted cursor-pointer px-1"
              title="Locked = classes you placed or moved by hand"
            >
              <input
                type="checkbox"
                checked={keepLocked}
                onChange={(e) => setKeepLocked(e.target.checked)}
                className="accent-[var(--brand-strong)] w-4 h-4"
              />
              <Lock className="w-3 h-3" /> Keep manual edits
            </label>
          )}
          <button
            onClick={() => handleGenerate()}
            disabled={generating}
            className="btn btn-primary"
          >
            {generating ? <Spinner /> : <Sparkles className="w-4 h-4" />}{" "}
            {generating ? "Solving constraints…" : "Auto-Generate"}
          </button>
        </div>
      </div>

      {generating && (
        <div className="space-y-2 anim-fade">
          <div className="progress-indeterminate" />
          <div className="text-xs text-muted text-center">
            The solver is balancing faculty, rooms and classes — this can take
            up to a minute for large schedules.
          </div>
        </div>
      )}
      {error && (
        <Alert kind="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Stats strip */}
      {allocations.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="card p-3.5 flex items-center gap-3">
            <div className="flex-1">
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-muted font-medium">Overall coverage</span>
                <span className="text-fg font-bold tabular-nums">
                  {entries.length}/{totalRequired} slots
                </span>
              </div>
              <div className="h-2 rounded-full bg-surface-3 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${coveragePct}%`,
                    background:
                      coveragePct >= 100 ? "var(--ok)" : "var(--brand-grad)",
                  }}
                />
              </div>
            </div>
          </div>
          {viewMode === "group" && groupCoverage.length > 0 && (
            <div className="card p-3.5 sm:col-span-2">
              <div className="text-xs text-muted font-medium mb-2">
                {grp.get(selectedId)?.name} — hours placed
              </div>
              <div className="flex flex-wrap gap-1.5">
                {groupCoverage.map((a) => {
                  const s = subj.get(a.subject_id);
                  const rem = remaining(a);
                  return (
                    <span
                      key={a.id}
                      className="chip"
                      style={{
                        borderColor: `${s?.color_hex}55`,
                        color: rem > 0 ? "var(--warn)" : "var(--ok)",
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: s?.color_hex || "#6366f1" }}
                      />
                      {s?.code || s?.name} {placed(a)}/{s?.weekly_hours}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Action bar for picked entry */}
      {picked && (
        <div className="glass rounded-2xl p-3 flex flex-wrap items-center gap-3 anim-fade-up border-brand/40 shadow-[var(--glow)]">
          <MoveRight className="w-4 h-4 text-brand" />
          <div className="text-sm">
            <b className="text-fg">{subj.get(picked.subject_id)?.name}</b>{" "}
            <span className="text-muted">
              · {grp.get(picked.group_id)?.name} · {picked.day_of_week}{" "}
              {slotName(institution, picked.period_index)}
            </span>
          </div>
          <span className="text-xs text-muted hidden md:inline">
            Click a highlighted cell to move it
          </span>
          <div className="ml-auto flex items-center gap-2">
            <DoorOpen className="w-4 h-4 text-faint" />
            <select
              className="input !w-auto !py-1.5 !text-xs"
              value={picked.room_id || ""}
              onChange={(e) => handleRoomChange(picked, e.target.value)}
            >
              <option value="">No room</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.room_type})
                </option>
              ))}
            </select>
            <button
              className="btn btn-danger btn-sm"
              onClick={() => handleDeleteEntry(picked)}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
            <button
              className="icon-btn"
              onClick={() => setPicked(null)}
              aria-label="Cancel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {!picked && entries.length > 0 && (
        <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
          <GripVertical className="w-3.5 h-3.5 text-faint" /> Drag a card — or
          tap it, then tap a destination.{" "}
          <span className="text-ok font-medium">Green</span> = clash-free,{" "}
          <span className="text-bad font-medium">red</span> = conflict. Tap an
          empty cell to add a class.
        </div>
      )}

      {/* Grid */}
      <div className="card overflow-x-auto">
        <table className="w-full border-collapse text-left min-w-[820px]">
          <thead>
            <tr className="bg-surface-2 border-b border-line">
              <th className="p-3 text-[10px] font-bold text-faint uppercase tracking-wider w-20 border-r border-line">
                Day
              </th>
              {periods.map((p) => {
                const t = getTiming(p);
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
                  day === todayName && "bg-brand/[0.04]",
                )}
              >
                <td className="p-3 font-bold text-xs border-r border-line bg-surface-2/60">
                  <span
                    className={day === todayName ? "text-brand" : "text-muted"}
                  >
                    {day}
                    {day === todayName && " •"}
                  </span>
                </td>
                {periods.map((p) => {
                  if (isBreak(p)) {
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
                          {getTiming(p)?.label || "Break"}
                        </span>
                      </td>
                    );
                  }
                  const items = cellEntries(day, p);
                  const key = `${day}-${p}`;
                  const isOrigin =
                    !!active &&
                    active.day_of_week === day &&
                    active.period_index === p;
                  const clash =
                    active && !isOrigin ? moveClash(active, day, p) : null;
                  const over = overSlot === key;
                  let tone = "";
                  if (active && !isOrigin)
                    tone = clash
                      ? over
                        ? "bg-bad/25 ring-1 ring-inset ring-bad"
                        : "bg-bad/10"
                      : over
                        ? "bg-ok/25 ring-1 ring-inset ring-ok"
                        : "bg-ok/10";

                  return (
                    <td
                      key={p}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setOverSlot(key);
                      }}
                      onDragLeave={() =>
                        setOverSlot((c) => (c === key ? null : c))
                      }
                      onDrop={(e) => {
                        e.preventDefault();
                        setOverSlot(null);
                        if (dragEntry) handleMove(dragEntry, day, p);
                      }}
                      onClick={() => {
                        if (picked && !isOrigin) handleMove(picked, day, p);
                        else if (!active && items.length === 0) openAdd(day, p);
                      }}
                      title={clash || undefined}
                      className={cx(
                        "p-1.5 align-top border-r border-line last:border-r-0 h-[5.5rem] min-w-[7.5rem] transition-colors group/cell",
                        tone,
                        !active &&
                          items.length === 0 &&
                          "cursor-pointer hover:bg-brand/[0.06]",
                      )}
                    >
                      {items.length === 0 ? (
                        <div className="h-full min-h-[4.5rem] flex items-center justify-center text-[10px] text-center px-1">
                          {active && !isOrigin ? (
                            clash ? (
                              <span className="text-bad font-semibold">
                                {clash}
                              </span>
                            ) : (
                              <span className="text-ok font-semibold">
                                Drop here
                              </span>
                            )
                          ) : (
                            <Plus className="w-4 h-4 text-faint opacity-0 group-hover/cell:opacity-100 transition-opacity" />
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {items.map((e) => {
                            const s = subj.get(e.subject_id);
                            return (
                              <div
                                key={e.id}
                                draggable
                                onDragStart={() => {
                                  setDragEntry(e);
                                  setPicked(null);
                                }}
                                onDragEnd={() => {
                                  setDragEntry(null);
                                  setOverSlot(null);
                                }}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  if (picked && picked.id !== e.id)
                                    return handleMove(picked, day, p);
                                  setPicked(picked?.id === e.id ? null : e);
                                }}
                                style={
                                  {
                                    "--c": s?.color_hex || "#6366f1",
                                  } as React.CSSProperties
                                }
                                className={cx(
                                  "tt-card cursor-grab active:cursor-grabbing",
                                  picked?.id === e.id && "picked",
                                  active && active.id !== e.id && "dim",
                                )}
                              >
                                <div className="font-semibold text-fg truncate flex items-center justify-between gap-1">
                                  <span className="truncate">
                                    {s?.name || "Subject"}
                                  </span>
                                  {e.is_locked && (
                                    <Lock
                                      className="w-2.5 h-2.5 text-faint shrink-0"
                                      aria-label="Manually placed"
                                    />
                                  )}
                                </div>
                                <div className="text-[11px] text-muted mt-0.5 truncate">
                                  {line2(e)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {entries.length === 0 && (
          <div className="p-12 text-center border-t border-line anim-fade-up">
            <div
              className="mx-auto w-14 h-14 rounded-2xl grid place-items-center mb-4 anim-float"
              style={{ background: "var(--brand-grad-soft)" }}
            >
              <CalendarClock className="w-6 h-6 text-brand" />
            </div>
            <div className="text-sm font-semibold text-fg">
              No timetable yet
            </div>
            <p className="text-xs text-muted mt-1 max-w-md mx-auto">
              Press <b>Auto-Generate</b> to let the solver build a clash-free
              timetable, or click any empty cell above to place classes by hand.
            </p>
          </div>
        )}
      </div>

      {legend.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {legend.map((s) => (
            <span key={s.id} className="chip">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ background: s.color_hex || "#6366f1" }}
              />
              {s.name}
            </span>
          ))}
        </div>
      )}

      {/* Add modal */}
      {addCell && (
        <Modal
          title="Add a class"
          subtitle={`${addCell.day} · ${slotName(institution, addCell.period)}${getTiming(addCell.period) ? ` (${getTiming(addCell.period)!.start}–${getTiming(addCell.period)!.end})` : ""}`}
          onClose={() => setAddCell(null)}
          footer={
            <>
              <button className="btn btn-soft" onClick={() => setAddCell(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={!addAlloc || addProblems.length > 0 || adding}
                onClick={confirmAdd}
              >
                {adding ? <Spinner /> : <Plus className="w-4 h-4" />} Place
                class
              </button>
            </>
          }
        >
          {addCandidates.length === 0 ? (
            <Alert kind="info">
              No course allocations for this{" "}
              {viewMode === "group" ? "class" : viewMode}. Add some in{" "}
              <button
                className="underline font-semibold cursor-pointer"
                onClick={() => onNavigate?.("allocations")}
              >
                Course Allocations
              </button>
              .
            </Alert>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="label">Subject</label>
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {addCandidates.map((a) => {
                    const s = subj.get(a.subject_id);
                    const rem = remaining(a);
                    const on = a.id === addAllocId;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setAddAllocId(a.id)}
                        className={cx(
                          "w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all cursor-pointer",
                          on
                            ? "border-brand bg-brand/10"
                            : "border-line bg-surface-2 hover:border-line-strong",
                        )}
                      >
                        <span
                          className="w-1.5 self-stretch rounded-full"
                          style={{ background: s?.color_hex || "#6366f1" }}
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold text-fg truncate">
                            {s?.name}
                            {(s?.consecutive_slots || 1) > 1 && (
                              <span className="chip ml-2">
                                {s?.consecutive_slots}-slot block
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-muted truncate">
                            {viewMode !== "group" &&
                              `${grp.get(a.group_id)?.name} · `}
                            {viewMode !== "faculty" &&
                              `${fac.get(a.faculty_id)?.name}`}
                          </span>
                        </span>
                        <span
                          className={cx(
                            "chip",
                            rem > 0 ? "!text-warn" : "!text-ok",
                          )}
                        >
                          {rem > 0 ? `${rem} left` : "done"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              {viewMode !== "room" && (
                <div>
                  <label className="label">Room</label>
                  <select
                    className="input"
                    value={addRoomId}
                    onChange={(e) => setAddRoomId(e.target.value)}
                  >
                    <option value="">No room</option>
                    {rooms.map((r) => {
                      const busy = Array.from(
                        { length: addSpan },
                        (_, i) => addCell.period + i,
                      ).some((p) =>
                        entries.some(
                          (e) =>
                            e.room_id === r.id &&
                            e.day_of_week === addCell.day &&
                            e.period_index === p,
                        ),
                      );
                      return (
                        <option key={r.id} value={r.id} disabled={busy}>
                          {r.name} · {r.room_type} · {r.capacity} seats
                          {busy ? " — busy" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
              {addProblems.length > 0 ? (
                <Alert kind="error">
                  <div className="space-y-0.5">
                    {addProblems.map((p, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {p}
                      </div>
                    ))}
                  </div>
                </Alert>
              ) : (
                addAlloc && (
                  <Alert kind="ok">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      No clashes — safe to place.
                    </span>
                  </Alert>
                )
              )}
            </div>
          )}
        </Modal>
      )}

      {/* Pre-flight modal */}
      {issuesModal && (
        <Modal
          title="Fix these before generating"
          subtitle="The solver would fail with the current data."
          size="lg"
          onClose={() => setIssuesModal(null)}
          footer={
            <button
              className="btn btn-soft"
              onClick={() => {
                setIssuesModal(null);
                handleGenerate(true);
              }}
            >
              Try anyway
            </button>
          }
        >
          <div className="space-y-2 max-h-[55vh] overflow-y-auto">
            {issuesModal.map((i, k) => (
              <button
                key={k}
                onClick={() => {
                  if (i.tab) {
                    setIssuesModal(null);
                    onNavigate?.(i.tab);
                  }
                }}
                className={cx(
                  "w-full text-left alert !text-xs cursor-pointer hover:brightness-110",
                  i.level === "error"
                    ? "alert-error"
                    : i.level === "warn"
                      ? "alert-warn"
                      : "alert-info",
                )}
              >
                <span className="flex-1 text-fg/90 leading-relaxed">
                  {i.message}
                </span>
                {i.tab && (
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                )}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {confirmNode}
    </div>
  );
}
