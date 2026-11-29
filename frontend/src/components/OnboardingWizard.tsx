import { useMemo, useState } from "react";
import {
  School,
  GraduationCap,
  Calendar,
  ArrowRight,
  ArrowLeft,
  Check,
  Coffee,
  Clock,
  Rocket,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { ALL_DAYS, addMinutes, errMsg, slugify } from "../lib/utils";
import type {
  Institution,
  InstitutionMode,
  PeriodTiming,
} from "../types/database";
import { Alert, BrandLogo, BrandName, Spinner } from "./ui";
import ThemeToggle from "./ThemeToggle";

interface OnboardingWizardProps {
  userId: string;
  userEmail: string;
  onComplete: (institution: Institution) => void;
}

function generateTimings(opts: {
  count: number;
  mode: InstitutionMode;
  start: string;
  duration: number;
  breakSlot: number | null;
  breakMins: number;
}): PeriodTiming[] {
  const out: PeriodTiming[] = [];
  let cursor = opts.start;
  for (let i = 1; i <= opts.count; i++) {
    const isBreak = opts.breakSlot === i;
    const len = isBreak ? opts.breakMins : opts.duration;
    const end = addMinutes(cursor, len);
    out.push({
      slot: i,
      label: isBreak
        ? "Lunch"
        : opts.mode === "school"
          ? `Period ${i}`
          : `Slot ${i}`,
      start: cursor,
      end,
      is_break: isBreak,
    });
    cursor = end;
  }
  return out;
}

const STEPS = ["Type", "Details", "Schedule"];

export default function OnboardingWizard({
  userId,
  userEmail,
  onComplete,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<InstitutionMode>("college");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [workingDays, setWorkingDays] = useState<string[]>([
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
  ]);

  const [count, setCount] = useState(8);
  const [startTime, setStartTime] = useState("09:00");
  const [duration, setDuration] = useState(60);
  const [hasBreak, setHasBreak] = useState(true);
  const [breakSlot, setBreakSlot] = useState(5);
  const [breakMins, setBreakMins] = useState(45);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickMode = (m: InstitutionMode) => {
    setMode(m);
    setStartTime(m === "school" ? "08:00" : "09:00");
    setDuration(m === "school" ? 45 : 60);
    setBreakMins(m === "school" ? 30 : 45);
    setBreakSlot(m === "school" ? 4 : 5);
    setCount(8);
  };

  const effectiveBreak = hasBreak && breakSlot <= count ? breakSlot : null;
  const timings = useMemo(
    () =>
      generateTimings({
        count,
        mode,
        start: startTime,
        duration,
        breakSlot: effectiveBreak,
        breakMins,
      }),
    [count, mode, startTime, duration, effectiveBreak, breakMins],
  );

  const toggleDay = (d: string) =>
    setWorkingDays((p) =>
      p.includes(d) ? p.filter((x) => x !== d) : [...p, d],
    );

  const handleNameChange = (v: string) => {
    setName(v);
    if (!codeTouched) setCode(slugify(v));
  };

  const goNext = async () => {
    setError(null);
    if (step === 1) {
      if (!name.trim()) return setError("Please enter your institution name.");
      if (code.trim().length < 3)
        return setError("Public code needs at least 3 characters.");
      if (workingDays.length === 0)
        return setError("Select at least one working day.");
      const { data } = await supabase
        .from("institutions")
        .select("id")
        .eq("code", code.trim().toLowerCase())
        .maybeSingle();
      if (data)
        return setError("This public code is already taken. Try another one.");
    }
    setStep((s) => Math.min(2, s + 1));
  };

  const handleSubmit = async () => {
    setError(null);
    setLoading(true);
    let createdId: string | null = null;
    try {
      const { data: inst, error: instError } = await supabase
        .from("institutions")
        .insert({
          name: name.trim(),
          code: code.trim().toLowerCase(),
          mode,
          working_days: ALL_DAYS.filter((d) => workingDays.includes(d)),
          periods_per_day: count,
          period_timings: timings,
          created_by: userId,
        })
        .select()
        .single();

      if (instError) {
        if (instError.code === "23505") {
          setStep(1);
          throw new Error(
            "This public code is already taken. Try another one.",
          );
        }
        throw instError;
      }
      createdId = inst.id;

      const { error: profileError } = await supabase.from("profiles").upsert({
        id: userId,
        institution_id: inst.id,
        role: "admin",
        email: userEmail,
      });
      if (profileError) throw profileError;

      onComplete(inst as Institution);
    } catch (err) {
      // Roll back the orphan institution so the user can retry cleanly.
      if (createdId)
        await supabase.from("institutions").delete().eq("id", createdId);
      setError(errMsg(err, "Failed to set up workspace."));
    } finally {
      setLoading(false);
    }
  };

  const modeCard = (
    m: InstitutionMode,
    Icon: typeof School,
    title: string,
    desc: string,
  ) => (
    <button
      type="button"
      onClick={() => pickMode(m)}
      className={`relative p-5 rounded-2xl border text-left transition-all duration-300 cursor-pointer group ${
        mode === m
          ? "border-brand bg-brand/10 shadow-[var(--glow)] -translate-y-0.5"
          : "border-line bg-surface-2 hover:border-line-strong hover:-translate-y-0.5"
      }`}
    >
      {mode === m && (
        <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-brand text-white grid place-items-center anim-fade">
          <Check className="w-3 h-3" />
        </span>
      )}
      <div
        className="w-11 h-11 rounded-xl grid place-items-center mb-3"
        style={{ background: "var(--brand-grad-soft)" }}
      >
        <Icon className="w-5 h-5 text-brand" />
      </div>
      <div className="font-semibold text-fg text-sm">{title}</div>
      <div className="text-xs text-muted mt-1 leading-relaxed">{desc}</div>
    </button>
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle variant="icon" />
      </div>

      <div className="w-full max-w-2xl anim-fade-up">
        <div className="flex items-center justify-center gap-3 mb-6">
          <BrandLogo size={44} />
          <BrandName className="text-2xl" />
        </div>

        <div className="card p-6 md:p-8 shadow-[var(--shadow-lg)]">
          {/* stepper */}
          <div className="flex items-center mb-7">
            {STEPS.map((s, i) => (
              <div key={s} className="flex items-center flex-1 last:flex-none">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-8 h-8 rounded-full grid place-items-center text-xs font-bold transition-all duration-300 ${
                      i < step
                        ? "bg-ok text-white"
                        : i === step
                          ? "text-white shadow-[var(--glow)]"
                          : "bg-surface-3 text-faint"
                    }`}
                    style={
                      i === step
                        ? { background: "var(--brand-grad)" }
                        : undefined
                    }
                  >
                    {i < step ? <Check className="w-4 h-4" /> : i + 1}
                  </span>
                  <span
                    className={`text-xs font-semibold hidden sm:block ${i === step ? "text-fg" : "text-faint"}`}
                  >
                    {s}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className="flex-1 h-0.5 mx-3 rounded bg-surface-3 overflow-hidden">
                    <div
                      className="h-full bg-brand transition-all duration-500"
                      style={{ width: i < step ? "100%" : "0%" }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div className="mb-5">
              <Alert kind="error" onClose={() => setError(null)}>
                {error}
              </Alert>
            </div>
          )}

          <div key={step} className="anim-fade-up min-h-[280px]">
            {step === 0 && (
              <div className="space-y-5">
                <div>
                  <h1 className="font-display text-2xl font-bold text-fg">
                    Welcome! Let's set up your workspace
                  </h1>
                  <p className="text-sm text-muted mt-1">
                    What kind of institution are you scheduling for?
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  {modeCard(
                    "school",
                    School,
                    "School (K–12)",
                    "Classes, sections, homerooms and morning proxies.",
                  )}
                  {modeCard(
                    "college",
                    GraduationCap,
                    "College / University",
                    "Departments, lab batches, L-T-P and continuous labs.",
                  )}
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-fg">
                    Tell us about your institution
                  </h2>
                  <p className="text-sm text-muted mt-1">
                    The public code is used in student timetable links.
                  </p>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="label">Institution Name</label>
                    <input
                      autoFocus
                      className="input"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder={
                        mode === "school"
                          ? "e.g., Delhi Public School"
                          : "e.g., AKTU CSE Dept"
                      }
                    />
                  </div>
                  <div>
                    <label className="label">Public Student Code</label>
                    <input
                      className="input font-mono"
                      value={code}
                      onChange={(e) => {
                        setCodeTouched(true);
                        setCode(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9-]/g, ""),
                        );
                      }}
                      placeholder="e.g., aktu-cse"
                    />
                    <p className="text-[11px] text-faint mt-1 font-mono truncate">
                      /t/{code || "your-code"}/class
                    </p>
                  </div>
                </div>
                <div>
                  <label className="label flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> Working Days
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_DAYS.map((d) => {
                      const on = workingDays.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(d)}
                          className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${on ? "text-white border-transparent shadow-[var(--glow)]" : "bg-surface-2 border-line text-muted hover:text-fg"}`}
                          style={
                            on ? { background: "var(--brand-grad)" } : undefined
                          }
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-fg">
                    Design your daily grid
                  </h2>
                  <p className="text-sm text-muted mt-1">
                    Everything here can be fine-tuned later in Settings.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="label">First bell</label>
                    <input
                      type="time"
                      className="input"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="label">
                      {mode === "school" ? "Period" : "Slot"} length (min)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={120}
                      className="input"
                      value={duration}
                      onChange={(e) =>
                        setDuration(Math.max(20, Number(e.target.value) || 45))
                      }
                    />
                  </div>
                  <div>
                    <label className="label">
                      Total slots: <span className="text-brand">{count}</span>
                    </label>
                    <input
                      type="range"
                      min={4}
                      max={12}
                      value={count}
                      onChange={(e) => setCount(Number(e.target.value))}
                      className="w-full accent-[var(--brand-strong)] mt-2 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-2 border border-line space-y-3">
                  <label className="flex items-center gap-2.5 text-sm font-medium text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasBreak}
                      onChange={(e) => setHasBreak(e.target.checked)}
                      className="accent-[var(--brand-strong)] w-4 h-4"
                    />
                    <Coffee className="w-4 h-4 text-warn" /> Include a lunch /
                    recess break
                  </label>
                  {hasBreak && (
                    <div className="grid grid-cols-2 gap-3 anim-fade">
                      <div>
                        <label className="label">Break is slot #</label>
                        <select
                          className="input"
                          value={breakSlot}
                          onChange={(e) => setBreakSlot(Number(e.target.value))}
                        >
                          {Array.from({ length: count }, (_, i) => i + 1).map(
                            (n) => (
                              <option key={n} value={n}>
                                Slot {n}
                              </option>
                            ),
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="label">Break length (min)</label>
                        <input
                          type="number"
                          min={10}
                          max={90}
                          className="input"
                          value={breakMins}
                          onChange={(e) =>
                            setBreakMins(
                              Math.max(10, Number(e.target.value) || 30),
                            )
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="label flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Preview
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {timings.map((t) => (
                      <div
                        key={t.slot}
                        className={`shrink-0 px-2.5 py-2 rounded-lg border text-center min-w-[70px] ${t.is_break ? "bg-warn/10 border-warn/30" : "bg-surface-2 border-line"}`}
                      >
                        <div
                          className={`text-[11px] font-bold ${t.is_break ? "text-warn" : "text-fg"}`}
                        >
                          {t.is_break ? "Break" : `#${t.slot}`}
                        </div>
                        <div className="text-[10px] text-faint tabular-nums">
                          {t.start}
                        </div>
                        <div className="text-[10px] text-faint tabular-nums">
                          {t.end}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between mt-7 pt-5 border-t border-line">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => Math.max(0, s - 1));
              }}
              disabled={step === 0 || loading}
              className="btn btn-ghost"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            {step < 2 ? (
              <button
                type="button"
                onClick={goNext}
                className="btn btn-primary"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading}
                className="btn btn-primary"
              >
                {loading ? <Spinner /> : <Rocket className="w-4 h-4" />}
                {loading ? "Creating Workspace…" : "Launch Dashboard"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
