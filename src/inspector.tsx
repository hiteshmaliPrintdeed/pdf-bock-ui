// Right inspector: Field / Clean up / Preview tabs. Field tab reflects the
// selected block's properties (static).
import { useRef, useState, type ReactNode, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent } from "react";
import {
  Copy, Trash2, Bookmark, Save,
  Upload, Trash, AlignLeft, AlignCenter, AlignRight, AlignJustify, ChevronDown, ChevronRight, Wand2, Eye,
  Undo2, RotateCcw, ShieldCheck, Loader2, Lock, CheckCircle2, AlertTriangle, Blend,
} from "lucide-react";
import { Button, IconButton, Checkbox, Select, Input, SegmentedControl, SectionLabel, Badge, Toggle, cn, capturePointer } from "./ui";
import { PRESET_GROUPS, type Field } from "./mock";
import { CONTENT_ROLES, type Rect, type TextShadow, type DetectedBlock } from "./api";
import { ROLE_META } from "./roles";
import { issueText } from "./issues";
import { useDoc, hasShadowSuggestion, shadowable, colorToRgba } from "./store";
import { FontsTab } from "./fonts";
import {
  clampRect, placeRect, ptToIn, inToPt, trimRectPt, shadowAngleDistance, shadowOffset, cssBlurRadius, DEFAULT_SHADOW_ANGLE, type PlaceMode,
} from "./geometry";

function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--faint)]">{label}</label>
      {children}
      {hint && <span className="text-[11px] text-[var(--faint)]">{hint}</span>}
    </div>
  );
}

/** Badge showing the block's role with its resolved color + confidence %. */
function RoleBadge({ field }: { field: Field }) {
  const color = field.roleColor ?? "var(--muted)";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 h-5 text-[11px] font-semibold"
      style={{ color, borderColor: color, background: field.roleSoft ?? "transparent" }}
    >
      {field.locked && <Lock size={10} />}
      {field.roleLabel ?? field.role}
      {field.roleConfidence != null && (
        <span className="opacity-70">{Math.round(field.roleConfidence * 100)}%</span>
      )}
    </span>
  );
}

