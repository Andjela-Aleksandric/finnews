import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ChevronDown, Clock, Plus, Sparkles, X } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls } from "../lib/fmt";

export const ease = [0.16, 1, 0.3, 1];

export function Card({
  className = "",
  children,
  hover = true,
  glow: _glow = false,
  tilt: _tilt = false,
  delay: _delay = 0,
  onClick,
  as: Tag = "div",
  onKeyDown,
  ...rest
}) {
  const activate = (event) => {
    if (!onClick) return;
    if (
      event.target !== event.currentTarget &&
      event.target.closest?.("button,a,input,select,textarea,[role='checkbox']")
    ) {
      return;
    }
    onClick(event);
  };
  const activateByKeyboard = (event) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !onClick || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onClick(event);
    }
  };
  return (
    <Tag
      onClick={activate}
      onKeyDown={activateByKeyboard}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={cls(
        "spot relative rounded-2xl border",
        hover && "spot-hover",
        !hover && "hover:border-ink-600",
        onClick && "spot-clickable cursor-pointer",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function Reveal({ children, className = "" }) {
  return <div className={className}>{children}</div>;
}

export function SplitText({ text, className = "" }) {
  return <span className={className}>{text}</span>;
}

export function TabPanel({ k, children }) {
  return <div key={k} className="fn-page-enter">{children}</div>;
}

export function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 900);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!show) return null;
  return (
    <button
      type="button"
      aria-label="Nazad na vrh"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="fixed bottom-24 right-4 z-[60] grid h-10 w-10 place-items-center rounded-full border border-ink-600 bg-ink-850 text-cream-100 transition hover:border-wine-500 hover:text-wine-400 lg:bottom-8 lg:right-8"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 15l-6-6-6 6" />
      </svg>
    </button>
  );
}

