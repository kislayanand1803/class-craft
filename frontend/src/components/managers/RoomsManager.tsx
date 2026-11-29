import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  DoorOpen,
  Pencil,
  Save,
  FlaskConical,
  Building,
  Presentation,
  Trophy,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import { downloadExcelTemplate, parseExcelFile } from "../../lib/excel";
import { cx, errMsg } from "../../lib/utils";
import type { Institution, Room, RoomType } from "../../types/database";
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

const TYPES: {
  key: RoomType;
  label: string;
  icon: typeof DoorOpen;
  tone: string;
}[] = [
  { key: "classroom", label: "Classroom", icon: Building, tone: "#6366f1" },
  { key: "lab", label: "Lab", icon: FlaskConical, tone: "#10b981" },
  { key: "hall", label: "Lecture Hall", icon: Presentation, tone: "#f59e0b" },
  { key: "ground", label: "Ground / Activity", icon: Trophy, tone: "#ec4899" },
];
const VALID: RoomType[] = ["classroom", "lab", "hall", "ground"];

export default function RoomsManager({
  institution,
}: {
  institution: Institution;
}) {
  const { confirm, confirmNode } = useConfirm();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [fetching, setFetching] = useState(true);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<RoomType | "all">("all");

  const [name, setName] = useState("");
  const [roomType, setRoomType] = useState<RoomType>("classroom");
  const [capacity, setCapacity] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<Room | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    room_type: "classroom" as RoomType,
    capacity: 60,
  });

  const fetchRooms = useCallback(async () => {
    const { data, error: e } = await supabase
      .from("rooms")
      .select("*")
      .eq("institution_id", institution.id)
      .order("name");
    if (e) setError(e.message);
    else setRooms((data as Room[]) || []);
    setFetching(false);
  }, [institution.id]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  const nameTaken = (n: string, except?: string) =>
    rooms.some(
      (r) => r.id !== except && r.name.toLowerCase() === n.trim().toLowerCase(),
    );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nameTaken(name))
      return setError(`A room named "${name.trim()}" already exists.`);
    setSaving(true);
    const { error: err } = await supabase.from("rooms").insert({
      institution_id: institution.id,
      name: name.trim(),
      room_type: roomType,
      capacity,
    });
    setSaving(false);
    if (err) return setError(err.message);
    toast(`${name.trim()} added`);
    setName("");
    fetchRooms();
  };

  const handleDelete = async (r: Room) => {
    const ok = await confirm({
      title: `Delete ${r.name}?`,
      danger: true,
      confirmLabel: "Delete",
      message:
        "Timetable slots using this room will lose their room assignment.",
    });
    if (!ok) return;
    const { error: e } = await supabase.from("rooms").delete().eq("id", r.id);
    if (e) return toast(e.message, "error");
    setRooms((p) => p.filter((x) => x.id !== r.id));
    toast("Room deleted", "info");
  };

  const openEdit = (r: Room) => {
    setEditing(r);
    setDraft({ name: r.name, room_type: r.room_type, capacity: r.capacity });
  };
  const saveEdit = async () => {
    if (!editing) return;
    if (!draft.name.trim()) return toast("Name is required.", "error");
    if (nameTaken(draft.name, editing.id))
      return toast("Another room has this name.", "error");
    const { error: e } = await supabase
      .from("rooms")
      .update({
        name: draft.name.trim(),
        room_type: draft.room_type,
        capacity: draft.capacity,
      })
      .eq("id", editing.id);
    if (e) return toast(e.message, "error");
    toast("Room updated");
    setEditing(null);
    fetchRooms();
  };

  const handleDownloadTemplate = () =>
    downloadExcelTemplate("rooms_template.xlsx", [
      { name: "Room 101", room_type: "classroom", capacity: 60 },
      { name: "CS Lab 1", room_type: "lab", capacity: 35 },
    ]);

  const handleBulkUpload = async (file: File) => {
    setError(null);
    try {
      const rows = await parseExcelFile<Record<string, unknown>>(file);
      const seen = new Set(rooms.map((r) => r.name.toLowerCase()));
      const payload = rows
        .filter((r) => r.name && String(r.name).trim() !== "")
        .map((r) => {
          const t = String(r.room_type || "classroom")
            .toLowerCase()
            .trim() as RoomType;
          return {
            institution_id: institution.id,
            name: String(r.name).trim(),
            room_type: VALID.includes(t) ? t : ("classroom" as RoomType),
            capacity: Number(r.capacity) || 60,
          };
        })
        .filter((r) => {
          const k = r.name.toLowerCase();
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      if (payload.length === 0)
        return setError(
          'No new rooms found. The sheet needs a "name" column and unique names.',
        );
      const { error: bulkErr } = await supabase.from("rooms").insert(payload);
      if (bulkErr) throw bulkErr;
      toast(`Imported ${payload.length} rooms`);
      fetchRooms();
    } catch (err) {
      setError(errMsg(err, "Failed to import rooms."));
    }
  };

  const filtered = rooms.filter(
    (r) =>
      (typeFilter === "all" || r.room_type === typeFilter) &&
      r.name.toLowerCase().includes(query.toLowerCase()),
  );
  const typeInfo = (t: RoomType) => TYPES.find((x) => x.key === t)!;

  return (
    <div className="space-y-5">
      <Toolbar
        left={
          <>
            <CountPill label="Total Rooms & Labs" value={rooms.length} />
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search rooms…"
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
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="label">Room / Lab Name *</label>
            <input
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Room 204 or AI Lab"
            />
          </div>
          <div>
            <label className="label">Type</label>
            <select
              className="input"
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as RoomType)}
            >
              {TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Seat Capacity</label>
            <input
              type="number"
              min={5}
              max={1000}
              className="input"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value) || 5)}
            />
          </div>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Spinner /> : <Plus className="w-4 h-4" />} Add Room
          </button>
        </div>
      </FormCard>

      {rooms.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {[
            {
              key: "all" as const,
              label: "All",
              icon: DoorOpen,
              tone: "#64748b",
            },
            ...TYPES,
          ].map((t) => {
            const Icon = t.icon;
            const n =
              t.key === "all"
                ? rooms.length
                : rooms.filter((r) => r.room_type === t.key).length;
            const on = typeFilter === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTypeFilter(t.key)}
                className={cx("btn btn-sm", on ? "btn-primary" : "btn-soft")}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}{" "}
                <span className="opacity-70">{n}</span>
              </button>
            );
          })}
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
            icon={DoorOpen}
            title={rooms.length ? "No matches" : "No rooms or labs added yet"}
            hint={
              rooms.length
                ? "Adjust the filters."
                : "Add classrooms and labs so the solver can place classes."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Capacity</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const ti = typeInfo(r.room_type);
                  const Icon = ti.icon;
                  return (
                    <tr key={r.id}>
                      <td className="font-semibold text-fg">{r.name}</td>
                      <td>
                        <span
                          className="chip"
                          style={{
                            color: ti.tone,
                            background: `${ti.tone}1a`,
                            borderColor: `${ti.tone}40`,
                          }}
                        >
                          <Icon className="w-3 h-3" />
                          {ti.label}
                        </span>
                      </td>
                      <td className="text-muted tabular-nums">
                        {r.capacity} seats
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          className="icon-btn"
                          title="Edit"
                          onClick={() => openEdit(r)}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          className="icon-btn danger"
                          title="Delete"
                          onClick={() => handleDelete(r)}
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
          title="Edit room"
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
            <div>
              <label className="label">Name</label>
              <input
                className="input"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Type</label>
                <select
                  className="input"
                  value={draft.room_type}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      room_type: e.target.value as RoomType,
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
                <label className="label">Capacity</label>
                <input
                  type="number"
                  min={5}
                  className="input"
                  value={draft.capacity}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      capacity: Number(e.target.value) || 5,
                    })
                  }
                />
              </div>
            </div>
          </div>
        </Modal>
      )}
      {confirmNode}
    </div>
  );
}