/** Content-role controls: badge, reclassify dropdown, undo / reset / restore. */
function RoleSection({ field }: { field: Field }) {
  const { reclassify, resetRole, refresh, roleBusyId } = useDoc();
  const busy = roleBusyId === field.id;

  return (
    <div className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border-hair)] bg-[var(--surface-2)] p-2.5">
      <div className="flex items-center gap-2">
        <SectionLabel>Content role</SectionLabel>
        {busy ? <Loader2 size={13} className="animate-spin text-[var(--faint)]" /> : <RoleBadge field={field} />}
        {field.roleOverridden && !busy && (
          <Badge tone="warn" className="ml-auto">Overridden</Badge>
        )}
      </div>

      <Select
        value={field.role ?? "manual_review"}
        onChange={(v) => void reclassify(field.id, { content_role: v as (typeof CONTENT_ROLES)[number] })}
      >
        {CONTENT_ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_META[r].label}</option>
        ))}
      </Select>

      {field.requiresReview && (field.reviewReasons?.length ?? 0) > 0 && (
        <div className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[#f0dcae] bg-[#fdf3e2] p-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#b4791f]">Needs review</div>
          {field.reviewReasons!.map((r, i) => (
            <div key={i} className="text-[12px] text-[#8a6316]">• {r}</div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="subtle" size="sm" disabled={busy} onClick={() => void refresh()}>
          <Undo2 size={13} /> Undo
        </Button>
        {field.roleOverridden && (
          <Button variant="subtle" size="sm" disabled={busy} onClick={() => void resetRole(field.id)}>
            <RotateCcw size={13} /> Reset to detected
            {field.detectedRole ? ` (${ROLE_META[field.detectedRole].label})` : ""}
          </Button>
        )}
        <Button
          variant="subtle"
          size="sm"
          disabled={busy}
          title="Preserve as artwork — remove from editable fields"
          onClick={() => void reclassify(field.id, { protected: true, editable: false })}
        >
          <ShieldCheck size={13} /> Restore original artwork
        </Button>
      </div>
    </div>
  );
}

/** Compact font-readiness indicator shown under a text block's Font field. */
function FontIndicator({ field }: { field: Field }) {
  const { setInspectorTab } = useDoc();
  if (field.fontStatus === "satisfied") {
    return (
      <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2b8a3e]">
        <CheckCircle2 size={12} /> Font ready
      </span>
    );
  }
  const invalid = field.fontStatus === "invalid";
  const color = invalid ? "#d23b3b" : "#b4791f";
  return (
    <button
      onClick={() => setInspectorTab("fonts")}
      title={(field.fontReasons ?? []).join(" · ") || undefined}
      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
      style={{ color }}
    >
      <AlertTriangle size={12} /> {invalid ? "Font invalid" : "Font missing"} — resolve
    </button>
  );
}

/** Collapsible numeric X / Y / W / H panel (inches), bound to the block rect in points. */
function SizePositionPanel({ field, pageW, pageH, onApply }: { field: Field; pageW: number; pageH: number; onApply: (r: Rect) => void }) {
  const [open, setOpen] = useState(false);
  const r = field.rectPt;
  const commit = (axis: "x" | "y" | "w" | "h", inches: number) => {
    if (!r || Number.isNaN(inches)) return;
    const next: Rect = { ...r, [axis]: inToPt(inches) };
    onApply(clampRect(next, pageW, pageH));
  };
  const cell = (label: string, axis: "x" | "y" | "w" | "h") => (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">{label} (in)</span>
      <Input
        type="number"
        step="0.01"
        defaultValue={r ? ptToIn(r[axis]).toFixed(2) : ""}
        key={`${axis}-${r ? r[axis].toFixed(3) : "x"}`}
        disabled={!r}
        onBlur={(e) => commit(axis, Number(e.target.value))}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="text-right"
      />
    </label>
  );
  return (
    <div className="border-t border-[var(--border-hair)]">
      <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-2 h-9 pointer-coarse:h-11 px-1 w-full text-[var(--muted)]">
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />} <span className="font-semibold">Size and position</span>
      </button>
      {open && (
        <div className="grid grid-cols-1 @min-[240px]:grid-cols-2 gap-2 pb-2">
          {cell("X", "x")}{cell("Y", "y")}{cell("W", "w")}{cell("H", "h")}
        </div>
      )}
    </div>
  );
}

/** Parse the field's CSS color (rgb(...) or #hex) to a #rrggbb hex for <input type="color">. */
function cssToHex(css?: string): string {
  if (!css) return "#1f2937";
  if (css.startsWith("#")) return css.length === 7 ? css : "#1f2937";
  const m = css.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return "#1f2937";
  const h = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
  return `#${h(m[1])}${h(m[2])}${h(m[3])}`;
}
const hexToRgb01 = (hex: string): number[] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Two buttons resolving a possible-shadow suggestion held by `parentId`. */
function ShadowReviewButtons({ parentId }: { parentId: string }) {
  const { resolveShadow, roleBusyId } = useDoc();
  const busy = roleBusyId === parentId;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button variant="primary" size="sm" disabled={busy} onClick={() => void resolveShadow(parentId, "attach")}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Blend size={13} />} Use as shadow
      </Button>
      <Button variant="subtle" size="sm" disabled={busy} onClick={() => void resolveShadow(parentId, "dismiss")}>
        Keep as artwork
      </Button>
    </div>
  );
}

