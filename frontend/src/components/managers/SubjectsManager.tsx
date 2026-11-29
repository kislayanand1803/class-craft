import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, BookOpen, Pencil, Save } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { downloadExcelTemplate, parseExcelFile } from "../../lib/excel";
import { cx, errMsg } from "../../lib/utils";
import type { Institution, Subject, SubjectType } from "../../types/database";
import {
  Alert,
  CountPill,
  EmptyState,
  FormCard,
  ImportButtons,
  Modal,
  SearchInput,
  Spinner,
  Toolbar,
  toast,
  useConfirm,
} from "../ui";

const PRESET_COLORS = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
  "#f97316",
  "#84cc16",
];
const TYPES: { key: SubjectType; label: string }[] = [
  { key: "lecture", label: "Lecture / Theory" },
  { key: "lab", label: "Practical / Lab" },
  { key: "tutorial", label: "Tutorial" },
  { key: "activity", label: "Sports / Activity" },
];
const VALID_TYPES = TYPES.map((t) => t.key);

function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {PRESET_COLORS.map((hex) => (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          style={{ backgroundColor: hex }}
          aria-label={hex}
          className={cx(
            "w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110",
            value === hex &&
              "ring-2 ring-fg ring-offset-2 ring-offset-surface scale-110",
          )}
        />
      ))}
      <label
        className="w-6 h-6 rounded-full border border-dashed border-line-strong grid place-items-center cursor-pointer relative overflow-hidden"
        title="Custom colour"
      >
        <span className="text-[10px] text-muted">+</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
      </label>
    </div>
  );
}

