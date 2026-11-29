import type { Faculty, Institution } from "../types/database";

export const SOLVER_URL =
  import.meta.env.VITE_SOLVER_URL || "http://localhost:8000";

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface Substitution {
  id: string;
  institution_id?: string;
  entry_id: string;
  date: string;
  original_faculty_id: string;
  substitute_faculty_id: string;
}

export interface UnavailableSlot {
  day: string;
  period: number;
}

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date as YYYY-MM-DD (toISOString() is UTC and is wrong for IST mornings). */
export function localDateStr(d: Date = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftDate(dateStr: string, days: number) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

export function dayNameOf(dateStr: string) {
  return DAY_NAMES[new Date(`${dateStr}T00:00:00`).getDay()];
}

export function errMsg(e: unknown, fallback = "Something went wrong.") {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "object" && e && "message" in e) {
    return String((e as { message: unknown }).message) || fallback;
  }
  return typeof e === "string" ? e : fallback;
}

export function slugify(v: string, max = 24) {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, max);
}

/** Escape LIKE wildcards so e-mails such as john_doe@x.com match exactly under ilike. */
export function escapeLike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function getUnavailable(f: Faculty): UnavailableSlot[] {
  const raw = (f as unknown as { unavailable_slots?: unknown })
    .unavailable_slots;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is UnavailableSlot =>
      !!s && typeof s === "object" && "day" in s && "period" in s,
  );
}

export function isFacultyUnavailable(
  f: Faculty | undefined,
  day: string,
  period: number,
) {
  if (!f) return false;
  return getUnavailable(f).some(
    (s) => s.day === day && Number(s.period) === period,
  );
}

export function slotName(inst: Institution, p: number) {
  const t = inst.period_timings?.find((x) => x.slot === p);
  return t?.label || (inst.mode === "school" ? `P${p}` : `Slot ${p}`);
}

export function shortSlot(inst: Institution, p: number) {
  return inst.mode === "school" ? `P${p}` : `S${p}`;
}

export function teachingSlots(inst: Institution) {
  const breaks = new Set(
    (inst.period_timings || []).filter((t) => t.is_break).map((t) => t.slot),
  );
  return Array.from({ length: inst.periods_per_day }, (_, i) => i + 1).filter(
    (p) => !breaks.has(p),
  );
}

export function toMinutes(hhmm: string | undefined) {
  if (!hhmm) return NaN;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function addMinutes(timeStr: string, mins: number): string {
  const [h, m] = timeStr.split(":").map(Number);
  const total = (h || 9) * 60 + (m || 0) + mins;
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = (hex || "#6366f1").replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = parseInt(full.padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob(
    ["\ufeff" + rows.map((r) => r.map(esc).join(",")).join("\n")],
    {
      type: "text/csv;charset=utf-8",
    },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