export function SectionTitle({ children, action, kicker }) {
  return (
    <div className="mb-4 mt-2 flex min-w-0 flex-row items-end justify-between gap-3">
      <div className="min-w-0">
        {kicker && <div className="kicker mb-1">{kicker}</div>}
        <h2 className="break-words font-display text-[1.3rem] font-semibold leading-tight tracking-tight text-cream-50">
          {children}
        </h2>
        <div className="mt-2 h-[2px] w-7 rounded-full bg-wine-600" />
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function ProvenanceBadge({ provenance, source, updatedAt, stale, staleReason, compact = false, className = "" }) {
  const { lang } = useLang();
  const src = provenance?.source ?? source;
  const at = provenance?.updated_at ?? updatedAt;
  const isStale = Boolean(provenance?.stale ?? stale);
  const reason = provenance?.stale_reason ?? staleReason;
  if (!src && !at && !isStale) return null;
  const formatted = at ? String(at).replace("T", " ").slice(0, 16) : "";
  return (
    <span
      className={cls(
        "inline-flex flex-wrap items-center gap-1.5 text-[11px] text-cream-400",
        compact ? "" : "rounded-lg border border-ink-600 bg-ink-800/60 px-2.5 py-1",
        className,
      )}
      title={reason || undefined}
    >
      <Clock size={11} className="shrink-0 opacity-75" />
      {src && <span className="font-medium text-cream-200">{src}</span>}
      {src && formatted && <span aria-hidden="true">·</span>}
      {formatted && <span className="font-mono">{formatted}</span>}
      {isStale && (
        <span
          className="inline-flex items-center gap-1 rounded-md border border-wine-500/40 bg-wine-900/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-wine-400"
          title={reason || (lang === "en" ? "Showing last valid snapshot" : "Prikazan poslednji ispravan snimak")}
        >
          <AlertTriangle size={10} />
          {lang === "en" ? "Stale" : "Kasni"}
        </span>
      )}
    </span>
  );
}

export function Segmented({ options, value, onChange, size = "md", className = "" }) {
  const keys = options.map(([k]) => k);
  const onKey = (e) => {
    const i = keys.indexOf(value);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(keys[(i + 1) % keys.length]);
    }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(keys[(i - 1 + keys.length) % keys.length]);
    }
  };
  return (
    <div
      role="radiogroup"
      onKeyDown={onKey}
      className={cls(
        "seg-track no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-xl p-1",
        className,
      )}
    >
      {options.map(([k, label, icon]) => {
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(k)}
            className={cls(
              "seg-item shrink-0 whitespace-nowrap rounded-lg font-medium",
              size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-sm",
              on ? "is-on" : "",
            )}
          >
            <span className="flex items-center gap-1.5">
              {icon}
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Tabs({ options, value, onChange }) {
  return (
    <div
      role="tablist"
      className="no-scrollbar mb-5 flex gap-1 overflow-x-auto border-b border-ink-600"
    >
      {options.map(([k, label, icon]) => {
        const on = k === value;
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(k)}
            className={cls(
              "relative flex shrink-0 items-center gap-2 border-b-2 px-3 pb-2.5 pt-2 text-sm font-semibold transition-colors",
              on
                ? "border-wine-600 text-cream-50"
                : "border-transparent text-cream-400 hover:text-cream-100",
            )}
          >
            {icon}
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({ children, active, onClick, className = "" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cls(
        "chip inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-1.5 text-sm font-medium",
        active && "is-active",
        className,
      )}
    >
      {active ? <Check size={14} strokeWidth={2.5} /> : <Plus size={14} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export function Badge({ children, color, className = "" }) {
  return (
    <span
      className={cls(
        "inline-flex items-center rounded-lg border border-ink-600 bg-ink-800/70 px-2 py-0.5 text-[11px] font-semibold text-cream-200",
        className,
      )}
      style={color ? { color, borderColor: color + "45" } : undefined}
    >
      {children}
    </span>
  );
}

export function Spark({ data, height = 56, className = "" }) {
  const id = useId().replace(/:/g, "");
  const vals = (data || []).map((d) => (typeof d === "number" ? d : d.value)).filter((v) => v);
  if (vals.length < 2) return <div style={{ height }} />;
  const w = 300;
  const h = height;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const rg = hi - lo || 1;
  const pts = vals.map((v, i) => [(i * w) / (vals.length - 1), h - 4 - ((v - lo) / rg) * (h - 10)]);
  const d = "M" + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" L");
  const isUp = vals[vals.length - 1] >= vals[0];
  const col = isUp ? "var(--up)" : "var(--down)";
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className={cls("block w-full overflow-visible", className)}
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={col} stopOpacity="0.22" />
          <stop offset="1" stopColor={col} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#g${id})`} />
      <path d={d} fill="none" stroke={col} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function CountUp({ value, format }) {
  return <span>{value === null || value === undefined || Number.isNaN(value) ? "-" : format(value)}</span>;
}

export function Skeleton({ className = "" }) {
  return <div className={cls("shimmer rounded-xl", className)} />;
}

export function SkeletonList({ n = 4 }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: n }).map((_, i) => (
        <Skeleton key={i} className="h-24" />
      ))}
    </div>
  );
}

export function Empty({ children, icon }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-ink-600 px-6 py-10 text-center text-sm text-cream-400">
      {icon}
      <div className="max-w-md">{children}</div>
    </div>
  );
}

export function Layer({ className, children }) {
  return <div className={className}>{children}</div>;
}

export function Sheet({ open, onClose, children, wide = false, title }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <Layer className="fixed inset-0 z-[80]">
      <div className="modal-backdrop absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || "Panel"}
        className={cls(
          "absolute bottom-0 right-0 flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl border border-ink-600 bg-ink-850",
          "md:top-0 md:max-h-none md:rounded-l-2xl md:rounded-tr-none",
          wide ? "md:w-[760px]" : "md:w-[560px]",
        )}
      >
        <div className="relative flex min-h-[54px] items-center justify-between border-b border-ink-600 py-2 pl-5 pr-14">
          <div className="text-sm font-semibold text-cream-200">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zatvori"
            className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-cream-400 transition hover:bg-ink-700 hover:text-cream-50"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-10 pt-4 md:px-7">{children}</div>
      </div>
    </Layer>
  );
}

let toastFn = null;
export const toast = (msg, kind = "ok") => toastFn && toastFn({ msg, kind, id: Date.now() });

export function Toaster() {
  const [list, setList] = useState([]);
  useEffect(() => {
    toastFn = (t) => {
      setList((l) => [...l, t]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), 3500);
    };
    return () => {
      toastFn = null;
    };
  }, []);
  if (!list.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex flex-col items-center gap-2 md:bottom-8">
      {list.map((t) => (
        <div
          key={t.id}
          role="status"
          className={cls(
            "rounded-xl border px-4 py-2.5 text-sm font-medium",
            t.kind === "err"
              ? "border-down/50 bg-ink-850 text-down"
              : "border-ink-500 bg-ink-850 text-cream-100",
          )}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}

export function Donut({ parts, size = 170, thick = 18, center, active = null, onActive, onSelect }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const pad = 10;
  const r = (size - thick - pad * 2) / 2 + pad / 2;
  const c = 2 * Math.PI * r;
  const gap = parts.length > 1 ? Math.min(6, c * 0.012) : 0;
  let acc = 0;
  return (
    <div className="relative" style={{ width: size, height: size }} onMouseLeave={() => onActive && onActive(null)}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thick} />
        {parts.map((p, i) => {
          const len = Math.max(0, (p.value / total) * c - gap);
          const on = active === i;
          const dim = active !== null && !on;
          const rot = (acc / total) * 360;
          acc += p.value;
          return (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeLinecap="butt"
              strokeDasharray={`${len} ${c}`}
              strokeWidth={on ? thick + 3 : thick}
              opacity={dim ? 0.35 : 1}
              transform={`rotate(${rot} ${size / 2} ${size / 2})`}
              style={{ cursor: "pointer", transition: "opacity 150ms ease, stroke-width 150ms ease" }}
              onMouseEnter={() => onActive && onActive(i)}
              onClick={() => onSelect && onSelect(i)}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        {center}
      </div>
    </div>
  );
}

export function Gauge({ value, label, size = 72 }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth="4" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="4"
          strokeLinecap="butt"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <b className="font-mono text-lg leading-none text-cream-50">{value}</b>
        {label && <span className="mt-0.5 text-[9px] uppercase tracking-widest text-cream-400">{label}</span>}
      </div>
    </div>
  );
}

export function Popover({ open, onClose, anchor, children, width = 280, align = "left" }) {
  const [pos, setPos] = useState(null);
  const panel = useRef(null);
  const place = useCallback(() => {
    const el = anchor && anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(Math.max(width, r.width), vw - 16);
    let left = align === "right" ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, vw - w - 8));
    const below = vh - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 260 && above > below;
    setPos({
      left,
      width: w,
      top: up ? undefined : r.bottom + 6,
      bottom: up ? vh - r.top + 6 : undefined,
      maxH: Math.max(180, (up ? above : below) - 8),
    });
  }, [anchor, width, align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (panel.current && panel.current.contains(e.target)) return;
      if (anchor && anchor.current && anchor.current.contains(e.target)) return;
      onClose();
    };
    const key = (e) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, onClose, place, anchor]);

  if (typeof document === "undefined" || !open) return null;
  const sheet = typeof window !== "undefined" && window.innerWidth < 640;
  if (sheet) {
    return createPortal(
      <div className="fixed inset-0 z-[120]">
        <div className="modal-backdrop absolute inset-0 bg-black/55" onClick={onClose} />
        <div
          ref={panel}
          role="listbox"
          className="absolute inset-x-0 bottom-0 max-h-[75vh] overflow-y-auto rounded-t-2xl border border-ink-600 bg-ink-850 p-2 pb-[max(12px,env(safe-area-inset-bottom))]"
        >
          <div className="mx-auto mb-2 mt-1 h-1 w-10 rounded-full bg-ink-500" />
          {children}
        </div>
      </div>,
      document.body,
    );
  }
  if (!pos) return null;
  return createPortal(
    <div
      ref={panel}
      role="listbox"
      style={{
        position: "fixed",
        left: pos.left,
        width: pos.width,
        top: pos.top,
        bottom: pos.bottom,
        maxHeight: pos.maxH,
      }}
      className="z-[120] overflow-y-auto rounded-xl border border-ink-600 bg-ink-850 p-1.5"
    >
      {children}
    </div>,
    document.body,
  );
}

export function DropItem({ selected, onClick, children, right }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={!!selected}
      onClick={onClick}
      className={cls(
        "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors",
        selected
          ? "bg-wine-900/70 font-semibold text-wine-400"
          : "text-cream-100 hover:bg-ink-800",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {right}
      <Check size={15} className={cls("shrink-0", selected ? "opacity-100" : "opacity-0")} />
    </button>
  );
}

export function Select({ value, onChange, options, className = "", label, width = 240, align = "left" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const cur = options.find(([v]) => String(v) === String(value));
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        ref={ref}
        onClick={() => setOpen((x) => !x)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cls(
          "dropdown-trigger inline-flex min-h-10 items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left text-sm",
          open && "is-open",
          className,
        )}
      >
        <span className="min-w-0 truncate">
          {label && <span className="mr-1.5 text-cream-400">{label}</span>}
          {cur ? cur[1] : ""}
        </span>
        <ChevronDown size={15} className={cls("shrink-0 text-cream-400 transition-transform", open && "rotate-180")} />
      </button>
      <Popover open={open} onClose={close} anchor={ref} width={width} align={align}>
        {options.map(([v, l]) => (
          <DropItem
            key={String(v)}
            selected={String(v) === String(value)}
            onClick={() => {
              onChange(v);
              setOpen(false);
            }}
          >
            {l}
          </DropItem>
        ))}
      </Popover>
    </>
  );
}

export function AiToggle({ open, onClick, label, sub, small = false }) {
  const { lang } = useLang();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={open}
      className={cls("ai-toggle", small && "is-small", open && "is-open")}
    >
      <Sparkles size={small ? 12 : 13} />
      <span>{label || (lang === "en" ? "AI summary" : "AI sažetak")}</span>
      {sub && !small && <span className="ai-toggle-sub">{sub}</span>}
      <ChevronDown size={small ? 12 : 14} className="ai-toggle-chev" />
    </button>
  );
}
