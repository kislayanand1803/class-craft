import { useCallback, useEffect, useMemo, useState } from "react";
import {
  UserCheck,
  Copy,
  Check,
  Trash2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Wand2,
  UserX,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import {
  dayNameOf,
  isFacultyUnavailable,
  localDateStr,
  shiftDate,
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
import { Alert, EmptyState, Spinner, toast } from "./ui";

export default function ProxyManager({
  institution,
}: {
  institution: Institution;
}) {
  const [selectedDate, setSelectedDate] = useState(localDateStr());
  const [absentFacultyId, setAbsentFacultyId] = useState("");

  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [substitutions, setSubstitutions] = useState<Substitution[]>([]);

  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dayOfWeek = dayNameOf(selectedDate);
  const isWorkingDay = institution.working_days.includes(dayOfWeek);

  const fetchAll = useCallback(async () => {
    const id = institution.id;
    const [e, f, g, s, r, sub] = await Promise.all([
      supabase.from("timetable_entries").select("*").eq("institution_id", id),
      supabase
        .from("faculty")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase.from("student_groups").select("*").eq("institution_id", id),
      supabase.from("subjects").select("*").eq("institution_id", id),
      supabase.from("rooms").select("*").eq("institution_id", id),
      supabase
        .from("substitutions")
        .select("*")
        .eq("institution_id", id)
        .eq("date", selectedDate),
    ]);
    setEntries((e.data as TimetableEntry[]) || []);
    setFaculty((f.data as Faculty[]) || []);
    setGroups((g.data as StudentGroup[]) || []);
    setSubjects((s.data as Subject[]) || []);
    setRooms((r.data as Room[]) || []);
    setSubstitutions((sub.data as Substitution[]) || []);
  }, [institution.id, selectedDate]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const entryById = useMemo(
    () => new Map(entries.map((e) => [e.id, e])),
    [entries],
  );
  const absentIds = useMemo(
    () =>
      new Set(
        [
          absentFacultyId,
          ...substitutions.map((s) => s.original_faculty_id),
        ].filter(Boolean),
      ),
    [absentFacultyId, substitutions],
  );

  const absentClasses = entries
    .filter(
      (e) => e.faculty_id === absentFacultyId && e.day_of_week === dayOfWeek,
    )
    .sort((a, b) => a.period_index - b.period_index);

  const dayLoad = (fid: string) =>
    entries.filter((e) => e.faculty_id === fid && e.day_of_week === dayOfWeek)
      .length +
    substitutions.filter((s) => s.substitute_faculty_id === fid).length;

  /** Staff who are free in this period, not absent, not already covering, and not blocked. Best candidates first. */
  const getFreeFaculty = (
    periodIndex: number,
    extraBusy: Set<string> = new Set(),
  ) => {
    const busy = new Set(
      entries
        .filter(
          (e) => e.day_of_week === dayOfWeek && e.period_index === periodIndex,
        )
        .map((e) => e.faculty_id),
    );
    substitutions.forEach((s) => {
      if (entryById.get(s.entry_id)?.period_index === periodIndex)
        busy.add(s.substitute_faculty_id);
    });
    const absentDept = faculty.find(
      (f) => f.id === absentFacultyId,
    )?.department;
    return faculty
      .filter(
        (f) =>
          !absentIds.has(f.id) &&
          !busy.has(f.id) &&
          !extraBusy.has(f.id) &&
          !isFacultyUnavailable(f, dayOfWeek, periodIndex),
      )
      .filter((f) => dayLoad(f.id) < f.max_daily_periods + 1)
      .sort((a, b) => {
        const da = a.department && a.department === absentDept ? 0 : 1;
        const db = b.department && b.department === absentDept ? 0 : 1;
        return (
          da - db ||
          dayLoad(a.id) - dayLoad(b.id) ||
          a.name.localeCompare(b.name)
        );
      });
  };

  const handleAssignProxy = async (
    entry: TimetableEntry,
    substituteId: string,
  ) => {
    if (!substituteId) return;
    setError(null);
    const { error: e } = await supabase.from("substitutions").insert({
      institution_id: institution.id,
      entry_id: entry.id,
      date: selectedDate,
      original_faculty_id: entry.faculty_id,
      substitute_faculty_id: substituteId,
    });
    if (e) setError(e.message);
    else {
      toast("Proxy assigned");
      fetchAll();
    }
  };

  const handleAutoAssign = async () => {
    const todo = absentClasses.filter(
      (c) => !substitutions.some((s) => s.entry_id === c.id),
    );
    if (todo.length === 0) return;
    setBusy(true);
    setError(null);
    const usedByPeriod = new Map<number, Set<string>>();
    const rows: Omit<Substitution, "id">[] = [];
    let unfilled = 0;
    for (const entry of todo) {
      const used = usedByPeriod.get(entry.period_index) || new Set<string>();
      const pick = getFreeFaculty(entry.period_index, used)[0];
      if (!pick) {
        unfilled++;
        continue;
      }
      used.add(pick.id);
      usedByPeriod.set(entry.period_index, used);
      rows.push({
        institution_id: institution.id,
        entry_id: entry.id,
        date: selectedDate,
        original_faculty_id: entry.faculty_id,
        substitute_faculty_id: pick.id,
      });
    }
    if (rows.length) {
      const { error: e } = await supabase.from("substitutions").insert(rows);
      if (e) setError(e.message);
      else
        toast(
          `Auto-assigned ${rows.length} proxy${rows.length > 1 ? "ies" : ""}${unfilled ? `, ${unfilled} still need manual cover` : ""}`,
          unfilled ? "info" : "ok",
        );
    } else setError("No free staff available for these periods.");
    setBusy(false);
    fetchAll();
  };

  const handleRemoveProxy = async (subId: string) => {
    const { error: e } = await supabase
      .from("substitutions")
      .delete()
      .eq("id", subId);
    if (e) return toast(e.message, "error");
    setSubstitutions((p) => p.filter((s) => s.id !== subId));
  };

  const fName = (id: string) => faculty.find((f) => f.id === id)?.name || "—";
  const gName = (id: string) => groups.find((g) => g.id === id)?.name || "—";
  const sName = (id: string) => subjects.find((s) => s.id === id)?.name || "—";
  const rName = (id: string | null) =>
    rooms.find((r) => r.id === id)?.name || "—";

  const handleCopyWhatsApp = async () => {
    if (substitutions.length === 0) return;
    const sorted = [...substitutions].sort(
      (a, b) =>
        (entryById.get(a.entry_id)?.period_index || 0) -
        (entryById.get(b.entry_id)?.period_index || 0),
    );
    const lines = [
      `*${institution.name} — Daily Proxy List*`,
      `Date: ${selectedDate} (${dayOfWeek})`,
      "",
      ...sorted.map((s, idx) => {
        const entry = entryById.get(s.entry_id);
        if (!entry) return "";
        return `${idx + 1}. *P${entry.period_index}* | ${gName(entry.group_id)} (${rName(entry.room_id)}) — *${fName(s.substitute_faculty_id)}* (in place of ${fName(s.original_faculty_id)})`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join("\n"));
      setCopied(true);
      toast("Proxy list copied — paste it in your staff group");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't access clipboard.", "error");
    }
  };

  const pending = absentClasses.filter(
    (c) => !substitutions.some((s) => s.entry_id === c.id),
  ).length;

  return (
    <div className="space-y-5">
      <div className="card p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="label flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" /> Date ({dayOfWeek})
          </label>
          <div className="flex items-center gap-1.5">
            <button
              className="icon-btn !bg-surface-2"
              onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              className="input"
              value={selectedDate}
              onChange={(e) =>
                e.target.value && setSelectedDate(e.target.value)
              }
            />
            <button
              className="icon-btn !bg-surface-2"
              onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="label">
            Absent {institution.mode === "school" ? "teacher" : "faculty"}
          </label>
          <select
            className="input"
            value={absentFacultyId}
            onChange={(e) => setAbsentFacultyId(e.target.value)}
          >
            <option value="">— Choose absent staff member —</option>
            {faculty.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.department || f.short_code || "Staff"})
              </option>
            ))}
          </select>
        </div>
      </div>

      {!isWorkingDay && (
        <Alert kind="warn">
          {dayOfWeek} isn't a working day for {institution.name}, so there are
          no classes to cover.
        </Alert>
      )}
      {error && (
        <Alert kind="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {absentFacultyId && (
        <div className="card overflow-hidden anim-fade-up">
          <div className="px-4 py-3 bg-surface-2 border-b border-line flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted uppercase tracking-wider flex items-center gap-2">
              <UserX className="w-3.5 h-3.5 text-bad" />
              Classes for {fName(absentFacultyId)} on {dayOfWeek}
            </span>
            {pending > 0 && (
              <button
                className="btn btn-primary btn-sm"
                onClick={handleAutoAssign}
                disabled={busy}
              >
                {busy ? <Spinner /> : <Wand2 className="w-3.5 h-3.5" />}{" "}
                Auto-assign {pending} period{pending > 1 ? "s" : ""}
              </button>
            )}
          </div>

          {absentClasses.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title={`No scheduled classes on ${dayOfWeek}`}
              hint="Nothing to cover for this person on this day."
            />
          ) : (
            <div className="divide-y divide-line">
              {absentClasses.map((entry) => {
                const existing = substitutions.find(
                  (s) => s.entry_id === entry.id,
                );
                const free = getFreeFaculty(entry.period_index);
                const subj = subjects.find((s) => s.id === entry.subject_id);
                return (
                  <div
                    key={entry.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-1 self-stretch rounded-full"
                        style={{ background: subj?.color_hex || "#6366f1" }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="chip !text-brand !bg-brand/10 !border-brand/30">
                            P{entry.period_index}
                          </span>
                          <span className="font-semibold text-fg text-sm">
                            {gName(entry.group_id)} — {sName(entry.subject_id)}
                          </span>
                        </div>
                        <div className="text-xs text-muted mt-1">
                          Room: {rName(entry.room_id)}
                        </div>
                      </div>
                    </div>

                    {existing ? (
                      <div className="flex items-center gap-2">
                        <span className="chip !text-ok !bg-ok/10 !border-ok/30 !px-3 !py-1.5">
                          <Check className="w-3 h-3" />{" "}
                          {fName(existing.substitute_faculty_id)}
                        </span>
                        <button
                          onClick={() => handleRemoveProxy(existing.id)}
                          className="icon-btn danger"
                          title="Remove proxy"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <select
                        defaultValue=""
                        key={`${entry.id}-${substitutions.length}`}
                        onChange={(e) =>
                          handleAssignProxy(entry, e.target.value)
                        }
                        className="input !w-auto min-w-[240px] !text-xs"
                      >
                        <option value="">
                          {free.length
                            ? `Assign substitute (${free.length} free)`
                            : "No free staff in this period"}
                        </option>
                        {free.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({f.department || f.short_code || "Free"})
                            · {dayLoad(f.id)} today
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="px-4 py-3 bg-surface-2 border-b border-line flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-muted uppercase tracking-wider">
            Confirmed proxies · {selectedDate} ({substitutions.length})
          </span>
          <button
            onClick={handleCopyWhatsApp}
            disabled={substitutions.length === 0}
            className="btn btn-success btn-sm"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}{" "}
            {copied ? "Copied!" : "Copy for WhatsApp"}
          </button>
        </div>

        {substitutions.length === 0 ? (
          <EmptyState
            icon={UserCheck}
            title={`No proxies assigned for ${selectedDate}`}
            hint="Pick an absent staff member above to begin."
          />
        ) : (
          <div className="divide-y divide-line">
            {[...substitutions]
              .sort(
                (a, b) =>
                  (entryById.get(a.entry_id)?.period_index || 0) -
                  (entryById.get(b.entry_id)?.period_index || 0),
              )
              .map((s) => {
                const entry = entryById.get(s.entry_id);
                if (!entry) return null;
                return (
                  <div
                    key={s.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="chip !text-brand !bg-brand/10 !border-brand/30 mr-2">
                        P{entry.period_index}
                      </span>
                      <span className="text-fg font-semibold">
                        {fName(s.substitute_faculty_id)}
                      </span>
                      <span className="text-muted">
                        {" "}
                        → {gName(entry.group_id)} ({rName(entry.room_id)})
                      </span>
                      <span className="text-xs text-faint ml-2">
                        for {fName(s.original_faculty_id)}
                      </span>
                    </div>
                    <button
                      onClick={() => handleRemoveProxy(s.id)}
                      className="icon-btn danger shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
}