/** A number input (pt) committed on blur / Enter, like the size-and-position cells. */
function PtInput({ value, onCommit, title, step = 0.25, min, max }: {
  value: number; onCommit: (v: number) => void; title: string; step?: number; min?: number; max?: number;
}) {
  return (
    <Input
      type="number"
      step={step}
      min={min}
      max={max}
      title={title}
      defaultValue={value}
      key={`${title}-${value}`}
      onBlur={(e) => { const v = Number(e.target.value); if (e.target.value !== "" && !Number.isNaN(v) && v !== value) onCommit(v); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="text-right"
    />
  );
}

/** Where a shadow's values came from, for the Shadow section header (null for a manual shadow). */
function shadowSourceLabel(sh: TextShadow): string | null {
  if (sh.source_detail === "illustrator") return "From artwork (Illustrator effect)";
  if (sh.source_detail === "measured") return "From artwork (measured)";
  if (sh.source_detail === "ops") return "From OnPrintShop block";
  return sh.source === "detected" ? "Detected from artwork" : null;
}

/** Compass name of where the light comes from, for the dial's screen-reader text. */
function lightFrom(angle: number): string {
  const names = ["right", "top-right", "top", "top-left", "left", "bottom-left", "bottom", "bottom-right"];
  return names[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}

/**
 * Small circular light-angle dial (Adobe convention: 0° = light from the right, counter-clockwise, so
 * 135° is light from the top-left). The line points at the light; the shadow falls the other way.
 * Drag to turn (Shift snaps to 15°), arrow keys step 1° (Shift: 15°).
 */
function AngleDial({ angle, onTurn, onRelease }: {
  angle: number; onTurn: (a: number) => void; onRelease: () => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const norm = (a: number) => ((Math.round(a) % 360) + 360) % 360;
  const at = (e: RPointerEvent, snap: boolean): number | null => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return null;
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = (r.top + r.height / 2) - e.clientY;
    if (dx === 0 && dy === 0) return null;
    const a = (Math.atan2(dy, dx) * 180) / Math.PI;
    return norm(snap ? Math.round(a / 15) * 15 : a);
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    capturePointer(e.currentTarget, e.pointerId);
    dragging.current = true;
    const a = at(e, e.shiftKey);
    if (a != null) onTurn(a);
  };
  const moveTo = (e: RPointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    const a = at(e, e.shiftKey);
    if (a != null) onTurn(a);
  };
  const up = (e: RPointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    onRelease();
  };
  const key = (e: RKeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 15 : 1;
    const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? step : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -step : 0;
    if (!d) return;
    // Keep the arrow keys for the dial: without this the canvas's window-level nudge also moves the block.
    e.preventDefault();
    e.stopPropagation();
    onTurn(norm(angle + d));
  };
  const C = 18;
  const R = 15;
  const t = (angle * Math.PI) / 180;
  const lx = C + R * Math.cos(t);
  const ly = C - R * Math.sin(t);
  return (
    <svg
      ref={ref}
      width={C * 2}
      height={C * 2}
      viewBox={`0 0 ${C * 2} ${C * 2}`}
      role="slider"
      tabIndex={0}
      aria-label="Shadow light angle"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(angle)}
      aria-valuetext={`${Math.round(angle)}°, light from the ${lightFrom(angle)}`}
      onPointerDown={down}
      onPointerMove={moveTo}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={() => { if (dragging.current) { dragging.current = false; onRelease(); } }}
      onKeyDown={key}
      onKeyUp={(e) => { if (e.key.startsWith("Arrow")) { e.stopPropagation(); onRelease(); } }}
      className="shrink-0 cursor-pointer touch-none rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <circle cx={C} cy={C} r={C - 1} fill="#fff" stroke="var(--border)" />
      <line x1={C} y1={C} x2={lx} y2={ly} stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" />
      <circle cx={C} cy={C} r={2} fill="var(--accent)" />
      <circle cx={lx} cy={ly} r={3} fill="var(--accent)" />
    </svg>
  );
}

/** Takes the exact shadows from the .ai file a PDF was made from (a PDF often lost them on saving). */
function MatchShadowsFromAi() {
  const { matchShadows, matchingShadows, shadowMatchNote } = useDoc();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={fileRef} type="file" accept=".ai" className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so the same file can be picked again
          if (file) void matchShadows(file);
        }}
      />
      <Button
        className="self-start" variant="subtle" size="sm" disabled={matchingShadows}
        title="Copy the exact shadow settings from the Illustrator file this PDF was made from"
        onClick={() => fileRef.current?.click()}
      >
        {matchingShadows ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Match shadows from .ai
      </Button>
      <div role="status" className={cn("text-[11px] leading-snug", shadowMatchNote?.ok ? "text-[var(--muted)]" : "text-[#8a6316]")}>
        {matchingShadows ? "Reading the Illustrator file…" : shadowMatchNote?.text}
      </div>
    </div>
  );
}

