import React, { useMemo, useState } from "react";
import {
  Save,
  Clock,
  Coffee,
  Plus,
  Trash2,
  Wand2,
  Link as ChainIcon,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { ALL_DAYS, addMinutes, errMsg, toMinutes } from "../lib/utils";
import type { Institution, PeriodTiming } from "../types/database";
import { Alert, Spinner, toast, useConfirm } from "./ui";

interface SettingsManagerProps {
  institution: Institution;
  onUpdate: (updated: Institution) => void;
}

const labelFor = (inst: Institution, n: number) =>
  inst.mode === "school" ? `Period ${n}` : `Slot ${n}`;

export default function SettingsManager({
  institution,
  onUpdate,
}: SettingsManagerProps) {
  const { confirm, confirmNode } = useConfirm();
  const [name, setName] = useState(institution.name);
  const [workingDays, setWorkingDays] = useState<string[]>(
    institution.working_days,
  );
  const [timings, setTimings] = useState<PeriodTiming[]>(() =>
    institution.period_timings?.length > 0
      ? institution.period_timings
      : Array.from({ length: institution.periods_per_day }, (_, i) => ({
          slot: i + 1,
          label: labelFor(institution, i + 1),
          start: `${String(9 + i).padStart(2, "0")}:00`,
          end: `${String(10 + i).padStart(2, "0")}:00`,
          is_break: false,
        })),
  );
  // Slot numbers (in the numbering at that moment) the admin deleted — replayed against saved entries on save.
  const [removedOps, setRemovedOps] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = useMemo(
    () =>
      name !== institution.name ||
      JSON.stringify(workingDays) !==
        JSON.stringify(institution.working_days) ||
      JSON.stringify(timings) !== JSON.stringify(institution.period_timings),
    [name, workingDays, timings, institution],
  );

  const problems = useMemo(() => {
    const out: Record<number, string> = {};
    timings.forEach((t, i) => {
      const s = toMinutes(t.start),
        e = toMinutes(t.end);
      if (!(e > s)) out[t.slot] = "End time must be after start time.";
      else if (i > 0 && s < toMinutes(timings[i - 1].end))
        out[t.slot] = "Starts before the previous slot ends.";
    });
    return out;
  }, [timings]);

  const toggleDay = (d: string) =>
    setWorkingDays((p) =>
      p.includes(d) ? p.filter((x) => x !== d) : [...p, d],
    );
  const updateTiming = (
    slot: number,
    field: keyof PeriodTiming,
    value: string | boolean,
  ) =>
    setTimings((p) =>
      p.map((t) => (t.slot === slot ? { ...t, [field]: value } : t)),
    );

  const handleAddSlot = () => {
    const dur = institution.mode === "school" ? 45 : 60;
    const last = timings[timings.length - 1];
    const next = timings.length + 1;
    const start = last ? last.end : "09:00";
    setTimings((p) => [
      ...p,
      {
        slot: next,
        label: labelFor(institution, next),
        start,
        end: addMinutes(start, dur),
        is_break: false,
      },
    ]);
  };

  const handleRemoveSlot = async (slot: number) => {
    if (timings.length <= 1) return;
    const ok = await confirm({
      title: `Remove slot #${slot}?`,
      danger: true,
      confirmLabel: "Remove slot",
      message:
        "Classes scheduled in this slot are deleted when you save, and all later slots move up by one.",
    });
    if (!ok) return;
    setRemovedOps((p) => [...p, slot]);
    setTimings((p) =>
      p
        .filter((t) => t.slot !== slot)
        .map((t, i) => ({
          ...t,
          slot: i + 1,
          label: /^(Period|Slot) \d+$/.test(t.label)
            ? labelFor(institution, i + 1)
            : t.label,
        })),
    );
  };

  const chainTimes = () =>
    setTimings((prev) => {
      const out: PeriodTiming[] = [];
      prev.forEach((t, i) => {
        const len = Math.max(5, toMinutes(t.end) - toMinutes(t.start) || 45);
        const start = i === 0 ? t.start : out[i - 1].end;
        out.push({ ...t, start, end: addMinutes(start, len) });
      });
      return out;
    });

  const applyPreset = (kind: "school" | "college") => {
    const cfg =
      kind === "school"
        ? { start: "08:00", dur: 45, n: 8, brk: 4, bl: 30 }
        : { start: "09:00", dur: 60, n: 8, brk: 5, bl: 45 };
    let cur = cfg.start;
    const next: PeriodTiming[] = Array.from({ length: cfg.n }, (_, i) => {
      const isBreak = i + 1 === cfg.brk;
      const end = addMinutes(cur, isBreak ? cfg.bl : cfg.dur);
      const t: PeriodTiming = {
        slot: i + 1,
        label: isBreak
          ? "Lunch"
          : kind === "school"
            ? `Period ${i + 1}`
            : `Slot ${i + 1}`,
        start: cur,
        end,
        is_break: isBreak,
      };
      cur = end;
      return t;
    });
    if (timings.length !== next.length) setRemovedOps([]);
    setTimings(next);
    toast(
      `Applied ${kind === "school" ? "school" : "college"} preset — review and save`,
      "info",
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (workingDays.length === 0)
      return setError("Select at least one working day.");
    if (Object.keys(problems).length)
      return setError("Fix the highlighted timing problems first.");
    if (timings.every((t) => t.is_break))
      return setError(
        "At least one slot must be a teaching slot (not a break).",
      );

    const days = ALL_DAYS.filter((d) => workingDays.includes(d));
    const dropped = institution.working_days.filter((d) => !days.includes(d));
    if (removedOps.length > 0 || dropped.length > 0) {
      const ok = await confirm({
        title: "Apply structural changes?",
        danger: true,
        confirmLabel: "Save & update timetable",
        message: (
          <>
            {removedOps.length > 0 && (
              <>
                Removed slots will delete their scheduled classes and shift
                later ones up.{" "}
              </>
            )}
            {dropped.length > 0 && (
              <>
                Classes on <b>{dropped.join(", ")}</b> will be deleted.{" "}
              </>
            )}
            Proxies tied to deleted classes are removed too.
          </>
        ),
      });
      if (!ok) return;
    }

    setSaving(true);
    try {
      const { data, error: updErr } = await supabase
        .from("institutions")
        .update({
          name: name.trim(),
          working_days: days,
          periods_per_day: timings.length,
          period_timings: timings,
        })
        .eq("id", institution.id)
        .select()
        .single();
      if (updErr) throw updErr;

      // Keep saved timetable entries consistent with the new grid.
      for (const k of removedOps) {
        const del = await supabase
          .from("timetable_entries")
          .delete()
          .eq("institution_id", institution.id)
          .eq("period_index", k);
        if (del.error) throw del.error;
        const { data: later, error: lErr } = await supabase
          .from("timetable_entries")
          .select("id, period_index")
          .eq("institution_id", institution.id)
          .gt("period_index", k);
        if (lErr) throw lErr;
        const byPeriod = new Map<number, string[]>();
        (later || []).forEach((r) =>
          byPeriod.set(r.period_index, [
            ...(byPeriod.get(r.period_index) || []),
            r.id,
          ]),
        );
        for (const [p, ids] of byPeriod) {
          const up = await supabase
            .from("timetable_entries")
            .update({ period_index: p - 1 })
            .in("id", ids);
          if (up.error) throw up.error;
        }
      }
      if (dropped.length > 0) {
        const del = await supabase
          .from("timetable_entries")
          .delete()
          .eq("institution_id", institution.id)
          .in("day_of_week", dropped);
        if (del.error) throw del.error;
      }

      setRemovedOps([]);
      onUpdate(data as Institution);
      toast("Settings saved");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {error && (
        <Alert kind="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <div className="card p-5 space-y-4">
        <h3 className="font-semibold text-fg text-sm">General</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="label">Institution name</label>
            <input
              required
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <p className="text-[11px] text-faint mt-1.5">
              Public code: <span className="font-mono">{institution.code}</span>{" "}
              (fixed so student links keep working)
            </p>
          </div>
          <div>
            <label className="label">Working days</label>
            <div className="flex flex-wrap gap-2">
              {ALL_DAYS.map((d) => {
                const on = workingDays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${on ? "text-white border-transparent shadow-[var(--glow)]" : "bg-surface-2 border-line text-muted hover:text-fg"}`}
                    style={on ? { background: "var(--brand-grad)" } : undefined}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-fg text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand" />
              Period timings & breaks ({timings.length} slots)
            </h3>
            <p className="text-xs text-muted mt-0.5">
              Customise bell timings and mark Recess / Lunch. Breaks are skipped
              by the solver.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => applyPreset("school")}
            >
              <Wand2 className="w-3.5 h-3.5" />
              School preset
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => applyPreset("college")}
            >
              <Wand2 className="w-3.5 h-3.5" />
              College preset
            </button>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={chainTimes}
              title="Make each slot start when the previous one ends"
            >
              <ChainIcon className="w-3.5 h-3.5" />
              Chain times
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleAddSlot}
            >
              <Plus className="w-3.5 h-3.5" />
              Add slot
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {timings.map((t) => (
            <div key={t.slot}>
              <div
                className={`p-3 rounded-xl border grid grid-cols-2 md:grid-cols-6 gap-3 items-center transition-colors ${t.is_break ? "bg-warn/10 border-warn/30" : problems[t.slot] ? "bg-bad/5 border-bad/40" : "bg-surface-2 border-line"}`}
              >
                <div className="text-xs font-mono text-muted font-bold">
                  #{t.slot}
                </div>
                <input
                  className="input !py-1.5 !text-xs"
                  value={t.label}
                  onChange={(e) =>
                    updateTiming(t.slot, "label", e.target.value)
                  }
                  placeholder="Label (e.g., Lunch)"
                />
                <input
                  type="time"
                  className="input !py-1.5 !text-xs"
                  value={t.start}
                  onChange={(e) =>
                    updateTiming(t.slot, "start", e.target.value)
                  }
                />
                <input
                  type="time"
                  className="input !py-1.5 !text-xs"
                  value={t.end}
                  onChange={(e) => updateTiming(t.slot, "end", e.target.value)}
                />
                <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={t.is_break}
                    onChange={(e) =>
                      updateTiming(t.slot, "is_break", e.target.checked)
                    }
                    className="accent-amber-500 w-4 h-4"
                  />
                  <Coffee className="w-3.5 h-3.5 text-warn" /> Break
                </label>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(t.slot)}
                    disabled={timings.length <= 1}
                    className="icon-btn danger disabled:opacity-30"
                    title="Remove slot"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {problems[t.slot] && (
                <div className="text-[11px] text-bad mt-1 ml-2">
                  {problems[t.slot]}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 glass rounded-2xl px-4 py-3 shadow-[var(--shadow-md)]">
        <span className="text-xs text-muted">
          {dirty ? "You have unsaved changes." : "All changes saved."}
        </span>
        <button
          type="submit"
          disabled={saving || !dirty}
          className="btn btn-primary"
        >
          {saving ? <Spinner /> : <Save className="w-4 h-4" />}{" "}
          {saving ? "Saving…" : "Save settings"}
        </button>
      </div>
      {confirmNode}
    </form>
  );
}
