// Tiny local UI primitives styled to the pixel-clone tokens.
// Named to mirror @graphx/ui so the later move into the monorepo is a 1:1 swap.
import { type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes } from "react";
import { Search, ChevronDown, Check } from "lucide-react";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ── Button ───────────────────────────────────────────────────────────── */
type BtnVariant = "primary" | "default" | "ghost" | "subtle";
type BtnSize = "sm" | "md";
export function Button({
  variant = "default",
  size = "md",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: BtnSize }) {
  const base =
    "inline-flex items-center justify-center gap-1.5 font-semibold rounded-[var(--radius-control)] whitespace-nowrap select-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
  const sizes: Record<BtnSize, string> = {
    sm: "h-6 px-2 text-[12px]",
    md: "h-8 px-3 text-[12.5px]",
  };
  const variants: Record<BtnVariant, string> = {
    primary: "bg-[var(--accent)] text-white hover:brightness-110 border border-[var(--accent)]",
    default: "bg-white text-[var(--text)] border border-[var(--border)] hover:bg-[var(--surface-2)]",
    ghost: "bg-transparent text-[var(--muted)] hover:bg-black/5 border border-transparent",
    subtle: "bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border-soft)] hover:bg-[#eee]",
  };
  return (
    <button className={cn(base, sizes[size], variants[variant], className)} {...rest}>
      {children}
    </button>
  );
}

/* ── IconButton ───────────────────────────────────────────────────────── */
export function IconButton({
  active,
  className,
  title,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex items-center justify-center rounded-[var(--radius-control)] transition-colors h-7 w-7 shrink-0",
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
          : "text-[var(--muted)] hover:bg-black/5 border border-transparent",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ── Card ─────────────────────────────────────────────────────────────── */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "bg-white rounded-[var(--radius-card)] border border-[var(--border)] shadow-[var(--shadow-card)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("text-[11px] font-semibold uppercase tracking-wide text-[var(--faint)]", className)}>
      {children}
    </div>
  );
}

/* ── Badge ────────────────────────────────────────────────────────────── */
export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "accent" | "danger" | "warn" | "ok";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: "bg-[var(--surface-2)] text-[var(--muted)] border-[var(--border-soft)]",
    accent: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]",
    danger: "bg-[#fdeceb] text-[var(--danger)] border-[#f3c6c3]",
    warn: "bg-[#fdf3e2] text-[#b4791f] border-[#f0dcae]",
    ok: "bg-[#e9f7ec] text-[#2b8a3e] border-[#c3e6cb]",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 h-5 text-[11px] font-semibold",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ── Checkbox ─────────────────────────────────────────────────────────── */
export function Checkbox({
  checked,
  onChange,
  title,
}: {
  checked: boolean;
  onChange?: (v: boolean) => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "h-4 w-4 shrink-0 rounded-[2px] border flex items-center justify-center transition-colors",
        checked ? "bg-[var(--accent)] border-[var(--accent)] text-white" : "bg-white border-[var(--border)]",
      )}
    >
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

/* ── Toggle ───────────────────────────────────────────────────────────── */
export function Toggle({ on, onChange, className }: { on: boolean; onChange?: (v: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange?.(!on)}
      className={cn(
        "relative h-5 w-9 rounded-full transition-colors shrink-0",
        on ? "bg-[var(--accent)]" : "bg-[#c7c7c7]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
          on ? "left-[18px]" : "left-0.5",
        )}
      />
    </button>
  );
}

/* ── Select ───────────────────────────────────────────────────────────── */
export function Select({
  value,
  onChange,
  className,
  children,
}: {
  value?: string;
  onChange?: (v: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("relative inline-flex items-center", className)}>
      <select
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className="appearance-none h-8 w-full pl-2.5 pr-7 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] text-[var(--text)] hover:bg-[var(--surface-2)] focus:outline-none focus:border-[var(--accent)]"
      >
        {children}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2 text-[var(--faint)]" />
    </div>
  );
}

/* ── Input / SearchInput ──────────────────────────────────────────────── */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-8 w-full px-2.5 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] text-[var(--text)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--accent)]",
        className,
      )}
      {...rest}
    />
  );
}

export function SearchInput({ placeholder, value, onChange }: { placeholder: string; value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="relative flex items-center">
      <Search size={14} className="absolute left-2.5 text-[var(--faint)]" />
      <input
        placeholder={placeholder}
        value={value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        className="h-8 w-full pl-8 pr-2.5 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--accent)]"
      />
    </div>
  );
}

/* ── SegmentedControl ─────────────────────────────────────────────────── */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange?: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center p-0.5 bg-[var(--surface-2)] border border-[var(--border-soft)] rounded-[var(--radius-control)]",
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange?.(o.value)}
          className={cn(
            "h-6 px-2.5 text-[12px] font-semibold rounded-[1px] transition-colors",
            value === o.value ? "bg-white text-[var(--text)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--text)]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── Tooltip (CSS title-style, lightweight) ───────────────────────────── */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex" title={label}>
      {children}
    </span>
  );
}
