import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Search,
  TriangleAlert,
  Upload,
  Download,
  X,
  type LucideIcon,
} from "lucide-react";
import { cx } from "../lib/utils";

/* ───────────── Toasts ───────────── */
type ToastKind = "ok" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}
let toastList: ToastItem[] = [];
let toastId = 1;
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

function dismissToast(id: number) {
  toastList = toastList.filter((t) => t.id !== id);
  emitToasts();
}

export function toast(message: string, kind: ToastKind = "ok") {
  const id = toastId++;
  toastList = [...toastList, { id, kind, message }].slice(-4);
  emitToasts();
  window.setTimeout(() => dismissToast(id), kind === "error" ? 6000 : 3600);
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>(toastList);
  useEffect(() => {
    const l = () => setItems(toastList);
    toastListeners.add(l);
    return () => {
      toastListeners.delete(l);
    };
  }, []);

  const icon = { ok: CheckCircle2, error: AlertCircle, info: Info };
  const color = { ok: "text-ok", error: "text-bad", info: "text-info" };

  return (
    <div className="fixed bottom-4 right-4 z-[80] flex flex-col gap-2 w-[min(92vw,22rem)] pointer-events-none no-print">
      {items.map((t) => {
        const Icon = icon[t.kind];
        return (
          <div
            key={t.id}
            style={{
              animation: "toast-in .35s cubic-bezier(.2,.9,.3,1.2) both",
            }}
            className="glass pointer-events-auto flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm shadow-[var(--shadow-lg)]"
          >
            <Icon className={cx("w-4 h-4 mt-0.5 shrink-0", color[t.kind])} />
            <span className="flex-1 text-fg">{t.message}</span>
            <button
              className="text-faint hover:text-fg cursor-pointer"
              onClick={() => dismissToast(t.id)}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────── Inline alert ───────────── */
export function Alert({
  kind = "error",
  children,
  onClose,
}: {
  kind?: "error" | "ok" | "warn" | "info";
  children: ReactNode;
  onClose?: () => void;
}) {
  const Icon = {
    error: AlertCircle,
    ok: CheckCircle2,
    warn: TriangleAlert,
    info: Info,
  }[kind];
  return (
    <div
      className={cx("alert", `alert-${kind}`)}
      role={kind === "error" ? "alert" : "status"}
    >
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">{children}</div>
      {onClose && (
        <button
          onClick={onClose}
          className="opacity-70 hover:opacity-100 cursor-pointer"
          aria-label="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/* ───────────── Modal & confirm ───────────── */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = "md",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const width = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
  }[size];
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={cx("modal-panel", width)}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-fg">{title}</h3>
            {subtitle && (
              <p className="text-xs text-muted mt-0.5">{subtitle}</p>
            )}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 pb-5">{children}</div>
        {footer && (
          <div className="px-5 py-4 border-t border-line flex justify-end gap-2 bg-surface-2/60 rounded-b-[1.25rem]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

export function useConfirm() {
  const [state, setState] = useState<
    (ConfirmOpts & { resolve: (v: boolean) => void }) | null
  >(null);
  const confirm = useCallback(
    (opts: ConfirmOpts) =>
      new Promise<boolean>((resolve) => setState({ ...opts, resolve })),
    [],
  );
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const confirmNode = state ? (
    <Modal
      size="sm"
      title={state.title}
      onClose={() => close(false)}
      footer={
        <>
          <button className="btn btn-soft" onClick={() => close(false)}>
            Cancel
          </button>
          <button
            className={cx("btn", state.danger ? "btn-danger" : "btn-primary")}
            onClick={() => close(true)}
          >
            {state.confirmLabel || "Confirm"}
          </button>
        </>
      }
    >
      <div className="text-sm text-muted leading-relaxed">{state.message}</div>
    </Modal>
  ) : null;
  return { confirm, confirmNode };
}

/* ───────────── Small pieces ───────────── */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("w-4 h-4 animate-spin", className)} />;
}

export function PageLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-muted">
      <div className="anim-glow rounded-2xl">
        <BrandLogo size={56} />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Spinner className="text-brand" />
        {label}
      </div>
    </div>
  );
}

export function BrandLogo({ size = 40 }: { size?: number }) {
  return (
    <div
      className="shrink-0 grid place-items-center rounded-[28%] text-white shadow-[var(--glow)]"
      style={{ width: size, height: size, background: "var(--brand-grad)" }}
    >
      <svg
        width={size * 0.58}
        height={size * 0.58}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="4" width="18" height="17" rx="3.5" />
        <path d="M3 9.5h18M8 2.5v3M16 2.5v3" />
        <path d="M8 14h3M13.5 14h2.5M8 17.5h5" />
      </svg>
    </div>
  );
}

export function BrandName({ className }: { className?: string }) {
  return (
    <span
      className={cx("font-display font-extrabold tracking-tight", className)}
    >
      Class<span className="gradient-text">Craft</span>
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-14 px-6 text-center anim-fade-up">
      <div
        className="mx-auto w-14 h-14 rounded-2xl grid place-items-center mb-4 anim-float"
        style={{ background: "var(--brand-grad-soft)" }}
      >
        <Icon className="w-6 h-6 text-brand" />
      </div>
      <div className="font-semibold text-fg text-sm">{title}</div>
      {hint && (
        <p className="text-xs text-muted mt-1 max-w-sm mx-auto">{hint}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="w-4 h-4 text-faint absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        className="input input-icon py-2"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

export function ImportButtons({
  onTemplate,
  onFile,
  disabled,
}: {
  onTemplate: () => void;
  onFile: (file: File) => void | Promise<void>;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onTemplate}
        className="btn btn-soft btn-sm"
      >
        <Download className="w-3.5 h-3.5" /> Template
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        className="btn btn-success btn-sm"
      >
        <Upload className="w-3.5 h-3.5" /> Import Excel
      </button>
      <input
        ref={ref}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) await onFile(f);
          if (ref.current) ref.current.value = "";
        }}
      />
    </div>
  );
}

export function FormCard({
  children,
  onSubmit,
  className,
}: {
  children: ReactNode;
  onSubmit: (e: React.FormEvent) => void;
  className?: string;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className={cx("card p-4 anim-fade-up", className)}
    >
      {children}
    </form>
  );
}

export function Toolbar({
  left,
  right,
}: {
  left: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">{left}</div>
      {right && (
        <div className="flex flex-wrap items-center gap-2">{right}</div>
      )}
    </div>
  );
}

export function CountPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-sm text-muted">
      {label}: <span className="text-fg font-bold tabular-nums">{value}</span>
    </div>
  );
}

/* ───────────── Animated number & ring ───────────── */
export function AnimatedNumber({
  value,
  duration = 700,
}: {
  value: number;
  duration?: number;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const from = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(from + (value - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <span className="tabular-nums">{shown}</span>;
}

export function ProgressRing({
  pct,
  size = 96,
  stroke = 9,
}: {
  pct: number;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [offset, setOffset] = useState(c);
  useEffect(() => {
    const t = window.setTimeout(() => setOffset(c - (pct / 100) * c), 80);
    return () => window.clearTimeout(t);
  }, [pct, c]);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#c084fc" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{
            transition: "stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)",
          }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center font-display font-extrabold text-fg text-lg">
        {pct}%
      </div>
    </div>
  );
}

export function SectionTitle({
  icon: Icon,
  title,
  hint,
  right,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 className="font-semibold text-fg text-sm flex items-center gap-2">
          {Icon && <Icon className="w-4 h-4 text-brand" />}
          {title}
        </h3>
        {hint && <p className="text-xs text-muted mt-0.5">{hint}</p>}
      </div>
      {right}
    </div>
  );
}
