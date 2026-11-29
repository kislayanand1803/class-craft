import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Users, Pencil, Ban, Save } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { downloadExcelTemplate, parseExcelFile } from "../../lib/excel";
import {
  errMsg,
  getUnavailable,
  shortSlot,
  teachingSlots,
  type UnavailableSlot,
} from "../../lib/utils";
import type { Faculty, Institution } from "../../types/database";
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

const autoCodeFrom = (name: string) =>
  name
    .replace(/^(dr|prof|mr|mrs|ms|miss)\.?\s+/i, "")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 4);

export default function FacultyManager({
  institution,
}: {
  institution: Institution;
}) {
  const isSchool = institution.mode === "school";
  const label = isSchool ? "Teacher" : "Faculty";
  const { confirm, confirmNode } = useConfirm();

  const [list, setList] = useState<Faculty[]>([]);
  const [fetching, setFetching] = useState(true);
  const [query, setQuery] = useState("");

  const [name, setName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [maxDaily, setMaxDaily] = useState(5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // edit modal
  const [editing, setEditing] = useState<Faculty | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    short_code: "",
    email: "",
    department: "",
    max_daily_periods: 5,
  });
  const [blocked, setBlocked] = useState<UnavailableSlot[]>([]);
  const [editSaving, setEditSaving] = useState(false);

  const days = institution.working_days;
  const periods = useMemo(() => teachingSlots(institution), [institution]);

  const fetchFaculty = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("faculty")
      .select("*")
      .eq("institution_id", institution.id)
      .order("name");
    if (e) setError(e.message);
    else setList((data as Faculty[]) || []);
    setFetching(false);
  }, [institution.id]);

  useEffect(() => {
    fetchFaculty();
  }, [fetchFaculty]);

  const emailTaken = (em: string, exceptId?: string) =>
    !!em &&
    list.some(
      (f) => f.id !== exceptId && f.email?.toLowerCase() === em.toLowerCase(),
    );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (emailTaken(cleanEmail))
      return setError("Another staff member already uses this email.");
    setSaving(true);
    const { error: insertErr } = await supabase.from("faculty").insert({
      institution_id: institution.id,
      name: name.trim(),
      short_code: shortCode.trim().toUpperCase() || autoCodeFrom(name),
      email: cleanEmail || null,
      department: department.trim() || null,
      max_daily_periods: maxDaily,
    });
    if (insertErr) setError(insertErr.message);
    else {
      toast(`${name.trim()} added`);
      setName("");
      setShortCode("");
      setEmail("");
      setDepartment("");
      fetchFaculty();
    }
    setSaving(false);
  };

  const handleDelete = async (f: Faculty) => {
    const ok = await confirm({
      title: `Delete ${f.name}?`,
      danger: true,
      confirmLabel: "Delete",
      message: (
        <>
          This also removes their course allocations, timetable slots and proxy
          records. This can't be undone.
        </>
      ),
    });
    if (!ok) return;
    const { error: e } = await supabase.from("faculty").delete().eq("id", f.id);
    if (e) return toast(e.message, "error");
    setList((p) => p.filter((x) => x.id !== f.id));
    toast(`${f.name} deleted`, "info");
  };

  const openEdit = (f: Faculty) => {
    setEditing(f);
    setDraft({
      name: f.name,
      short_code: f.short_code || "",
      email: f.email || "",
      department: f.department || "",
      max_daily_periods: f.max_daily_periods,
    });
    setBlocked(getUnavailable(f));
  };

  const isBlocked = (d: string, p: number) =>
    blocked.some((b) => b.day === d && Number(b.period) === p);
  const toggleCell = (d: string, p: number) =>
    setBlocked((prev) =>
      isBlocked(d, p)
        ? prev.filter((b) => !(b.day === d && Number(b.period) === p))
        : [...prev, { day: d, period: p }],
    );
  const toggleDay = (d: string) => {
    const all = periods.every((p) => isBlocked(d, p));
    setBlocked((prev) => [
      ...prev.filter((b) => b.day !== d),
      ...(all ? [] : periods.map((p) => ({ day: d, period: p }))),
    ]);
  };
  const togglePeriod = (p: number) => {
    const all = days.every((d) => isBlocked(d, p));
    setBlocked((prev) => [
      ...prev.filter((b) => Number(b.period) !== p),
      ...(all ? [] : days.map((d) => ({ day: d, period: p }))),
    ]);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const cleanEmail = draft.email.trim().toLowerCase();
    if (!draft.name.trim()) return toast("Name is required.", "error");
    if (emailTaken(cleanEmail, editing.id))
      return toast("Another staff member already uses this email.", "error");
    setEditSaving(true);
    const { error: e } = await supabase
      .from("faculty")
      .update({
        name: draft.name.trim(),
        short_code:
          draft.short_code.trim().toUpperCase() || autoCodeFrom(draft.name),
        email: cleanEmail || null,
        department: draft.department.trim() || null,
        max_daily_periods: draft.max_daily_periods,
        unavailable_slots: blocked,
      })
      .eq("id", editing.id);
    setEditSaving(false);
    if (e) return toast(e.message, "error");
    toast("Saved");
    setEditing(null);
    fetchFaculty();
  };

  const handleDownloadTemplate = () =>
    downloadExcelTemplate(`${label.toLowerCase()}_template.xlsx`, [
      {
        name: "Dr. Ananya Sharma",
        short_code: "AS",
        email: "ananya@institution.edu",
        department: isSchool ? "Science" : "CSE",
        max_daily_periods: 5,
      },
    ]);

  const handleBulkUpload = async (file: File) => {
    setError(null);
    try {
      const rows = await parseExcelFile<Record<string, unknown>>(file);
      const existing = new Set(
        list.map((f) => f.email?.toLowerCase()).filter(Boolean),
      );
      let skipped = 0;
      const payload = rows
        .filter((r) => r.name && String(r.name).trim() !== "")
        .map((r) => ({
          institution_id: institution.id,
          name: String(r.name).trim(),
          short_code:
            String(r.short_code || "")
              .trim()
              .toUpperCase() || autoCodeFrom(String(r.name)),
          email:
            String(r.email || "")
              .trim()
              .toLowerCase() || null,
          department: String(r.department || "").trim() || null,
          max_daily_periods: Number(r.max_daily_periods) || 5,
        }))
        .filter((r) => {
          if (r.email && existing.has(r.email)) {
            skipped++;
            return false;
          }
          if (r.email) existing.add(r.email);
          return true;
        });

      if (payload.length === 0)
        return setError(
          skipped
            ? "All rows were duplicates of existing emails."
            : 'No valid rows found. Make sure the file has a "name" column.',
        );
      const { error: bulkErr } = await supabase.from("faculty").insert(payload);
      if (bulkErr) throw bulkErr;
      toast(
        `Imported ${payload.length} ${label.toLowerCase()}${payload.length > 1 ? "s" : ""}${skipped ? ` (${skipped} duplicates skipped)` : ""}`,
      );
      fetchFaculty();
    } catch (err) {
      setError(errMsg(err, "Failed to import Excel file."));
    }
  };

  const filtered = list.filter((f) =>
    `${f.name} ${f.short_code} ${f.email} ${f.department}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );

  return (
    <div className="space-y-5">
      <Toolbar
        left={
          <>
            <CountPill label={`Total ${label}s`} value={list.length} />
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder={`Search ${label.toLowerCase()}s…`}
            />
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
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="label">Full Name *</label>
            <input
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isSchool ? "Mrs. Neha Verma" : "Prof. Rajesh Kumar"}
            />
          </div>
          <div>
            <label className="label">Short Code</label>
            <input
              className="input uppercase"
              maxLength={5}
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value)}
              placeholder={name ? autoCodeFrom(name) || "RK" : "Auto (RK)"}
            />
          </div>
          <div>
            <label className="label">Email (for login)</label>
            <input
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@edu.in"
            />
          </div>
          <div>
            <label className="label">
              {isSchool ? "Subject Area" : "Department"}
            </label>
            <input
              className="input"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={isSchool ? "Math" : "CSE"}
            />
          </div>
          <div className="flex gap-2">
            <div className="w-20 shrink-0">
              <label className="label">Max/Day</label>
              <input
                type="number"
                min={1}
                max={institution.periods_per_day}
                className="input !px-2"
                value={maxDaily}
                onChange={(e) =>
                  setMaxDaily(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary flex-1 self-end"
            >
              {saving ? <Spinner /> : <Plus className="w-4 h-4" />} Add
            </button>
          </div>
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
            icon={Users}
            title={
              list.length
                ? "No matches"
                : `No ${label.toLowerCase()}s added yet`
            }
            hint={
              list.length
                ? "Try a different search."
                : "Add one above or import an Excel sheet."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>{isSchool ? "Subject" : "Dept"}</th>
                  <th>Email</th>
                  <th>Max/Day</th>
                  <th>Availability</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((f) => {
                  const nb = getUnavailable(f).length;
                  return (
                    <tr key={f.id}>
                      <td>
                        <span className="chip !text-brand !border-brand/30 !bg-brand/10 font-mono">
                          {f.short_code || "—"}
                        </span>
                      </td>
                      <td className="font-semibold text-fg">{f.name}</td>
                      <td className="text-muted">{f.department || "—"}</td>
                      <td className="text-muted">
                        {f.email || (
                          <span className="text-faint">no login</span>
                        )}
                      </td>
                      <td className="text-muted tabular-nums">
                        {f.max_daily_periods}
                      </td>
                      <td>
                        {nb > 0 ? (
                          <span className="chip !text-warn !border-warn/30 !bg-warn/10">
                            <Ban className="w-3 h-3" />
                            {nb} blocked
                          </span>
                        ) : (
                          <span className="text-faint text-xs">
                            Always free
                          </span>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          className="icon-btn"
                          title="Edit & availability"
                          onClick={() => openEdit(f)}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          className="icon-btn danger"
                          title="Delete"
                          onClick={() => handleDelete(f)}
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

      {editing && (
        <Modal
          size="lg"
          title={`Edit ${editing.name}`}
          subtitle="Update details and mark slots when this person can't teach."
          onClose={() => setEditing(null)}
          footer={
            <>
              <button className="btn btn-soft" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={saveEdit}
                disabled={editSaving}
              >
                {editSaving ? <Spinner /> : <Save className="w-4 h-4" />} Save
                changes
              </button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Full name</label>
                <input
                  className="input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Short code</label>
                <input
                  className="input uppercase"
                  maxLength={5}
                  value={draft.short_code}
                  onChange={(e) =>
                    setDraft({ ...draft, short_code: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="label">Email</label>
                <input
                  type="email"
                  className="input"
                  value={draft.email}
                  onChange={(e) =>
                    setDraft({ ...draft, email: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="label">
                  {isSchool ? "Subject area" : "Department"}
                </label>
                <input
                  className="input"
                  value={draft.department}
                  onChange={(e) =>
                    setDraft({ ...draft, department: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="label">Max periods per day</label>
                <input
                  type="number"
                  min={1}
                  max={institution.periods_per_day}
                  className="input"
                  value={draft.max_daily_periods}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      max_daily_periods: Math.max(
                        1,
                        Number(e.target.value) || 1,
                      ),
                    })
                  }
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-sm font-semibold text-fg">
                    Unavailable slots
                  </div>
                  <div className="text-xs text-muted">
                    Click a cell to block it. Click a day or period header to
                    toggle the whole row/column.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setBlocked([])}
                  disabled={blocked.length === 0}
                >
                  Clear all
                </button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-center border-collapse">
                  <thead>
                    <tr className="bg-surface-2">
                      <th className="p-2 text-[10px] text-faint uppercase">
                        Day
                      </th>
                      {periods.map((p) => (
                        <th key={p} className="p-0">
                          <button
                            type="button"
                            onClick={() => togglePeriod(p)}
                            className="w-full p-2 text-[11px] font-bold text-muted hover:text-brand cursor-pointer"
                          >
                            {shortSlot(institution, p)}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((d) => (
                      <tr key={d} className="border-t border-line">
                        <td className="p-0">
                          <button
                            type="button"
                            onClick={() => toggleDay(d)}
                            className="w-full px-3 py-2 text-xs font-semibold text-muted hover:text-brand cursor-pointer text-left"
                          >
                            {d}
                          </button>
                        </td>
                        {periods.map((p) => {
                          const b = isBlocked(d, p);
                          return (
                            <td key={p} className="p-1">
                              <button
                                type="button"
                                onClick={() => toggleCell(d, p)}
                                className={`w-full h-8 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${b ? "bg-bad/15 border-bad/40 text-bad" : "bg-surface-2 border-line text-faint hover:border-line-strong"}`}
                              >
                                {b ? (
                                  <Ban className="w-3.5 h-3.5 mx-auto" />
                                ) : (
                                  ""
                                )}
                              </button>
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
        </Modal>
      )}
      {confirmNode}
    </div>
  );
}