/** Shadow controls for a text block, the possible-shadow review, and the batch apply. */
function ShadowSection({ field }: { field: Field }) {
  const { doc, applyShadow, lastShadow, selectedIds, updateField, commitGeometry } = useDoc();
  const [draftOpacity, setDraftOpacity] = useState<number | null>(null);
  // While the dial turns, the shadow moves live on the canvas; one release = one undo entry.
  const [dialDrag, setDialDrag] = useState<{ before: DetectedBlock[]; angle: number; distance: number } | null>(null);
  // The angle a zero-distance shadow keeps (an offset of 0,0 has no direction of its own).
  const [restAngle, setRestAngle] = useState(DEFAULT_SHADOW_ANGLE);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const block = doc?.blocks.find((b) => b.id === field.id);
  if (!doc || !block) return null;
  const box = "flex flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border-hair)] bg-[var(--surface-2)] p-2.5";

  // The selected block is itself the suggested shadow copy: review it against its parent.
  if (block.shadow_of && block.requires_review && (block.review_reasons ?? []).includes("possible_shadow")) {
    const parent = doc.blocks.find((b) => b.id === block.shadow_of);
    return (
      <div className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-[#f0dcae] bg-[#fdf3e2] p-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#b4791f]">Possible shadow</div>
        <div className="text-[12px] text-[#8a6316]">
          This looks like a shadow of <span style={{ fontFamily: "var(--mono)" }}>{parent?.name ?? "another block"}</span>.
          Use it as that block's shadow (the copy is erased), or keep it as artwork.
        </div>
        {parent ? <ShadowReviewButtons parentId={parent.id} /> : null}
      </div>
    );
  }

  if (field.kind === "image" || !shadowable(block)) return null;

  const sh = block.shadow ?? null;
  const multi = doc.blocks.filter((b) => selectedIds.includes(b.id) && shadowable(b));
  const batch = multi.length >= 2 ? (
    <Button
      variant="subtle"
      size="sm"
      onClick={() => applyShadow(
        multi.map((b) => b.id),
        sh?.enabled ? { ...sh, blur: sh.blur ?? 0 } : { ...lastShadow, enabled: true },
      )}
    >
      <Blend size={13} /> Apply shadow to {multi.length} selected
    </Button>
  ) : null;

  if (sh && hasShadowSuggestion(block, doc.blocks)) {
    const pxPerPt = 2;
    return (
      <div className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-[#f0dcae] bg-[#fdf3e2] p-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#b4791f]">Possible shadow found</div>
        <div className="rounded-[var(--radius-control)] bg-white border border-[var(--border-soft)] px-2 py-1.5 truncate text-[15px] font-semibold"
          style={{
            color: field.color ?? "#1f2937",
            textShadow: `${sh.offset_x * pxPerPt}px ${sh.offset_y * pxPerPt}px ${cssBlurRadius(sh.blur) * pxPerPt}px ${colorToRgba(sh.color, sh.opacity)}`,
          }}
        >{field.value || field.name}</div>
        <div className="text-[12px] text-[#8a6316]">
          A copy of this text sits just behind it ({Math.round(sh.confidence * 100)}% likely a shadow).
        </div>
        <ShadowReviewButtons parentId={block.id} />
        {batch}
      </div>
    );
  }

  const enabled = !!sh?.enabled;
  const set = (patch: Partial<TextShadow>) => {
    const base: TextShadow = sh ?? { ...lastShadow };
    applyShadow([block.id], { ...base, ...patch });
  };
  const hex = cssToHex(field.shadow?.color);
  const opacity = draftOpacity ?? sh?.opacity ?? lastShadow.opacity;
  const commitOpacity = () => {
    if (draftOpacity != null && sh && draftOpacity !== sh.opacity) set({ opacity: draftOpacity });
    setDraftOpacity(null);
  };
  // Angle / distance are a view of the stored offsets (geometry.shadowAngleDistance), never stored.
  const polar = sh ? shadowAngleDistance(sh.offset_x, sh.offset_y, restAngle) : { angle: restAngle, distance: 0 };
  const angle = dialDrag?.angle ?? polar.angle;
  // Unrounded distance, so turning the angle never coarsens a measured offset.
  const exactDistance = sh ? Math.hypot(sh.offset_x, sh.offset_y) : 0;
  const setPolar = (a: number, d: number) => {
    setRestAngle(a);
    const { dx, dy } = shadowOffset(a, d);
    if (sh && (dx !== sh.offset_x || dy !== sh.offset_y)) set({ offset_x: dx, offset_y: dy });
  };
  const turnDial = (a: number) => {
    setRestAngle(a);
    if (!sh || polar.distance === 0) return; // no offset to turn; the angle is kept for the next distance
    // Hold the distance from the press so rounding the offsets on every move can't make it creep.
    const distance = dialDrag?.distance ?? exactDistance;
    setDialDrag({ before: dialDrag?.before ?? doc.blocks, angle: a, distance });
    const { dx, dy } = shadowOffset(a, distance);
    updateField(block.id, { shadow: { ...sh, offset_x: dx, offset_y: dy } });
  };
  const releaseDial = () => {
    if (dialDrag) commitGeometry(dialDrag.before);
    setDialDrag(null);
  };
  const sourceLabel = sh ? shadowSourceLabel(sh) : null;
  // An OnPrintShop block can store a shadow without an offset: it prints exactly under its text.
  const noOffset = sh?.source_detail === "ops" && !sh.offset_x && !sh.offset_y;
  const warning = `Shadow opacity on "${block.name}" is approximate over a non-uniform background`;
  const hasWarning = (doc.warnings ?? []).includes(warning);

  return (
    <div className={box}>
      <div className="flex items-center gap-2">
        <SectionLabel>Shadow</SectionLabel>
        {sourceLabel ? <Badge tone="accent">{sourceLabel}</Badge> : null}
        <Toggle
          label="Text shadow"
          className="ml-auto"
          on={enabled}
          onChange={(v) => (sh ? set({ enabled: v }) : applyShadow([block.id], { ...lastShadow, enabled: true }))}
        />
      </div>
      {enabled && noOffset ? (
        <div className="flex items-start gap-1.5 rounded-[var(--radius-control)] border border-[#f0dcae] bg-[#fdf3e2] p-2 text-[12px] text-[#8a6316]">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          This shadow has no offset, so it is hidden behind the text. Set a distance
          {doc.kind === "pdf" ? " or match it from the .ai file" : ""}.
        </div>
      ) : null}
      {enabled && sh ? (
        <>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={hex}
              onChange={(e) => set({ color: { space: "rgb", values: hexToRgb01(e.target.value) } })}
              className="h-8 w-10 pointer-coarse:h-11 pointer-coarse:w-12 rounded-[var(--radius-control)] border border-[var(--border)] bg-white p-0.5"
              title="Shadow color (RGB)"
            />
            <Input
              value={hex}
              onChange={(e) => { const v = e.target.value; if (/^#[0-9a-fA-F]{6}$/.test(v)) set({ color: { space: "rgb", values: hexToRgb01(v) } }); }}
              className="w-28 min-w-0 flex-1 max-w-28"
              style={{ fontFamily: "var(--mono)" }}
            />
          </div>
          <div className="flex items-end gap-2">
            <AngleDial angle={angle} onTurn={turnDial} onRelease={releaseDial} />
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">Angle (°)</span>
              <PtInput
                title="Light angle"
                step={1}
                min={0}
                max={359}
                value={angle}
                onCommit={(v) => setPolar(((Math.round(v * 10) / 10 % 360) + 360) % 360, exactDistance)}
              />
            </label>
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">Distance (pt)</span>
              <PtInput title="Distance" step={0.1} min={0} value={polar.distance} onCommit={(v) => setPolar(angle, Math.max(0, v))} />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">Blur (pt)</span>
            <PtInput title="Blur" step={0.1} min={0} value={sh.blur ?? 0} onCommit={(v) => set({ blur: Math.max(0, v) })} />
            <span className="text-[11px] text-[var(--faint)]">Blur shows in the editor; OnPrintShop prints the shadow sharp.</span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex items-center text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">
              Opacity <span className="ml-auto tabular-nums normal-case">{Math.round(opacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={opacity}
              onChange={(e) => setDraftOpacity(Number(e.target.value))}
              onPointerUp={commitOpacity}
              onKeyUp={commitOpacity}
              onBlur={commitOpacity}
              className="w-full accent-[var(--accent)]"
            />
          </label>
          <div className="text-[11px] text-[var(--faint)] leading-snug">
            The printed shadow is one solid color mixed with the background behind it, so its opacity is
            approximate — over photos or gradients it will not vary like this preview.
          </div>
          <div className="border-t border-[var(--border-hair)]">
            <button onClick={() => setAdvancedOpen((v) => !v)} className="flex items-center gap-2 h-8 pointer-coarse:h-11 px-1 w-full text-[var(--muted)]">
              {advancedOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />} <span className="font-semibold text-[12px]">Advanced</span>
            </button>
            {advancedOpen && (
              <div className="grid grid-cols-1 @min-[240px]:grid-cols-2 gap-2 pb-1">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">X offset (pt)</span>
                  <PtInput title="X offset" value={sh.offset_x} onCommit={(v) => set({ offset_x: v })} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)]">Y offset (pt)</span>
                  <PtInput title="Y offset" value={sh.offset_y} onCommit={(v) => set({ offset_y: v })} />
                </label>
              </div>
            )}
          </div>
          {hasWarning ? (
            <div className="flex items-start gap-1.5 rounded-[var(--radius-control)] border border-[#f0dcae] bg-[#fdf3e2] p-2 text-[12px] text-[#8a6316]">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {warning}
            </div>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-1.5">
        {sh ? (
          <Button variant="subtle" size="sm" onClick={() => applyShadow([block.id], null)}>
            <Trash size={12} /> Remove
          </Button>
        ) : null}
        {batch}
      </div>
      {doc.kind === "pdf" && doc.origin !== "scratch" ? <MatchShadowsFromAi /> : null}
    </div>
  );
}

function FieldTab({ field }: { field: Field }) {
  const { doc, updateField, applyFieldEdit, safeMarginIn, save, duplicateBlock, deleteBlocks } = useDoc();
  const live = !!doc;
  const colorHex = cssToHex(field.color);
  const setColor = (hex: string) =>
    applyFieldEdit(field.id, { color: { space: "rgb", values: hexToRgb01(hex) } });
  const whenLong = (field as Field & { fitting?: "asis" | "cutoff" | "shrink" }).fitting ?? "asis";
  const align = field.align ?? "left";
  const isPicture = !!field.pictureBox;
  const lowConf = !isPicture && field.confidence != null && field.confidence < 0.7;
  const pageBox = doc?.pages[field.page ?? 0];
  const pageW = pageBox?.width_pt || 0;
  const pageH = pageBox?.height_pt || 0;
  const place = (mode: PlaceMode) => {
    if (!field.rectPt || !pageW || !pageH) return;
    applyFieldEdit(field.id, { rect: placeRect(field.rectPt, pageW, pageH, safeMarginIn, mode, trimRectPt(pageBox)) });
  };

  return (
    <div className="flex flex-col gap-4 p-3">
      {live && (field.issues > 0 || lowConf) ? (
        <div className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[#f3c6c3] bg-[#fdeceb] p-2.5">
          {lowConf ? (
            <div className="flex items-center gap-2 text-[12px] text-[var(--danger)]">
              <Badge tone="danger">{Math.round((field.confidence ?? 0) * 100)}% confidence</Badge>
              Review this block — detected with low confidence.
            </div>
          ) : null}
          {(field.issueList ?? []).map((m, i) => (
            <div key={i} className="text-[12px] text-[var(--danger)]">• {issueText(m)}</div>
          ))}
        </div>
      ) : null}
      {isPicture ? (
        <div className="rounded-[var(--radius-card)] border border-[#c9d8f6] bg-[#eaf0fc] p-2.5 text-[12px] leading-snug text-[#2f5fd0]">
          {field.exported
            ? "Customers can replace this picture. The original is taken out of the artwork."
            : "This picture is part of the artwork. Switch on \"Export this block to OPS\" if customers may replace it."}
        </div>
      ) : null}
      {live && field.role ? <RoleSection field={field} /> : null}
      <label className="flex items-center gap-2 text-[12.5px] font-semibold">
        <Checkbox
          checked={field.exported}
          title="Export to OPS"
          onChange={(v) => live && applyFieldEdit(field.id, { exported: v })}
        /> Export this block to OPS
      </label>

      <div className="flex items-center gap-1">
        <IconButton title="Duplicate block" disabled={!live} onClick={() => live && duplicateBlock(field.id)}><Copy size={15} /></IconButton>
        <IconButton title="Delete block" className="ml-auto text-[var(--danger)]" disabled={!live} onClick={() => live && deleteBlocks([field.id])}><Trash2 size={15} /></IconButton>
      </div>

      {field.kind !== "image" && (
        <Labeled label="Text color">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={colorHex}
              disabled={!live}
              onChange={(e) => live && setColor(e.target.value)}
              className="h-8 w-10 pointer-coarse:h-11 pointer-coarse:w-12 rounded-[var(--radius-control)] border border-[var(--border)] bg-white p-0.5 disabled:opacity-40"
              title="Text color (RGB)"
            />
            <Input
              value={colorHex}
              onChange={(e) => { const v = e.target.value; if (/^#[0-9a-fA-F]{6}$/.test(v)) setColor(v); }}
              className="w-28 min-w-0 flex-1 max-w-28"
              style={{ fontFamily: "var(--mono)" }}
            />
          </div>
        </Labeled>
      )}

      <Labeled label="OnPrintShop name" hint="Letters, numbers, and underscores only.">
        {live ? (
          <Input value={field.name} onChange={(e) => updateField(field.id, { name: e.target.value })} style={{ fontFamily: "var(--mono)" }} />
        ) : (
          <Input defaultValue={field.name} style={{ fontFamily: "var(--mono)" }} />
        )}
      </Labeled>

      <Labeled label="Preset">
        <Select value="none">
          <option value="none">None</option>
          {PRESET_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </optgroup>
          ))}
        </Select>
        <div className="flex items-center gap-2 mt-1">
          <Button variant="subtle" size="sm"><Bookmark size={13} /> Use the name</Button>
          <Button variant="subtle" size="sm"><Save size={13} /> Save as preset</Button>
        </div>
      </Labeled>

      <div className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--border-hair)] bg-[var(--surface-2)] p-2.5">
        <div className="flex items-center gap-2">
          <SectionLabel>Saved presets</SectionLabel>
          <span className="text-[11px] text-[var(--faint)]">1</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full bg-white border border-[var(--border-soft)] text-[12px] max-w-full" style={{ fontFamily: "var(--mono)" }}>
            Addressmy2 <Trash size={11} className="text-[var(--faint)]" />
          </span>
          <Button variant="ghost" size="sm"><Upload size={12} /> Import OPS Keys</Button>
        </div>
      </div>

      <Labeled label="Kind">
        <Select value={field.kind}>
          <option value="textline">Text line</option>
          <option value="textflow">Textflow · paragraph</option>
          <option value="image">Picture</option>
        </Select>
      </Labeled>

      <Labeled label="Default value">
        {live ? (
          <Input value={field.value} onChange={(e) => updateField(field.id, { text: e.target.value })} />
        ) : (
          <Input defaultValue={field.value} />
        )}
      </Labeled>

      <Labeled label="When long">
        <SegmentedControl
          value={whenLong}
          onChange={(v) => live && applyFieldEdit(field.id, { fitting: v })}
          options={[
            { value: "asis", label: "As is", title: "Keep font size" },
            { value: "cutoff", label: "Cut off", title: "Hide overflow" },
            { value: "shrink", label: "Shrink to fit" },
          ]}
        />
      </Labeled>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Labeled label="Font">
          <Input value={field.font ?? "—"} readOnly style={{ fontFamily: "var(--mono)" }} />
          {live && field.kind !== "image" && field.fontStatus ? <FontIndicator field={field} /> : null}
        </Labeled>
        <Labeled label="Size">
          {live ? (
            <Input
              value={field.size ?? ""}
              type="number"
              className="w-20 text-right"
              onChange={(e) => updateField(field.id, { size: e.target.value === "" ? null : Number(e.target.value) })}
              onBlur={() => void save()}
            />
          ) : (
            <Input defaultValue="15.0001" type="number" className="w-20 text-right" />
          )}
        </Labeled>
      </div>

      {live ? <ShadowSection key={field.id} field={field} /> : null}

      <Labeled label="Align">
        <SegmentedControl
          value={align}
          onChange={(v) => live && applyFieldEdit(field.id, { align: v })}
          options={[
            { value: "left", label: <AlignLeft size={15} />, title: "Align left" },
            { value: "center", label: <AlignCenter size={15} />, title: "Align center" },
            { value: "right", label: <AlignRight size={15} />, title: "Align right" },
            { value: "justify", label: <AlignJustify size={15} />, title: "Justify" },
          ]}
        />
      </Labeled>

      <Labeled label="Place">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="subtle" size="sm" disabled={!live || !field.rectPt} onClick={() => place("fill")}>Fill safe area</Button>
          <Button variant="subtle" size="sm" disabled={!live || !field.rectPt} onClick={() => place("left")}>To safe left</Button>
          <Button variant="subtle" size="sm" disabled={!live || !field.rectPt} onClick={() => place("right")}>To safe right</Button>
          <Button variant="subtle" size="sm" disabled={!live || !field.rectPt} onClick={() => place("fullWidth")}>Full safe width</Button>
        </div>
      </Labeled>

      {live ? (
        <SizePositionPanel field={field} pageW={pageW} pageH={pageH} onApply={(r) => applyFieldEdit(field.id, { rect: r })} />
      ) : (
        <button className="flex items-center gap-2 h-9 px-1 border-t border-[var(--border-hair)] text-[var(--muted)]">
          <ChevronDown size={16} /> <span className="font-semibold">Size and position</span>
        </button>
      )}
    </div>
  );
}

function PlaceholderTab({ icon: Icon, title, text }: { icon: typeof Eye; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-center p-8 text-[var(--muted)] h-full">
      <Icon size={28} className="text-[var(--faint)]" />
      <div className="font-semibold">{title}</div>
      <div className="text-[12px] text-[var(--faint)] max-w-[220px]">{text}</div>
    </div>
  );
}

export function Inspector({ field }: { field: Field | null }) {
  const { doc, inspectorTab, setInspectorTab: setTab, fontsBlocking } = useDoc();
  // A scratch document has no baked artwork to clean, so it has no Clean-up tab.
  const scratch = doc?.origin === "scratch";
  const tab = scratch && inspectorTab === "cleanup" ? "field" : inspectorTab;
  const tabs = ([
    { id: "field", label: "Field" },
    { id: "cleanup", label: "Clean up" },
    { id: "preview", label: "Preview" },
    { id: "fonts", label: "Fonts" },
  ] as const).filter((t) => !(scratch && t.id === "cleanup"));

  return (
    // Fills whatever holds it (docked rail, tablet drawer or phone sheet); `@container` lets the
    // two-column field grids drop to one column when that space is narrow.
    <aside className="@container w-full h-full min-w-0 bg-white border-l border-[var(--border)] flex flex-col">
      <div className="flex items-center min-h-10 px-2 border-b border-[var(--border-hair)] gap-1 overflow-x-auto" role="tablist" aria-label="Inspector">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "relative h-8 pointer-coarse:h-11 px-3 shrink-0 text-[12.5px] font-semibold rounded-[var(--radius-control)] transition-colors",
              tab === t.id ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-black/5",
            )}
          >
            {t.label}
            {t.id === "fonts" && fontsBlocking.length > 0 && (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />
            )}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === "fonts" ? (
          <FontsTab />
        ) : !field ? (
          <PlaceholderTab icon={Eye} title="Pick a field" text="Select a block on the artwork or in the Fields list to edit its properties." />
        ) : tab === "field" ? (
          <FieldTab field={field} />
        ) : tab === "cleanup" ? (
          <PlaceholderTab icon={Wand2} title="Clean up" text="Trim stray whitespace, fix casing and normalize the source value before export." />
        ) : (
          <PlaceholderTab icon={Eye} title="Preview" text="See how this block renders with sample data across the OnPrintShop sizes." />
        )}
      </div>
    </aside>
  );
}