export default function SubjectsManager({
  institution,
}: {
  institution: Institution;
}) {
  const isSchool = institution.mode === "school";
  const { confirm, confirmNode } = useConfirm();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [fetching, setFetching] = useState(true);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<SubjectType | "all">("all");

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [subjectType, setSubjectType] = useState<SubjectType>("lecture");
  const [weeklyHours, setWeeklyHours] = useState(4);
  const [consecutive, setConsecutive] = useState(1);
  const [colorHex, setColorHex] = useState(PRESET_COLORS[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Subject | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    code: "",
    subject_type: "lecture" as SubjectType,
    weekly_hours: 4,
    consecutive_slots: 1,
    color_hex: PRESET_COLORS[0],
  });

  const fetchSubjects = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("subjects")
      .select("*")
      .eq("institution_id", institution.id)
      .order("name");
    if (e) setError(e.message);
    else setSubjects((data as Subject[]) || []);
    setFetching(false);
  }, [institution.id]);
  useEffect(() => {
    fetchSubjects();
  }, [fetchSubjects]);

  const handleTypeChange = (t: SubjectType) => {
    setSubjectType(t);
    if (t === "lab") {
      setConsecutive(2);
      setWeeklyHours(2);
    } else setConsecutive(1);
  };

  const hoursProblem = (hours: number, block: number) =>
    block > 1 && hours % block !== 0
      ? `Weekly hours (${hours}) must be a multiple of the block size (${block}).`
      : null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = hoursProblem(weeklyHours, consecutive);
    if (problem) return setError(problem);
    if (
      code.trim() &&
      subjects.some((s) => s.code?.toUpperCase() === code.trim().toUpperCase())
    )
      return setError(`Code "${code.trim().toUpperCase()}" is already used.`);
    setSaving(true);
    const { error: err } = await supabase.from("subjects").insert({
      institution_id: institution.id,
      name: name.trim(),
      code: code.trim().toUpperCase() || null,
      subject_type: subjectType,
      weekly_hours: weeklyHours,
      consecutive_slots: consecutive,
      color_hex: colorHex,
    });
    setSaving(false);
    if (err) return setError(err.message);
    toast(`${name.trim()} added`);
    setName("");
    setCode("");
    setColorHex(
      PRESET_COLORS[
        (PRESET_COLORS.indexOf(colorHex) + 1) % PRESET_COLORS.length
      ],
    );
    fetchSubjects();
  };

  const handleDelete = async (s: Subject) => {
    const ok = await confirm({
      title: `Delete ${s.name}?`,
      danger: true,
      confirmLabel: "Delete",
      message:
        "Its allocations and any scheduled slots for this subject are removed too.",
    });
    if (!ok) return;
    const { error: e } = await supabase
      .from("subjects")
      .delete()
      .eq("id", s.id);
    if (e) return toast(e.message, "error");
    setSubjects((p) => p.filter((x) => x.id !== s.id));
    toast("Subject deleted", "info");
  };

  const openEdit = (s: Subject) => {
    setEditing(s);
    setDraft({
      name: s.name,
      code: s.code || "",
      subject_type: s.subject_type,
      weekly_hours: s.weekly_hours,
      consecutive_slots: s.consecutive_slots,
      color_hex: s.color_hex || PRESET_COLORS[0],
    });
  };
  const saveEdit = async () => {
    if (!editing) return;
    if (!draft.name.trim()) return toast("Name is required.", "error");
    const problem = hoursProblem(draft.weekly_hours, draft.consecutive_slots);
    if (problem) return toast(problem, "error");
    const { error: e } = await supabase
      .from("subjects")
      .update({
        name: draft.name.trim(),
        code: draft.code.trim().toUpperCase() || null,
        subject_type: draft.subject_type,
        weekly_hours: draft.weekly_hours,
        consecutive_slots: draft.consecutive_slots,
        color_hex: draft.color_hex,
      })
      .eq("id", editing.id);
    if (e) return toast(e.message, "error");
    toast("Subject updated");
    setEditing(null);
    fetchSubjects();
  };

  const handleDownloadTemplate = () =>
    downloadExcelTemplate("subjects_template.xlsx", [
      {
        name: isSchool ? "Mathematics" : "Data Structures",
        code: isSchool ? "MATH" : "BCS-301",
        subject_type: "lecture",
        weekly_hours: 5,
        consecutive_slots: 1,
      },
      {
        name: isSchool ? "Science Lab" : "DS Lab",
        code: isSchool ? "SCL" : "BCS-351",
        subject_type: "lab",
        weekly_hours: 2,
        consecutive_slots: 2,
      },
    ]);

  const handleBulkUpload = async (file: File) => {
    setError(null);
    try {
      const rows = await parseExcelFile<Record<string, unknown>>(file);
      const seen = new Set(subjects.map((s) => s.name.toLowerCase()));
      let i = subjects.length;
      const payload = rows
        .filter((r) => r.name && String(r.name).trim())
        .map((r) => {
          const t = String(r.subject_type || "lecture")
            .toLowerCase()
            .trim() as SubjectType;
          const type = VALID_TYPES.includes(t) ? t : "lecture";
          const block = Math.min(
            3,
            Math.max(
              1,
              Number(r.consecutive_slots) || (type === "lab" ? 2 : 1),
            ),
          );
          let hours = Number(r.weekly_hours) || 4;
          if (hours % block !== 0) hours = Math.ceil(hours / block) * block;
          return {
            institution_id: institution.id,
            name: String(r.name).trim(),
            code:
              String(r.code || "")
                .trim()
                .toUpperCase() || null,
            subject_type: type,
            weekly_hours: hours,
            consecutive_slots: block,
            color_hex: PRESET_COLORS[i++ % PRESET_COLORS.length],
          };
        })
        .filter((r) => {
          const k = r.name.toLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      if (!payload.length)
        return setError(
          'No new subjects found. The sheet needs a "name" column.',
        );
      const { error: e } = await supabase.from("subjects").insert(payload);
      if (e) throw e;
      toast(`Imported ${payload.length} subjects`);
      fetchSubjects();
    } catch (err) {
      setError(errMsg(err, "Import failed."));
    }
  };

  const filtered = subjects.filter(
    (s) =>
      (typeFilter === "all" || s.subject_type === typeFilter) &&
      `${s.name} ${s.code}`.toLowerCase().includes(query.toLowerCase()),
  );
  const formProblem = hoursProblem(weeklyHours, consecutive);

  return (
    <div className="space-y-5">
      <Toolbar
        left={
          <>
            <CountPill
              label={`Total ${isSchool ? "Subjects" : "Courses & Labs"}`}
              value={subjects.length}
            />
            <SearchInput value={query} onChange={setQuery} />
          </>
        }
        right={
          <ImportButtons
            onTemplate={handleDownloadTemplate}
            onFile={handleBulkUpload}
          />
        }
      />
      {error && (
        <Alert kind="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <FormCard onSubmit={handleAdd} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="label">
              {isSchool ? "Subject Name *" : "Course / Lab Name *"}
            </label>
            <input
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                isSchool ? "e.g., Mathematics" : "e.g., Data Structures Lab"
              }
            />
          </div>
          <div>
            <label className="label">Code</label>
            <input
              className="input uppercase"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={isSchool ? "MATH" : "BCS-301"}
            />
          </div>
          <div>
            <label className="label">Type</label>
            <select
              className="input"
              value={subjectType}
              onChange={(e) => handleTypeChange(e.target.value as SubjectType)}
            >
              {TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Hrs / Week</label>
            <input
              type="number"
              min={1}
              max={20}
              className="input"
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value) || 1)}
            />
          </div>
          <div>
            <label className="label">Block size</label>
            <select
              className="input"
              value={consecutive}
              onChange={(e) => setConsecutive(Number(e.target.value))}
            >
              <option value={1}>1 slot (normal)</option>
              <option value={2}>2 consecutive (lab)</option>
              <option value={3}>3 consecutive (lab)</option>
            </select>
          </div>
        </div>
        {formProblem && <Alert kind="warn">{formProblem}</Alert>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="label !mb-0">Grid colour</span>
            <ColorPicker value={colorHex} onChange={setColorHex} />
          </div>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Spinner /> : <Plus className="w-4 h-4" />} Add{" "}
            {isSchool ? "subject" : "course"}
          </button>
        </div>
      </FormCard>

      {subjects.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {[{ key: "all" as const, label: "All" }, ...TYPES].map((t) => (
            <button
              key={t.key}
              onClick={() => setTypeFilter(t.key)}
              className={cx(
                "btn btn-sm",
                typeFilter === t.key ? "btn-primary" : "btn-soft",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="card overflow-hidden">
        {fetching ? (
          <div className="p-4 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-11" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title={
              subjects.length
                ? "No matches"
                : `No ${isSchool ? "subjects" : "courses"} added yet`
            }
            hint="Labs default to a 2-slot continuous block."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Code</th>
                  <th>Type</th>
                  <th>Weekly load</th>
                  <th>Block</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td className="font-semibold text-fg">
                      <span
                        className="inline-block w-3 h-3 rounded-full mr-2.5 align-middle"
                        style={{
                          backgroundColor: s.color_hex || "#4f46e5",
                          boxShadow: `0 0 0 3px ${s.color_hex || "#4f46e5"}33`,
                        }}
                      />
                      {s.name}
                    </td>
                    <td className="font-mono text-xs text-muted">
                      {s.code || "—"}
                    </td>
                    <td>
                      <span className="chip capitalize">{s.subject_type}</span>
                    </td>
                    <td className="text-muted tabular-nums">
                      {s.weekly_hours} hrs/wk
                    </td>
                    <td className="text-muted">
                      {s.consecutive_slots > 1
                        ? `${s.consecutive_slots} continuous`
                        : "Single"}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button
                        className="icon-btn"
                        title="Edit"
                        onClick={() => openEdit(s)}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        className="icon-btn danger"
                        title="Delete"
                        onClick={() => handleDelete(s)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <Modal
          title={`Edit ${editing.name}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button className="btn btn-soft" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={saveEdit}>
                <Save className="w-4 h-4" /> Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Name</label>
                <input
                  className="input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Code</label>
                <input
                  className="input uppercase"
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Type</label>
                <select
                  className="input"
                  value={draft.subject_type}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      subject_type: e.target.value as SubjectType,
                    })
                  }
                >
                  {TYPES.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Hrs / week</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={draft.weekly_hours}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weekly_hours: Number(e.target.value) || 1,
                    })
                  }
                />
              </div>
              <div className="col-span-2">
                <label className="label">Block size</label>
                <select
                  className="input"
                  value={draft.consecutive_slots}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      consecutive_slots: Number(e.target.value),
                    })
                  }
                >
                  <option value={1}>1 slot</option>
                  <option value={2}>2 consecutive</option>
                  <option value={3}>3 consecutive</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label">Colour</label>
              <ColorPicker
                value={draft.color_hex}
                onChange={(c) => setDraft({ ...draft, color_hex: c })}
              />
            </div>
            <Alert kind="info">
              Changes apply to future generations. Existing timetable slots keep
              their position.
            </Alert>
          </div>
        </Modal>
      )}
      {confirmNode}
    </div>
  );
}
