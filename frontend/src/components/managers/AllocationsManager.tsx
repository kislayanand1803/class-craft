import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Link2, Check } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { downloadExcelTemplate, parseExcelFile } from "../../lib/excel";
import { cx, errMsg, teachingSlots } from "../../lib/utils";
import type {
  CourseAllocation,
  Faculty,
  Institution,
  RoomType,
  StudentGroup,
  Subject,
} from "../../types/database";
import {
  Alert,
  CountPill,
  EmptyState,
  FormCard,
  ImportButtons,
  Spinner,
  Toolbar,
  toast,
  useConfirm,
} from "../ui";

const roomFor = (s?: Subject): RoomType =>
  s?.subject_type === "lab"
    ? "lab"
    : s?.subject_type === "activity"
      ? "ground"
      : "classroom";

export default function AllocationsManager({
  institution,
}: {
  institution: Institution;
}) {
  const { confirm, confirmNode } = useConfirm();
  const [allocations, setAllocations] = useState<CourseAllocation[]>([]);
  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [fetching, setFetching] = useState(true);

  const [selGroups, setSelGroups] = useState<string[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [roomType, setRoomType] = useState<RoomType>("classroom");
  const [filterGroup, setFilterGroup] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    const id = institution.id;
    const [a, g, s, f] = await Promise.all([
      supabase.from("course_allocations").select("*").eq("institution_id", id),
      supabase
        .from("student_groups")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase
        .from("subjects")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
      supabase
        .from("faculty")
        .select("*")
        .eq("institution_id", id)
        .order("name"),
    ]);
    if (a.error) setError(a.error.message);
    setAllocations((a.data as CourseAllocation[]) || []);
    setGroups((g.data as StudentGroup[]) || []);
    setSubjects((s.data as Subject[]) || []);
    setFaculty((f.data as Faculty[]) || []);
    setFetching(false);
  }, [institution.id]);
  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const subj = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );
  const grp = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);
  const fac = useMemo(() => new Map(faculty.map((f) => [f.id, f])), [faculty]);

  const slotsPerWeek =
    teachingSlots(institution).length * institution.working_days.length;
  const groupLoad = (gid: string) =>
    allocations
      .filter((a) => a.group_id === gid)
      .reduce((n, a) => n + (subj.get(a.subject_id)?.weekly_hours || 0), 0);
  const facultyLoad = (fid: string) =>
    allocations
      .filter((a) => a.faculty_id === fid)
      .reduce((n, a) => n + (subj.get(a.subject_id)?.weekly_hours || 0), 0);

  const handleSubjectChange = (id: string) => {
    setSubjectId(id);
    setRoomType(roomFor(subj.get(id)));
  };
  const toggleGroup = (id: string) =>
    setSelGroups((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    );
  const allSelected = groups.length > 0 && selGroups.length === groups.length;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (selGroups.length === 0 || !subjectId || !facultyId)
      return setError(
        "Pick at least one class/batch, a subject and a faculty member.",
      );

    const dup = new Set(
      allocations
        .filter((a) => a.subject_id === subjectId)
        .map((a) => a.group_id),
    );
    const fresh = selGroups.filter((g) => !dup.has(g));
    if (fresh.length === 0)
      return setError(
        "Every selected class already has this subject allocated.",
      );

    setSaving(true);
    const { error: err } = await supabase.from("course_allocations").insert(
      fresh.map((gid) => ({
        institution_id: institution.id,
        group_id: gid,
        subject_id: subjectId,
        faculty_id: facultyId,
        preferred_room_type: roomType,
      })),
    );
    setSaving(false);
    if (err) return setError(err.message);
    const skipped = selGroups.length - fresh.length;
    toast(
      `Assigned to ${fresh.length} class${fresh.length > 1 ? "es" : ""}${skipped ? ` (${skipped} already had it)` : ""}`,
    );
    setSubjectId("");
    fetchAll();
  };

  const handleDelete = async (a: CourseAllocation) => {
    const ok = await confirm({
      title: "Remove this allocation?",
      danger: true,
      confirmLabel: "Remove",
      message: `${subj.get(a.subject_id)?.name} for ${grp.get(a.group_id)?.name}. Scheduled slots for it stay until you regenerate.`,
    });
    if (!ok) return;
    const { error: e } = await supabase
      .from("course_allocations")
      .delete()
      .eq("id", a.id);
    if (e) return toast(e.message, "error");
    setAllocations((p) => p.filter((x) => x.id !== a.id));
  };

  const handleTemplate = () =>
    downloadExcelTemplate("allocations_template.xlsx", [
      {
        group: "CSE-5A",
        subject: "Data Structures",
        faculty: "AS",
        room_type: "classroom",
      },
      {
        group: "CSE-5A (B1)",
        subject: "DS Lab",
        faculty: "ananya@institution.edu",
        room_type: "lab",
      },
    ]);

  const handleImport = async (file: File) => {
    setError(null);
    try {
      const rows = await parseExcelFile<Record<string, unknown>>(file);
      const norm = (v: unknown) =>
        String(v ?? "")
          .trim()
          .toLowerCase();
      const have = new Set(
        allocations.map((a) => `${a.group_id}|${a.subject_id}`),
      );
      const payload: Omit<CourseAllocation, "id">[] = [];
      const problems: string[] = [];
      rows.forEach((r, i) => {
        if (!norm(r.group) && !norm(r.subject)) return;
        const g = groups.find(
          (x) => norm(x.name) === norm(r.group) || x.code === norm(r.group),
        );
        const s = subjects.find(
          (x) =>
            norm(x.name) === norm(r.subject) ||
            (x.code && norm(x.code) === norm(r.subject)),
        );
        const f = faculty.find(
          (x) =>
            norm(x.short_code) === norm(r.faculty) ||
            norm(x.email) === norm(r.faculty) ||
            norm(x.name) === norm(r.faculty),
        );
        if (!g || !s || !f) {
          problems.push(
            `Row ${i + 2}: ${!g ? `class "${r.group}"` : !s ? `subject "${r.subject}"` : `faculty "${r.faculty}"`} not found`,
          );
          return;
        }
        const key = `${g.id}|${s.id}`;
        if (have.has(key)) return;
        have.add(key);
        const rt = norm(r.room_type) as RoomType;
        payload.push({
          institution_id: institution.id,
          group_id: g.id,
          subject_id: s.id,
          faculty_id: f.id,
          preferred_room_type: ["classroom", "lab", "hall", "ground"].includes(
            rt,
          )
            ? rt
            : roomFor(s),
        } as Omit<CourseAllocation, "id">);
      });
      if (payload.length) {
        const { error: e } = await supabase
          .from("course_allocations")
          .insert(payload);
        if (e) throw e;
        toast(`Imported ${payload.length} allocations`);
        fetchAll();
      }
      if (problems.length)
        setError(
          `${problems.length} row(s) skipped — ${problems.slice(0, 3).join("; ")}${problems.length > 3 ? "…" : ""}`,
        );
      else if (!payload.length) setError("Nothing new to import.");
    } catch (err) {
      setError(errMsg(err, "Import failed."));
    }
  };

  const visible = allocations
    .filter((a) => filterGroup === "all" || a.group_id === filterGroup)
    .sort((a, b) =>
      (grp.get(a.group_id)?.name || "").localeCompare(
        grp.get(b.group_id)?.name || "",
      ),
    );

  const pickedFac = fac.get(facultyId);
  const pickedSub = subj.get(subjectId);

  return (
    <div className="space-y-5">
      <Toolbar
        left={
          <>
            <CountPill label="Total mappings" value={allocations.length} />
            <select
              className="input !w-auto !py-2"
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
            >
              <option value="all">All classes</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </>
        }
        right={
          <ImportButtons onTemplate={handleTemplate} onFile={handleImport} />
        }
      />
      {error && (
        <Alert kind="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <FormCard onSubmit={handleAdd} className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="label !mb-0">
              Classes / Batches *{" "}
              <span className="text-faint font-normal">
                (select one or many)
              </span>
            </label>
            <button
              type="button"
              className="text-xs text-brand font-semibold hover:underline cursor-pointer"
              onClick={() =>
                setSelGroups(allSelected ? [] : groups.map((g) => g.id))
              }
            >
              {allSelected ? "Clear" : "Select all"}
            </button>
          </div>
          {groups.length === 0 ? (
            <div className="text-xs text-muted">Add classes first.</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {groups.map((g) => {
                const on = selGroups.includes(g.id);
                const load = groupLoad(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleGroup(g.id)}
                    className={cx(
                      "px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5",
                      on
                        ? "bg-brand/15 border-brand text-brand"
                        : "bg-surface-2 border-line text-muted hover:text-fg",
                    )}
                  >
                    {on && <Check className="w-3 h-3" />}
                    {g.name}
                    <span
                      className={cx(
                        "text-[10px] font-normal tabular-nums",
                        load > slotsPerWeek ? "text-bad" : "text-faint",
                      )}
                    >
                      {load}/{slotsPerWeek}h
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="label">Subject / Course *</label>
            <select
              className="input"
              value={subjectId}
              onChange={(e) => handleSubjectChange(e.target.value)}
            >
              <option value="">Select subject</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.weekly_hours}h/wk)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Faculty / Teacher *</label>
            <select
              className="input"
              value={facultyId}
              onChange={(e) => setFacultyId(e.target.value)}
            >
              <option value="">Select faculty</option>
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.short_code || "—"})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Required room type</label>
            <select
              className="input"
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as RoomType)}
            >
              <option value="classroom">Classroom</option>
              <option value="lab">Lab</option>
              <option value="hall">Hall</option>
              <option value="ground">Ground</option>
            </select>
          </div>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Spinner /> : <Plus className="w-4 h-4" />} Assign
            {selGroups.length > 1 ? ` to ${selGroups.length}` : ""}
          </button>
        </div>

        {pickedFac && pickedSub && (
          <div className="text-xs text-muted anim-fade">
            {pickedFac.name} currently teaches{" "}
            <b className="text-fg">{facultyLoad(pickedFac.id)}</b> hrs/week
            {" → "}
            <b
              className={cx(
                facultyLoad(pickedFac.id) +
                  pickedSub.weekly_hours * Math.max(1, selGroups.length) >
                  pickedFac.max_daily_periods * institution.working_days.length
                  ? "text-bad"
                  : "text-ok",
              )}
            >
              {facultyLoad(pickedFac.id) +
                pickedSub.weekly_hours * Math.max(1, selGroups.length)}
            </b>{" "}
            after this (limit{" "}
            {pickedFac.max_daily_periods * institution.working_days.length}).
          </div>
        )}
      </FormCard>

      <div className="card overflow-hidden">
        {fetching ? (
          <div className="p-4 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-11" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Link2}
            title="No course allocations yet"
            hint="Link subjects, classes and faculty above — or import them from Excel."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Class / Batch</th>
                  <th>Subject</th>
                  <th>Faculty</th>
                  <th>Room type</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((a) => {
                  const s = subj.get(a.subject_id);
                  return (
                    <tr key={a.id}>
                      <td className="font-semibold text-fg">
                        {grp.get(a.group_id)?.name || "—"}
                      </td>
                      <td>
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full mr-2"
                          style={{ backgroundColor: s?.color_hex || "#4f46e5" }}
                        />
                        {s?.name || "—"}{" "}
                        <span className="text-xs text-faint">
                          ({s?.weekly_hours}h)
                        </span>
                      </td>
                      <td className="text-muted">
                        {fac.get(a.faculty_id)?.name || "—"}
                      </td>
                      <td>
                        <span className="chip capitalize">
                          {a.preferred_room_type}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          className="icon-btn danger"
                          onClick={() => handleDelete(a)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {confirmNode}
    </div>
  );
}
