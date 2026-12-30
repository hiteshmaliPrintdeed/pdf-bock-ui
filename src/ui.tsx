// Tiny local UI primitives styled to the pixel-clone tokens.
// Named to mirror @graphx/ui so the later move into the monorepo is a 1:1 swap.
import { type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Search, ChevronDown, Check, MoreHorizontal, X } from "lucide-react";

/** Pointer capture keeps a drag's moves coming after the finger leaves the element. It throws when
 *  the pointer is already gone (lifted before the handler ran, or a synthetic event), and the
 *  gesture works without it, so a failure is ignored. */
export function capturePointer(el: Element | null | undefined, pointerId: number): void {
  try {
    el?.setPointerCapture?.(pointerId);
  } catch {
    // the pointer is no longer active; there is nothing to capture
  }
}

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
    sm: "h-6 px-2 text-[12px] pointer-coarse:h-11",
    md: "h-8 px-3 text-[12.5px] pointer-coarse:h-11",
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
// `title` is required: an icon-only button has no other accessible name. `toggle` marks an on/off
// button, so `active` is announced as pressed. Finger-sized (44px) on coarse pointers via --target.
export function IconButton({
  active,
  toggle,
  className,
  title,
  children,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> & { title: string; active?: boolean; toggle?: boolean }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={toggle ? !!active : undefined}
      className={cn(
        "inline-flex items-center justify-center rounded-[var(--radius-control)] transition-colors h-7 w-7 min-h-[var(--target)] min-w-[var(--target)] shrink-0",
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
        "relative h-4 w-4 shrink-0 rounded-[2px] border flex items-center justify-center transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-3.5 pointer-coarse:after:content-['']",
        checked ? "bg-[var(--accent)] border-[var(--accent)] text-white" : "bg-white border-[var(--border)]",
      )}
    >
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

/* ── Toggle ───────────────────────────────────────────────────────────── */
export function Toggle({ on, onChange, className, label }: { on: boolean; onChange?: (v: boolean) => void; className?: string; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange?.(!on)}
      className={cn(
        "relative h-5 w-9 rounded-full transition-colors shrink-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-3 pointer-coarse:after:content-['']",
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
        className="appearance-none h-8 pointer-coarse:h-11 w-full pl-2.5 pr-7 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] text-[var(--text)] hover:bg-[var(--surface-2)] focus:outline-none focus:border-[var(--accent)]"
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
        "h-8 pointer-coarse:h-11 w-full px-2.5 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] text-[var(--text)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--accent)]",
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
        className="h-8 pointer-coarse:h-11 w-full pl-8 pr-2.5 text-[12.5px] bg-white border border-[var(--border)] rounded-[var(--radius-control)] placeholder:text-[var(--faint)] focus:outline-none focus:border-[var(--accent)]"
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
          aria-label={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange?.(o.value)}
          className={cn(
            "h-6 pointer-coarse:h-11 pointer-coarse:min-w-11 px-2.5 text-[12px] font-semibold rounded-[1px] transition-colors",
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

/* ── MoreMenu ─────────────────────────────────────────────────────────────
 * The overflow menu of a toolbar: a "More" icon button and a popover holding whatever the bar had
 * no room for. Put `MenuItem`s (or a labelled control such as a Select) inside. Arrow keys move
 * between items, Esc closes and returns focus to the button, a click outside closes. */
export function MoreMenu({
  children,
  title = "More",
  align = "right",
  className,
}: {
  children: ReactNode;
  title?: string;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <MenuButton title={title} align={align} className={className} icon={<MoreHorizontal size={16} />}>
      {children}
    </MenuButton>
  );
}

/** A button that opens a menu of `MenuItem`s; MoreMenu is this with the "More" icon. `side="top"`
 * opens it upward (a bottom bar), `label` adds visible text, `buttonClassName` replaces the
 * icon-button look (style the open state with `aria-expanded:`). */
export function MenuButton({
  children,
  title,
  icon,
  label,
  side = "bottom",
  align = "right",
  className,
  buttonClassName,
}: {
  children: ReactNode;
  title: string;
  icon: ReactNode;
  label?: ReactNode;
  side?: "top" | "bottom";
  align?: "left" | "right";
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"], select') ?? [])
      .filter((el) => !(el as HTMLButtonElement).disabled);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    if ((e.target as HTMLElement).tagName === "SELECT" && (e.key === "ArrowDown" || e.key === "ArrowUp")) return;
    const list = items();
    if (!list.length) return;
    e.preventDefault();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === "Home" ? 0 :
      e.key === "End" ? list.length - 1 :
      e.key === "ArrowDown" ? (at + 1) % list.length :
      (at - 1 + list.length) % list.length;
    list[next].focus();
  };

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
        ref={btnRef}
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className={buttonClassName ?? cn(
          "inline-flex items-center justify-center rounded-[var(--radius-control)] h-7 w-7 min-h-[var(--target)] min-w-[var(--target)] border",
          open ? "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]" : "text-[var(--muted)] hover:bg-black/5 border-transparent",
        )}
      >
        {icon}
        {label}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={id}
          role="menu"
          aria-label={title}
          onKeyDown={onKey}
          // a click on an item closes the menu; a change in a select inside keeps it open
          // The chosen item unmounts with the menu, so focus goes back to the button (an overlay the
          // item opened then takes it from there, and returns it to the button when it closes).
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest('[role="menuitem"], [role="menuitemcheckbox"]')) return;
            btnRef.current?.focus({ preventScroll: true });
            setOpen(false);
          }}
          className={cn(
            "absolute z-50 min-w-[200px] max-w-[min(320px,calc(100vw-16px))] max-h-[70dvh] overflow-y-auto py-1",
            side === "top" ? "bottom-full mb-1" : "top-full mt-1",
            "bg-white border border-[var(--border)] rounded-[var(--radius-card)] shadow-[var(--shadow-float)] flex flex-col",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** One action in a MoreMenu. `checked` makes it an on/off item. */
export function MenuItem({
  icon,
  children,
  checked,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; checked?: boolean }) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked === undefined ? undefined : checked}
      tabIndex={-1}
      className={cn(
        "flex items-center gap-2 w-full text-left px-3 min-h-[max(32px,var(--target))] text-[12.5px] font-semibold",
        "text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-40 disabled:cursor-not-allowed",
        checked ? "text-[var(--accent)]" : "",
        className,
      )}
      {...rest}
    >
      {icon ? <span className="shrink-0 text-[var(--muted)] flex">{icon}</span> : null}
      <span className="flex-1 min-w-0 truncate">{children}</span>
      {checked ? <Check size={14} className="shrink-0" /> : null}
    </button>
  );
}

/* ── Live region ──────────────────────────────────────────────────────────
 * One polite live region for the app (render <LiveRegion/> once); `announce` speaks through it. */
const LIVE_REGION_ID = "gx-live-region";
let announceTimer = 0;

export function LiveRegion() {
  return <div id={LIVE_REGION_ID} role="status" aria-live="polite" aria-atomic="true" className="sr-only" />;
}

export function announce(text: string) {
  const el = document.getElementById(LIVE_REGION_ID);
  if (!el) return;
  el.textContent = "";
  window.clearTimeout(announceTimer);
  // Cleared first and filled a beat later, so the same text twice in a row is still read.
  announceTimer = window.setTimeout(() => { el.textContent = text; }, 60);
}

/* ── Overlays: Drawer and Sheet ───────────────────────────────────────────
 * Both stay mounted when closed (inert, aria-hidden, moved off-screen), so the content keeps its
 * state and scroll position between openings. While open they trap focus, close on Esc and on the
 * dim area, lock the page behind them and announce themselves; on close focus goes back to the
 * element that had it before opening, or to the `[data-focus-fallback]` element when that one is
 * gone (e.g. it sat inside a menu that has closed). */
interface OverlayProps {
  open: boolean;
  onClose: () => void;
  /** Visible heading; also the dialog's accessible name. */
  title: string;
  /** For the opener's aria-controls. */
  id?: string;
  /** Read out on open; defaults to "<title> opened". */
  openText?: string;
  /** Classes for the fixed root, e.g. a z-index above another overlay. */
  className?: string;
  /** Sheet only: at half height, leave the content above it usable (no dim layer, no focus trap),
   *  so the canvas can still be dragged while the Inspector edits the same block. */
  modelessHalf?: boolean;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

let scrollLocks = 0;
function lockScroll() {
  if (scrollLocks++ === 0) document.documentElement.classList.add("gx-scroll-lock");
}
function unlockScroll() {
  if (--scrollLocks === 0) document.documentElement.classList.remove("gx-scroll-lock");
}

function focusable(el: Element | null): el is HTMLElement {
  return el instanceof HTMLElement && el.isConnected && !el.closest("[inert]") && el.getClientRects().length > 0;
}

/** Shared open/close behaviour; returns the dialog's keydown handler (focus trap + Esc). */
function useOverlay(
  { open, onClose, title, openText }: Pick<OverlayProps, "open" | "onClose" | "title" | "openText">,
  rootRef: React.RefObject<HTMLDivElement>,
  panelRef: React.RefObject<HTMLDivElement>,
) {
  const text = useRef({ title, openText });
  text.current = { title, openText };

  // React 18's types don't know `inert`, so it is set on the element directly.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (open) root.removeAttribute("inert");
    else root.setAttribute("inert", "");
  }, [open, rootRef]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const opener = document.activeElement;
    // The panel itself takes focus, not its first field, so a phone keyboard doesn't pop up.
    panel?.focus({ preventScroll: true });
    announce(text.current.openText ?? `${text.current.title} opened`);
    lockScroll();
    return () => {
      unlockScroll();
      announce(`${text.current.title} closed`);
      const active = document.activeElement;
      // Only take focus back if it was still ours; another overlay may have taken it already.
      if (panel && (!active || active === document.body || panel.contains(active))) {
        const back = focusable(opener) && opener !== document.body && !panel.contains(opener)
          ? opener
          : document.querySelector<HTMLElement>("[data-focus-fallback]");
        back?.focus({ preventScroll: true });
      }
    };
  }, [open, panelRef]);

  return (e: React.KeyboardEvent, dismissable = true) => {
    if (e.key === "Escape") {
      if (!dismissable) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const list = Array.from(panel.querySelectorAll(FOCUSABLE)).filter(focusable);
    if (!list.length) {
      e.preventDefault();
      panel.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  };
}

/** A side panel sliding in from the right over the content, `min(340px, 90%)` wide. */
export function Drawer({ open, onClose, title, id, openText, className, children }: OverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onKeyDown = useOverlay({ open, onClose, title, openText }, rootRef, panelRef);
  return (
    <div
      ref={rootRef}
      aria-hidden={!open}
      className={cn("fixed inset-0 z-40 overflow-hidden", open ? "" : "pointer-events-none", className)}
    >
      <div
        aria-hidden
        onClick={onClose}
        className={cn("absolute inset-0 bg-black/30 motion-safe:transition-opacity duration-200", open ? "opacity-100" : "opacity-0")}
      />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => onKeyDown(e)}
        className={cn(
          "gx-overlay-body absolute top-0 bottom-0 right-0 w-[min(340px,90%)] flex flex-col bg-white shadow-[var(--shadow-float)] outline-none",
          "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]",
          "motion-safe:transition-transform duration-200 ease-out",
          open ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-center gap-2 min-h-10 px-3 border-b border-[var(--border-hair)] shrink-0">
          <h2 id={titleId} className="m-0 font-bold text-[14px] truncate">{title}</h2>
          <IconButton title={`Close ${title}`} className="ml-auto" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      </div>
    </div>
  );
}

/* ── Sheet ────────────────────────────────────────────────────────────────
 * A bottom sheet with two snap points, half and full height (of 100dvh minus the safe areas). Only
 * the grip and the header drag it; never the body or a form control. On release it snaps to the
 * nearer point or follows a flick; dragged well below half, or flicked down from half, it closes.
 * While a text field inside has focus and the on-screen keyboard is up, it sits at full height and
 * neither a swipe nor the dim area closes it. During a drag the position is written once per
 * animation frame as an inline translate; React state changes only on release. */
type Snap = "half" | "full";

// A drag never starts on these, so typing, selecting and dialling can't move the sheet.
const NO_DRAG = 'input, textarea, select, [contenteditable], [role="slider"], button, a';
// px/ms: faster than this on release counts as a flick.
const FLICK_SPEED = 0.5;
// A viewport this much shorter than the tallest seen means the on-screen keyboard is up.
const KEYBOARD_MIN_PX = 150;

function isTextEntry(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  return !["checkbox", "radio", "range", "button", "submit", "reset", "color", "file"].includes((el as HTMLInputElement).type);
}

export function Sheet({ open, onClose, title, id, openText, className, modelessHalf, children }: OverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onKeyDown = useOverlay({ open, onClose, title, openText }, rootRef, panelRef);
  const [snap, setSnap] = useState<Snap>("half");
  const [settled, setSettled] = useState(0);
  const [textFocus, setTextFocus] = useState(false);
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null);
  const keyboardUp = textFocus && viewport !== null;
  const shown: Snap = keyboardUp ? "full" : snap;
  const modeless = !!modelessHalf && open && shown === "half";

  // Every opening starts at half height.
  useEffect(() => {
    if (!open) setSnap("half");
  }, [open]);

  // Keyboard detection: the visual viewport shrinks well below the tallest height seen at this width.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    let width = vv.width;
    let tallest = vv.height;
    const on = () => {
      if (Math.abs(vv.width - width) > 1) { width = vv.width; tallest = vv.height; }
      tallest = Math.max(tallest, vv.height);
      setViewport(tallest - vv.height > KEYBOARD_MIN_PX ? { top: vv.offsetTop, height: vv.height } : null);
    };
    on();
    vv.addEventListener("resize", on);
    vv.addEventListener("scroll", on);
    return () => {
      vv.removeEventListener("resize", on);
      vv.removeEventListener("scroll", on);
      setViewport(null);
    };
  }, [open]);

  const drag = useRef<{
    id: number; startY: number; y: number; base: number; full: number; from: Snap;
    moved: boolean; onGrip: boolean; samples: { t: number; y: number }[];
  } | null>(null);
  const raf = useRef(0);

  // After a release re-renders with the new snap, drop the drag's inline offset so the CSS
  // transition carries the sheet from where the finger left it to the snap point.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.translate = "";
    panel.style.transition = "";
  }, [settled]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const t = e.target as HTMLElement;
    const onGrip = !!t.closest("[data-sheet-grip]");
    if (!onGrip && t.closest(NO_DRAG)) return;
    if (keyboardUp || !panelRef.current) return;
    const full = panelRef.current.getBoundingClientRect().height;
    drag.current = {
      id: e.pointerId, startY: e.clientY, y: e.clientY, base: shown === "full" ? 0 : full / 2, full, from: shown,
      moved: false, onGrip, samples: [{ t: e.timeStamp, y: e.clientY }],
    };
    // No text selection or emulated mouse events while the sheet is being dragged.
    e.preventDefault();
    capturePointer(e.currentTarget, e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    d.y = e.clientY;
    d.samples.push({ t: e.timeStamp, y: e.clientY });
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
    if (!d.moved && Math.abs(d.y - d.startY) < 4) return;
    d.moved = true;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel || !drag.current) return;
      const off = Math.min(d.full, Math.max(0, d.base + d.y - d.startY));
      panel.style.transition = "none";
      // Tailwind's translate-* classes set the `translate` property, so the drag overrides that one.
      panel.style.translate = `0 ${off}px`;
    });
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    cancelAnimationFrame(raf.current);
    if (cancelled || !d.moved) {
      if (!cancelled && d.onGrip) setSnap(d.from === "full" ? "half" : "full");
      setSettled((n) => n + 1);
      return;
    }
    const off = Math.min(d.full, Math.max(0, d.base + d.y - d.startY));
    const visible = (d.full - off) / d.full;
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const speed = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
    if (speed > FLICK_SPEED) {
      if (d.from === "full" && visible > 0.5) setSnap("half");
      else onClose();
    } else if (speed < -FLICK_SPEED) {
      setSnap("full");
    } else if (visible < 0.5 - 0.25 * 0.5) {
      // Dragged below half by more than a quarter of its height.
      onClose();
    } else {
      setSnap(visible > 0.75 ? "full" : "half");
    }
    setSettled((n) => n + 1);
  };

  return (
    <div
      ref={rootRef}
      aria-hidden={!open}
      // With the keyboard up, fit the visible part of the screen so the sheet isn't hidden under it.
      style={viewport && open ? { top: viewport.top, height: viewport.height, bottom: "auto" } : undefined}
      className={cn("fixed inset-0 z-40 overflow-hidden", open && !modeless ? "" : "pointer-events-none", className)}
    >
      <div
        aria-hidden
        onClick={keyboardUp ? undefined : onClose}
        className={cn("absolute inset-0 bg-black/30 motion-safe:transition-opacity duration-200", open && !modeless ? "opacity-100" : "opacity-0")}
      />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal={modeless ? undefined : "true"}
        aria-labelledby={titleId}
        tabIndex={-1}
        // a modeless half sheet still closes on Esc, but Tab may leave it for the canvas
        onKeyDown={(e) => { if (!modeless || e.key === "Escape") onKeyDown(e); }}
        onFocus={(e) => setTextFocus(isTextEntry(e.target))}
        onBlur={() => setTextFocus(false)}
        className={cn(
          "gx-sheet-panel absolute left-0 right-0 bottom-0 flex flex-col pointer-events-auto",
          "bg-white rounded-t-[12px] shadow-[var(--shadow-float)] outline-none",
          "motion-safe:transition-transform duration-200 ease-out",
          !open ? "translate-y-full" : shown === "full" ? "translate-y-0" : "translate-y-1/2",
        )}
      >
        <div className={cn("flex flex-col min-h-0", shown === "full" ? "h-full" : "h-1/2")}>
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => finish(e, false)}
            onPointerCancel={(e) => finish(e, true)}
            onLostPointerCapture={(e) => finish(e, true)}
            className="relative shrink-0 flex items-center gap-2 min-h-12 pt-2.5 px-3 border-b border-[var(--border-hair)] touch-none select-none cursor-grab"
          >
            <button
              type="button"
              data-sheet-grip
              aria-label={shown === "full" ? "Shrink to half height" : "Expand to full height"}
              title={shown === "full" ? "Shrink to half height" : "Expand to full height"}
              aria-controls={id}
              disabled={keyboardUp}
              // Pointer taps are handled by the drag code; this is the keyboard path (detail 0).
              onClick={(e) => { if (e.detail === 0) { setSnap(shown === "full" ? "half" : "full"); setSettled((n) => n + 1); } }}
              className="absolute left-1/2 top-0 -translate-x-1/2 w-20 h-[max(20px,var(--target))] flex justify-center pt-1.5 rounded-[var(--radius-control)]"
            >
              <span className="block h-1 w-10 rounded-full bg-[#c7c7c7]" />
            </button>
            <h2 id={titleId} className="m-0 font-bold text-[14px] truncate max-w-[36%]">{title}</h2>
            <IconButton title={`Close ${title}`} className="ml-auto" onClick={onClose}><X size={16} /></IconButton>
          </div>
          <div className="gx-overlay-body flex-1 min-h-0 flex flex-col pb-[env(safe-area-inset-bottom)]">{children}</div>
        </div>
      </div>
    </div>
  );
}
