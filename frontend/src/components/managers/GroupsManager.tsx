import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Layers,
  Pencil,
  Save,
  CornerDownRight,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import { downloadExcelTemplate, parseExcelFile } from "../../lib/excel";
import { errMsg, slugify } from "../../lib/utils";
import type { Institution, Room, StudentGroup } from "../../types/database";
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

const codeOf = (v: string) => slugify(v, 40);

export default function GroupsManager({
  institution,
}: {
  institution: Institution;
}) {
  const isSchool = institution.mode === "school";
  const { confirm, confirmNode } = useConfirm();

  const [groups, setGroups] = useState<StudentGroup[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [fetching, setFetching] = useState(true);
  const [query, setQuery] = useState("");

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [studentCount, setStudentCount] = useState(isSchool ? 40 : 60);
  const [homeroomId, setHomeroomId] = useState("");
  const [parentGroupId, setParentGroupId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<StudentGroup | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    code: "",
    student_count: 40,
    homeroom_id: "",
    parent_group_id: "",
  });

  const fetchData = useCallback(async () => {
    const [g, r] = await Promise.all([
      supabase
        .from("student_groups")
        .select("*")
        .eq("institution_id", institution.id)
        .order("name"),
      supabase
        .from("rooms")
        .select("*")
        .eq("institution_id", institution.id)
        .order("name"),
    ]);
    if (g.error) setError(g.error.message);
    setGroups((g.data as StudentGroup[]) || []);
    setRooms((r.data as Room[]) || []);
    setFetching(false);
  }, [institution.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const multi = name.includes(",");
  const names = name
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);

  const handleNameChange = (v: string) => {
    setName(v);
    if (!codeTouched && !v.includes(",")) setCode(codeOf(v));
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const existing = new Set(groups.map((g) => g.code));
    const rowsToAdd = (multi ? names : [name.trim()]).map((n) => ({
      name: n,
      code: multi ? codeOf(n) : code.trim().toLowerCase(),
    }));
    const dup = rowsToAdd.find((r) => !r.code || existing.has(r.code));
    if (dup)
      return setError(
        `A group with the code "${dup.code || "(empty)"}" already exists or is invalid.`,
      );

    setSaving(true);
    const { error: insertErr } = await supabase.from("student_groups").insert(
      rowsToAdd.map((r) => ({
        institution_id: institution.id,
        name: r.name,
        code: r.code,
        student_count: studentCount,
        homeroom_id: homeroomId || null,
        parent_group_id: parentGroupId || null,
      })),
    );
    setSaving(false);
    if (insertErr)
      return setError(
        insertErr.code === "23505"
          ? "A group with this code already exists."
          : insertErr.message,
      );
    toast(
      rowsToAdd.length > 1
        ? `${rowsToAdd.length} groups created`
        : `${rowsToAdd[0].name} added`,
    );
    setName("");
    setCode("");
    setCodeTouched(false);
    setHomeroomId("");
    setParentGroupId("");
    fetchData();
  };

  const handleDelete = async (g: StudentGroup) => {
    const kids = groups.filter((x) => x.parent_group_id === g.id).length;
    const ok = await confirm({
      title: `Delete ${g.name}?`,
      danger: true,
      confirmLabel: "Delete",
      message: (
        <>
          Its allocations and timetable are removed too
          {kids ? (
            <>
              , along with <b>{kids}</b> sub-batch{kids > 1 ? "es" : ""}
            </>
          ) : null}
          . Its public link will stop working.
        </>
      ),
    });
    if (!ok) return;
    const { error: e } = await supabase
      .from("student_groups")
      .delete()
      .eq("id", g.id);
    if (e) return toast(e.message, "error");
    toast("Group deleted", "info");
    fetchData();
  };

  const openEdit = (g: StudentGroup) => {
    setEditing(g);
    setDraft({
      name: g.name,
      code: g.code,
      student_count: g.student_count,
      homeroom_id: g.homeroom_id || "",
      parent_group_id: g.parent_group_id || "",
    });
  };
  const saveEdit = async () => {
    if (!editing) return;
    const c = draft.code.trim().toLowerCase();
    if (!draft.name.trim() || !c)
      return toast("Name and code are required.", "error");
    if (groups.some((g) => g.id !== editing.id && g.code === c))
      return toast("Another group uses this code.", "error");
    if (draft.parent_group_id === editing.id)
      return toast("A group can't be its own parent.", "error");
    const { error: e } = await supabase
      .from("student_groups")
      .update({
        name: draft.name.trim(),
        code: c,
        student_count: draft.student_count,
        homeroom_id: draft.homeroom_id || null,
        parent_group_id: draft.parent_group_id || null,
      })
      .eq("id", editing.id);
    if (e) return toast(e.message, "error");
    toast("Saved");
    setEditing(null);
    fetchData();
  };

  const handleDownloadTemplate = () =>
    downloadExcelTemplate("groups_template.xlsx", [
      {
        name: isSchool ? "10-A" : "CSE-5A",
        code: isSchool ? "10-a" : "cse-5a",
        student_count: isSchool ? 40 : 60,
      },
      {
        name: isSchool ? "10-B" : "CSE-5B",
        code: isSchool ? "10-b" : "cse-5b",
        student_count: isSchool ? 40 : 60,
      },
    ]);

  const handleBulkUpload = async (file: File) => {
    setError(null);
    try {
      const rows = await parseExcelFile<Record<string, unknown>>(file);
      const seen = new Set(groups.map((g) => g.code));
      const payload = rows
        .filter((r) => r.name && String(r.name).trim())
        .map((r) => ({
          institution_id: institution.id,
          name: String(r.name).trim(),
          code: codeOf(String(r.code || r.name)),
          student_count: Number(r.student_count) || (isSchool ? 40 : 60),
        }))
        .filter((r) => r.code && !seen.has(r.code) && (seen.add(r.code), true));
      if (!payload.length)
        return setError(
          'No new groups found. Needs a "name" column; codes must be unique.',
        );
      const { error: e } = await supabase
        .from("student_groups")
        .insert(payload);
      if (e) throw e;
      toast(`Imported ${payload.length} groups`);
      fetchData();
    } catch (err) {
      setError(errMsg(err, "Import failed."));
    }
  };

  const roomName = (id: string | null) =>
    rooms.find((r) => r.id === id)?.name || "—";
  const parentName = (id: string | null) =>
    groups.find((g) => g.id === id)?.name || "—";

  // Show sub-batches directly under their parent
  const ordered = [...groups].sort((a, b) => {
    const ka =
      (a.parent_group_id ? parentName(a.parent_group_id) + "~" : "") + a.name;
    const kb =
      (b.parent_group_id ? parentName(b.parent_group_id) + "~" : "") + b.name;
    const pa = a.parent_group_id ? parentName(a.parent_group_id) : a.name;
    const pb = b.parent_group_id ? parentName(b.parent_group_id) : b.name;
    return pa === pb ? ka.localeCompare(kb) : pa.localeCompare(pb);
  });
  const filtered = ordered.filter((g) =>
    `${g.name} ${g.code}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <Toolbar
        left={
          <>
            <CountPill
              label={`Total ${isSchool ? "Classes & Sections" : "Batches & Semesters"}`}
              value={groups.length}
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

      <FormCard onSubmit={handleAdd}>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="label">
              {isSchool ? "Class & Section *" : "Section / Batch Name *"}
            </label>
            <input
              required
              className="input"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={
                isSchool
                  ? "10-A   — or several: 10-A, 10-B, 10-C"
                  : "CSE-5A  — or CSE-5A (B1), CSE-5A (B2)"
              }
            />
            {multi && (
              <p className="text-[11px] text-brand mt-1">
                Creating {names.length} groups at once — codes are generated
                automatically.
              </p>
            )}
          </div>
          <div>
            <label className="label">Student URL Code *</label>
            <input
              required={!multi}
              disabled={multi}
              className="input font-mono disabled:opacity-50"
              value={multi ? "auto" : code}
              onChange={(e) => {
                setCodeTouched(true);
                setCode(
                  e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                );
              }}
              placeholder={isSchool ? "10-a" : "cse-5a"}
            />
          </div>
          <div>
            <label className="label">Strength</label>
            <input
              type="number"
              min={1}
              max={500}
              className="input"
              value={studentCount}
              onChange={(e) => setStudentCount(Number(e.target.value) || 1)}
            />
          </div>
          {isSchool ? (
            <div>
              <label className="label">Homeroom</label>
              <select
                className="input"
                value={homeroomId}
                onChange={(e) => setHomeroomId(e.target.value)}
                disabled={multi}
              >
                <option value="">Any classroom</option>
                {rooms
                  .filter((r) => r.room_type === "classroom")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="label">Parent Section (lab batch)</label>
              <select
                className="input"
                value={parentGroupId}
                onChange={(e) => setParentGroupId(e.target.value)}
              >
                <option value="">None (main section)</option>
                {groups
                  .filter((g) => !g.parent_group_id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>
        <div className="flex justify-end mt-3">
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Spinner /> : <Plus className="w-4 h-4" />} Add{" "}
            {multi ? `${names.length} groups` : isSchool ? "class" : "batch"}
          </button>
        </div>
      </FormCard>

      <div className="card overflow-hidden">
        {fetching ? (
          <div className="p-4 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-11" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={
              groups.length
                ? "No matches"
                : `No ${isSchool ? "classes" : "batches"} added yet`
            }
            hint="Tip: type several names separated by commas to create them all in one go."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Public link</th>
                  <th>Students</th>
                  <th>{isSchool ? "Homeroom" : "Parent section"}</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => (
                  <tr key={g.id}>
                    <td className="font-semibold text-fg">
                      {g.parent_group_id && (
                        <CornerDownRight className="w-3.5 h-3.5 inline mr-1.5 text-faint" />
                      )}
                      {g.name}
                    </td>
                    <td className="font-mono text-xs text-ok">
                      /t/{institution.code}/{g.code}
                    </td>
                    <td className="text-muted tabular-nums">
                      {g.student_count}
                    </td>
                    <td className="text-muted">
                      {isSchool
                        ? roomName(g.homeroom_id)
                        : parentName(g.parent_group_id)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button
                        className="icon-btn"
                        title="Edit"
                        onClick={() => openEdit(g)}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        className="icon-btn danger"
                        title="Delete"
                        onClick={() => handleDelete(g)}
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
                <label className="label">URL code</label>
                <input
                  className="input font-mono"
                  value={draft.code}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      code: e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, ""),
                    })
                  }
                />
              </div>
            </div>
            {draft.code !== editing.code && (
              <Alert kind="warn">
                Changing the code breaks links and QR codes already shared with
                students.
              </Alert>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Strength</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={draft.student_count}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      student_count: Number(e.target.value) || 1,
                    })
                  }
                />
              </div>
              {isSchool ? (
                <div>
                  <label className="label">Homeroom</label>
                  <select
                    className="input"
                    value={draft.homeroom_id}
                    onChange={(e) =>
                      setDraft({ ...draft, homeroom_id: e.target.value })
                    }
                  >
                    <option value="">Any classroom</option>
                    {rooms
                      .filter((r) => r.room_type === "classroom")
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="label">Parent section</label>
                  <select
                    className="input"
                    value={draft.parent_group_id}
                    onChange={(e) =>
                      setDraft({ ...draft, parent_group_id: e.target.value })
                    }
                  >
                    <option value="">None</option>
                    {groups
                      .filter((g) => !g.parent_group_id && g.id !== editing.id)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
      {confirmNode}
    </div>
  );
}
