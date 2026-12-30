// Center canvas: toolbar, artwork stage (live preview or mock), editable field
// overlays (drag to move, handles to resize), floating field toolbar, safe-area
// guide, page tabs + legend. Geometry edits go through the store (updateField
// during a gesture, commitGeometry on release) and are validated with clampRect.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ChangeEvent } from "react";
import {
  Eye, SquareDashed, Scissors, Minus, Plus, Maximize2, Columns2, Square,
  Type as TypeIcon, AlignLeft, AlignCenter, AlignRight, Expand, Lock, Upload,
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, SquarePlus,
  AlertTriangle, Undo2, Redo2, Loader2, Blend,
} from "lucide-react";
import { IconButton, Select, cn } from "./ui";
import { FIELDS, CARD, type Field } from "./mock";
import { ROLE_LEGEND, isLockedRole, shadowLayerIds } from "./roles";
import { useDoc, hasShadowSuggestion } from "./store";
import { API_BASE, type PreviewVariant, type Rect, type DetectedBlock, type PageBox } from "./api";
import { clampRect, safeRect, placeRect, trimRectPt, bleedPt, cssBlurRadius, PT_PER_IN, MIN_DIM_PT } from "./geometry";
import { StartChoices } from "./newdoc";

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const SAFE_OPTIONS: { value: string; label: string; margin: number | null }[] = [
  { value: "off", label: "Safe: Off", margin: null },
  { value: "0.125", label: 'Safe: 0.125"', margin: 0.125 },
  { value: "0.25", label: 'Safe: 0.25"', margin: 0.25 },
  { value: "0.375", label: 'Safe: 0.375"', margin: 0.375 },
];

function CanvasToolbar() {
  const {
    zoom, setZoom, showOverlays, setShowOverlays, previewVariant, setPreviewVariant,
    safeMarginIn, setSafeMarginIn, pageView, setPageView, undo, redo, canUndo, canRedo, doc, addBlock,
    phase, fontLibrary, setInspectorTab,
  } = useDoc();
  const live = !!doc;
  const safeValue = safeMarginIn == null ? "off" : String(safeMarginIn);
  const scratch = doc?.origin === "scratch" && phase === "ready";
  const firstBlockHint = scratch && doc.blocks.length === 0;
  const noLibraryFont = scratch && !fontLibrary.some((f) => f.valid !== false);

  return (
    <div className="flex flex-wrap items-center justify-center gap-1 min-h-9 py-1 px-2 max-w-full bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-card)]">
      <IconButton title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></IconButton>
      <IconButton title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}><Redo2 size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Toggle block overlays" active={showOverlays} onClick={() => setShowOverlays(!showOverlays)}><Eye size={16} /></IconButton>
      <IconButton
        title="Cleaned-artwork preview"
        active={previewVariant === "cleaned"}
        disabled={!live}
        onClick={() => setPreviewVariant(previewVariant === "cleaned" ? "original" : "cleaned")}
      ><Scissors size={16} /></IconButton>
      <IconButton
        title="Personalized preview"
        active={previewVariant === "personalized"}
        disabled={!live}
        onClick={() => setPreviewVariant(previewVariant === "personalized" ? "original" : "personalized")}
      ><SquareDashed size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <Select
        value={safeValue}
        className="w-28"
        onChange={(v) => setSafeMarginIn(SAFE_OPTIONS.find((o) => o.value === v)?.margin ?? null)}
      >
        {SAFE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Zoom out" onClick={() => setZoom(Math.max(ZOOM_MIN, Math.round((zoom - 0.25) * 100) / 100))}><Minus size={16} /></IconButton>
      <button
        onClick={() => setZoom(1)}
        className="h-7 px-2 rounded-[var(--radius-control)] text-[12px] font-semibold text-[var(--muted)] hover:bg-black/5 tabular-nums"
      >{Math.round(zoom * 100)}%</button>
      <IconButton title="Zoom in" onClick={() => setZoom(Math.min(ZOOM_MAX, Math.round((zoom + 0.25) * 100) / 100))}><Plus size={16} /></IconButton>
      <IconButton title="Fit page" onClick={() => setZoom(1)}><Maximize2 size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Single page view" active={pageView === "single"} onClick={() => setPageView("single")}><Square size={15} /></IconButton>
      <IconButton title="Side-by-side page view" active={pageView === "split"} onClick={() => setPageView("split")}><Columns2 size={16} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <button
        onClick={addBlock}
        disabled={!live}
        title="Add a new editable block"
        className={cn(
          "inline-flex items-center gap-1 h-7 px-2 rounded-[var(--radius-control)] text-[12px] font-semibold hover:bg-black/5 disabled:opacity-40",
          firstBlockHint ? "text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)]" : "text-[var(--muted)]",
        )}
      ><SquarePlus size={15} /> Add block</button>
      {firstBlockHint ? (
        <span className="text-[11.5px] font-semibold text-[var(--accent)] px-1 animate-pulse">← Add your first block</span>
      ) : null}
      {noLibraryFont ? (
        <button
          onClick={() => setInspectorTab("fonts")}
          title="New blocks need a library font the export can ship"
          className="inline-flex items-center gap-1 h-7 px-2 text-[11.5px] font-semibold text-[#b4791f] hover:underline"
        ><AlertTriangle size={13} /> Upload a font for new blocks</button>
      ) : null}
    </div>
  );
}

/* Static mock of the Acura business-card artwork (shown only in no-document demo mode). */
function CardArtwork() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0" style={{ background: "linear-gradient(105deg,#e9eef7 0%,#f4f6fb 38%,#fbf2f2 70%,#f7eaea 100%)" }} />
      <div className="absolute left-0 top-0 h-[55%] w-[46%] opacity-20" style={{ background: "repeating-linear-gradient(#c62b2b 0 10px,#fff 10px 20px)" }} />
      <div className="absolute left-0 top-0 h-[30%] w-[26%] bg-[#1b3b8b] opacity-25" />
      <div className="absolute left-[35%] top-[14%] right-[11%] text-[#b01f24] font-extrabold tracking-tight leading-none" style={{ fontSize: "clamp(14px,2.4vw,30px)" }}>FIRST CLASS MOTORS</div>
      <div className="absolute left-[35%] top-[25%] right-[11%] text-[#b01f24] font-semibold" style={{ fontSize: "clamp(8px,1.1vw,13px)" }}>100 Main Street • Columbia, KY 42728</div>
      <div className="absolute left-[30%] top-[40%] text-[#333] font-black tracking-widest" style={{ fontSize: "clamp(12px,1.8vw,22px)" }}>ACURA</div>
      <div className="absolute left-[63%] top-[50%] text-[#2a2a2a] font-bold" style={{ fontSize: "clamp(9px,1.3vw,16px)" }}>Name Here</div>
      <div className="absolute left-[63%] top-[59%] text-[#555] italic" style={{ fontSize: "clamp(8px,1vw,12px)" }}>Title Here</div>
      <div className="absolute left-[7%] top-[64%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>P: 123 456 7890</div>
      <div className="absolute left-[7%] top-[72%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>F: 123 456 7895</div>
      <div className="absolute left-[7%] top-[80%] text-[#2a2a2a] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>C: 000 000 0000</div>
      <div className="absolute left-[55%] top-[72%] text-[#1b3b8b] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>www.firstclasscolor.com</div>
      <div className="absolute left-[55%] top-[80%] text-[#1b3b8b] font-semibold" style={{ fontSize: "clamp(8px,1vw,12px)" }}>name@firstclasscolor.com</div>
    </div>
  );
}

function FloatingFieldToolbar({ field, pageW, pageH, trim }: { field: Field; pageW: number; pageH: number; trim: Rect }) {
  const { doc, applyFieldEdit, safeMarginIn, fontLibrary, fontRequirements, uploadLibraryFont, fontBusy, applyShadow, lastShadow } = useDoc();
  const block = doc?.blocks.find((b) => b.id === field.id);
  const shadowOn = !!block?.shadow?.enabled;
  // On/off with the last-used settings: off keeps the block's settings (enabled=false) for the next on.
  const toggleShadow = () => {
    if (!block) return;
    if (shadowOn && block.shadow) applyShadow([block.id], { ...block.shadow, enabled: false });
    else if (block.shadow && doc && !hasShadowSuggestion(block, doc.blocks)) applyShadow([block.id], { ...block.shadow, enabled: true });
    else applyShadow([block.id], { ...lastShadow, enabled: true });
  };
  const fontFileRef = useRef<HTMLInputElement>(null);
  const onFontFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const asset = await uploadLibraryFont(file);
    if (asset) applyFieldEdit(field.id, { font: asset.postscript_name });
  };
  const size = field.size ?? 15;
  const align = field.align ?? "left";
  const current = field.font ?? "";
  // Fonts the user can switch this block to: its current font, the fonts already in this
  // document, and the stored font library (deduped, current first).
  const fontOptions = Array.from(new Set(
    [current, ...fontRequirements.map((r) => r.display_name), ...fontLibrary.map((f) => f.postscript_name)]
      .filter((n): n is string => !!n),
  ));
  const cycleAlign = () => {
    const order = ["left", "center", "right", "justify"] as const;
    const next = order[(order.indexOf(align as (typeof order)[number]) + 1) % order.length];
    applyFieldEdit(field.id, { align: next });
  };
  const bump = (delta: number) => applyFieldEdit(field.id, { size: Math.max(1, Math.round((size + delta) * 10) / 10) });
  const expandToSafe = () => {
    if (!field.rectPt) return;
    applyFieldEdit(field.id, { rect: placeRect(field.rectPt, pageW, pageH, safeMarginIn, "fill", trim) });
  };
  return (
    <div
      // Stop the press from reaching the overlay's drag `begin` (preventDefault + pointer capture there
      // would otherwise swallow this control's click, so the font/size/align buttons never fired).
      // Rendered by PageCard, anchored in the reserved band above the page (like the multi-align bar),
      // so it never overlaps the editor blocks or artwork.
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute -top-11 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 h-9 px-1.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-float)] whitespace-nowrap"
    >
      <div className="flex items-center gap-1 pl-1" title="Font">
        <TypeIcon size={13} className="text-[var(--muted)] shrink-0" />
        <Select
          value={current}
          onChange={(v) => applyFieldEdit(field.id, { font: v })}
          className="w-[180px]"
        >
          {current === "" ? <option value="">—</option> : null}
          {fontOptions.map((f) => <option key={f} value={f}>{f}</option>)}
        </Select>
        <input ref={fontFileRef} type="file" accept=".ttf,.otf" className="hidden" onChange={onFontFile} />
        <IconButton
          title="Upload a font file (.ttf/.otf)"
          className="h-6 w-6"
          disabled={fontBusy === "upload"}
          onClick={() => fontFileRef.current?.click()}
        >{fontBusy === "upload" ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}</IconButton>
      </div>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title="Decrease size" className="h-6 w-6" onClick={() => bump(-0.5)}><Minus size={14} /></IconButton>
      <span className="text-[12px] font-semibold tabular-nums px-1">{size.toFixed(1)}</span>
      <IconButton title="Increase size" className="h-6 w-6" onClick={() => bump(0.5)}><Plus size={14} /></IconButton>
      <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />
      <IconButton title={`Align: ${align} (click to cycle)`} className="h-6 w-6" onClick={cycleAlign}><AlignCenter size={15} /></IconButton>
      {field.kind !== "image" ? (
        <IconButton
          title={shadowOn ? "Shadow on (click to turn off)" : "Add shadow (last-used settings)"}
          active={shadowOn}
          className="h-6 w-6"
          onClick={toggleShadow}
        ><Blend size={15} /></IconButton>
      ) : null}
      <IconButton title="Expand to safe area" className="h-6 w-6" onClick={expandToSafe}><Expand size={15} /></IconButton>
    </div>
  );
}

/** Shown above the card when 2+ blocks are selected. "Text" sets the shared OPS text alignment
 *  (no rect change); "Arrange" aligns/distributes the boxes geometrically (no align change).
 *  Both skip locked/protected members. */
function MultiAlignBar({ pageW, pageH }: { pageW: number; pageH: number }) {
  const { doc, selectedIds, applyBatchEdit } = useDoc();
  if (!doc) return null;
  const layers = shadowLayerIds(doc.blocks);
  const ids = new Set(selectedIds.filter((id) => !layers.has(id)));
  const movable = (b: DetectedBlock) => ids.has(b.id) && !isLockedRole(b.content_role) && !b.protected;

  const setTextAlign = (align: DetectedBlock["align"]) =>
    applyBatchEdit((bs) => bs.map((b) => (movable(b) ? { ...b, align } : b)));

  const arrange = (fn: (b: DetectedBlock, sel: DetectedBlock[]) => Rect) =>
    applyBatchEdit((bs) => {
      const sel = bs.filter(movable);
      if (sel.length < 2) return bs;
      return bs.map((b) => (movable(b) ? { ...b, rect: clampRect(fn(b, sel), pageW, pageH) } : b));
    });

  const minX = (s: DetectedBlock[]) => Math.min(...s.map((b) => b.rect.x));
  const maxR = (s: DetectedBlock[]) => Math.max(...s.map((b) => b.rect.x + b.rect.w));
  const minY = (s: DetectedBlock[]) => Math.min(...s.map((b) => b.rect.y));
  const maxB = (s: DetectedBlock[]) => Math.max(...s.map((b) => b.rect.y + b.rect.h));

  const distribute = (axis: "x" | "y") =>
    applyBatchEdit((bs) => {
      const sel = bs.filter(movable).sort((a, b) => a.rect[axis] - b.rect[axis]);
      if (sel.length < 3) return bs;
      const lo = sel[0].rect[axis];
      const hi = sel[sel.length - 1].rect[axis];
      const step = (hi - lo) / (sel.length - 1);
      const pos = new Map(sel.map((b, i) => [b.id, lo + step * i]));
      return bs.map((b) => (pos.has(b.id) ? { ...b, rect: clampRect({ ...b.rect, [axis]: pos.get(b.id)! }, pageW, pageH) } : b));
    });

  const Sep = () => <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />;
  const Lbl = ({ children }: { children: string }) => <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)] px-0.5">{children}</span>;
  return (
    <div
      // Stop the press from bubbling to PageCard's onPointerDown (setSelectedId(null)), which would
      // clear the multi-selection and unmount this bar before the button's click could run.
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute -top-11 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 h-9 px-1.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-float)] whitespace-nowrap"
    >
      <span className="text-[11px] font-semibold text-[var(--muted)] px-1">{selectedIds.length} selected</span>
      <Sep />
      <Lbl>Text</Lbl>
      <IconButton title="Text align left" className="h-6 w-6" onClick={() => setTextAlign("left")}><AlignLeft size={15} /></IconButton>
      <IconButton title="Text align center" className="h-6 w-6" onClick={() => setTextAlign("center")}><AlignCenter size={15} /></IconButton>
      <IconButton title="Text align right" className="h-6 w-6" onClick={() => setTextAlign("right")}><AlignRight size={15} /></IconButton>
      <Sep />
      <Lbl>Arrange</Lbl>
      <IconButton title="Align left edges" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, x: minX(s) }))}><AlignHorizontalJustifyStart size={15} /></IconButton>
      <IconButton title="Align horizontal centers" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, x: (minX(s) + maxR(s)) / 2 - b.rect.w / 2 }))}><AlignHorizontalJustifyCenter size={15} /></IconButton>
      <IconButton title="Align right edges" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, x: maxR(s) - b.rect.w }))}><AlignHorizontalJustifyEnd size={15} /></IconButton>
      <IconButton title="Align top edges" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, y: minY(s) }))}><AlignVerticalJustifyStart size={15} /></IconButton>
      <IconButton title="Align vertical centers" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, y: (minY(s) + maxB(s)) / 2 - b.rect.h / 2 }))}><AlignVerticalJustifyCenter size={15} /></IconButton>
      <IconButton title="Align bottom edges" className="h-6 w-6" onClick={() => arrange((b, s) => ({ ...b.rect, y: maxB(s) - b.rect.h }))}><AlignVerticalJustifyEnd size={15} /></IconButton>
      <IconButton title="Distribute horizontally" className="h-6 w-6" onClick={() => distribute("x")}><AlignHorizontalDistributeCenter size={15} /></IconButton>
      <IconButton title="Distribute vertically" className="h-6 w-6" onClick={() => distribute("y")}><AlignVerticalDistributeCenter size={15} /></IconButton>
    </div>
  );
}

function RoleLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 h-auto px-2.5 py-1.5 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-card)] text-[11px] text-[var(--muted)]">
      {ROLE_LEGEND.map((l) => (
        <span key={l.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: l.color }} />
          {l.label}
        </span>
      ))}
    </div>
  );
}

/** Field default text rendered inside the overlay, honoring size / align / fitting (the "When long" preview). */
function OverlayText({ field, scale }: { field: Field; scale: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shrink, setShrink] = useState(1);
  const fitting = field.fitting ?? "asis";
  const fontPx = Math.max(4, (field.size ?? 12) * scale);
  const align = field.align ?? "left";

  useLayoutEffect(() => {
    if (fitting !== "shrink") { setShrink(1); return; }
    const el = ref.current;
    if (!el) return;
    const avail = el.clientWidth;
    const needed = el.scrollWidth;
    setShrink(needed > avail && needed > 0 ? Math.max(0.2, avail / needed) : 1);
  }, [fitting, field.value, fontPx, align]);

  const origin = align === "right" ? "right center" : align === "center" ? "center" : "left center";
  return (
    <div
      className="absolute inset-0 flex items-center px-0.5 pointer-events-none"
      style={{ justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
               overflow: fitting === "asis" ? "visible" : "hidden" }}
    >
      <div
        ref={ref}
        className="whitespace-nowrap leading-tight"
        style={{
          fontSize: `${fontPx}px`,
          color: field.color ?? "#1f2937",
          textAlign: align,
          // Offsets and blur are pt, scaled to px. Blur is preview only: the PDFlib export prints it sharp.
          textShadow: field.shadow?.enabled
            ? `${field.shadow.offsetX * scale}px ${field.shadow.offsetY * scale}px ${cssBlurRadius(field.shadow.blur) * scale}px ${field.shadow.rgba}`
            : undefined,
          transform: shrink !== 1 ? `scaleX(${shrink})` : undefined,
          transformOrigin: origin,
          maxWidth: fitting === "asis" ? "none" : "100%",
        }}
      >
        {field.value || field.name}
      </div>
    </div>
  );
}

const HANDLES: { key: string; dir: { l?: boolean; r?: boolean; t?: boolean; b?: boolean }; cls: string; cursor: string }[] = [
  { key: "tl", dir: { t: true, l: true }, cls: "-left-1 -top-1", cursor: "nwse-resize" },
  { key: "tr", dir: { t: true, r: true }, cls: "-right-1 -top-1", cursor: "nesw-resize" },
  { key: "bl", dir: { b: true, l: true }, cls: "-left-1 -bottom-1", cursor: "nesw-resize" },
  { key: "br", dir: { b: true, r: true }, cls: "-right-1 -bottom-1", cursor: "nwse-resize" },
  { key: "t", dir: { t: true }, cls: "left-1/2 -top-1 -translate-x-1/2", cursor: "ns-resize" },
  { key: "b", dir: { b: true }, cls: "left-1/2 -bottom-1 -translate-x-1/2", cursor: "ns-resize" },
  { key: "l", dir: { l: true }, cls: "-left-1 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
  { key: "r", dir: { r: true }, cls: "-right-1 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
];

function FieldOverlay({
  field, selected, primary, onSelect, pageW, pageH, scale, showText,
}: {
  field: Field; selected: boolean; primary: boolean; onSelect: (additive: boolean) => void;
  pageW: number; pageH: number; scale: number; showText: boolean;
}) {
  const { doc, updateField, commitGeometry, selectedIds } = useDoc();
  const color = field.roleColor ?? "var(--accent)";
  const soft = field.roleSoft ?? "var(--accent-soft)";
  const locked = !!field.locked;
  // Show the single-block tools (resize handles + floating toolbar) only for the primary block of a
  // single selection; a multi-selection shows the shared align bar instead.
  const soloTools = primary && selectedIds.length <= 1;
  const gestureRef = useRef<
    | null
    | {
        mode: "move" | "resize";
        dir: { l?: boolean; r?: boolean; t?: boolean; b?: boolean };
        startX: number; startY: number; startRect: Rect; cardW: number; cardH: number;
        before: DetectedBlock[]; aspect: number;
        group?: { id: string; startRect: Rect }[];
      }
  >(null);
  const [dragging, setDragging] = useState(false);

  const begin = (e: RPointerEvent, mode: "move" | "resize", dir: { l?: boolean; r?: boolean; t?: boolean; b?: boolean } = {}) => {
    if (!field.rectPt || !doc) return;
    const additive = (e.ctrlKey || e.metaKey) && e.altKey;
    e.stopPropagation();
    if (additive) { onSelect(true); return; } // Ctrl+Alt+click toggles membership, no drag
    const inGroup = selectedIds.includes(field.id) && selectedIds.length > 1;
    if (!inGroup) onSelect(false); // plain click on a non-group block selects just it
    if (locked) return; // locked blocks are selectable but never move
    e.preventDefault();
    const cardEl = (e.currentTarget as HTMLElement).closest("[data-card]") as HTMLElement | null;
    const cr = cardEl?.getBoundingClientRect();
    if (!cr) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    // Group move: every selected, movable block travels by the same delta (safeguard 1 skips
    // locked/protected members). Captured at press so one release = one undo entry.
    let group: { id: string; startRect: Rect }[] | undefined;
    if (mode === "move" && inGroup) {
      const layers = shadowLayerIds(doc.blocks);
      group = doc.blocks
        .filter((b) => selectedIds.includes(b.id) && !layers.has(b.id) && !isLockedRole(b.content_role) && !b.protected)
        .map((b) => ({ id: b.id, startRect: { ...b.rect } }));
    }
    gestureRef.current = {
      mode, dir, startX: e.clientX, startY: e.clientY, startRect: { ...field.rectPt },
      cardW: cr.width, cardH: cr.height, before: doc.blocks,
      aspect: field.rectPt.w / Math.max(field.rectPt.h, 0.01), group,
    };
    setDragging(true);
  };

  const move = (e: RPointerEvent) => {
    const g = gestureRef.current;
    if (!g) return;
    const dxPt = ((e.clientX - g.startX) / g.cardW) * pageW;
    const dyPt = ((e.clientY - g.startY) / g.cardH) * pageH;
    if (g.mode === "move" && g.group) {
      for (const m of g.group) {
        updateField(m.id, { rect: clampRect({ x: m.startRect.x + dxPt, y: m.startRect.y + dyPt, w: m.startRect.w, h: m.startRect.h }, pageW, pageH) });
      }
      return;
    }
    const r: Rect = { ...g.startRect };
    if (g.mode === "move") {
      r.x = g.startRect.x + dxPt;
      r.y = g.startRect.y + dyPt;
    } else {
      if (g.dir.r) r.w = g.startRect.w + dxPt;
      if (g.dir.l) { r.x = g.startRect.x + dxPt; r.w = g.startRect.w - dxPt; }
      if (g.dir.b) r.h = g.startRect.h + dyPt;
      if (g.dir.t) { r.y = g.startRect.y + dyPt; r.h = g.startRect.h - dyPt; }
      if (e.shiftKey && (g.dir.l || g.dir.r) && (g.dir.t || g.dir.b)) {
        const w = Math.max(r.w, MIN_DIM_PT);
        const h = w / g.aspect;
        if (g.dir.t) r.y = g.startRect.y + (g.startRect.h - h);
        r.h = h;
      }
    }
    updateField(field.id, { rect: clampRect(r, pageW, pageH) });
  };

  const end = (e: RPointerEvent) => {
    const g = gestureRef.current;
    if (!g) return;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    gestureRef.current = null;
    setDragging(false);
    commitGeometry(g.before);
  };

  const cancel = () => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.group) for (const m of g.group) updateField(m.id, { rect: m.startRect });
    else updateField(field.id, { rect: g.startRect }); // revert, no commit
    gestureRef.current = null;
    setDragging(false);
  };

  // Escape aborts an in-progress drag (pointer cancellation companion).
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlers = {
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: cancel,
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => begin(e, "move")}
      {...handlers}
      title={field.roleLabel ? `${field.roleLabel}${field.roleConfidence != null ? ` · ${Math.round(field.roleConfidence * 100)}%` : ""}` : undefined}
      className={cn("absolute group touch-none", locked ? "cursor-default" : dragging ? "cursor-grabbing" : "cursor-grab", selected ? "z-10" : "z-0")}
      style={{ left: `${field.box.x}%`, top: `${field.box.y}%`, width: `${field.box.w}%`, height: `${field.box.h}%` }}
    >
      <span
        className="absolute inset-0 rounded-[1px]"
        style={{
          borderColor: color,
          borderWidth: selected ? 2 : 1,
          borderStyle: selected || locked ? "solid" : "dashed",
          background: selected ? soft : "transparent",
          opacity: selected || locked ? 1 : 0.7,
        }}
      />
      {showText && field.kind !== "image" && (field.value || field.name) ? <OverlayText field={field} scale={scale} /> : null}
      {locked && (
        <span className="absolute -top-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow" style={{ background: color }} title="Locked artwork — preserved, not an editable field">
          <Lock size={10} />
        </span>
      )}
      <span className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold flex items-center justify-center shadow">{field.badge}</span>
      {!locked && (field.fontStatus === "missing" || field.fontStatus === "invalid") && (
        <span className="absolute -bottom-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow" style={{ background: field.fontStatus === "invalid" ? "#d23b3b" : "#b4791f" }} title={`Font ${field.fontStatus}${(field.fontReasons?.length ?? 0) > 0 ? ` — ${field.fontReasons!.join("; ")}` : ""}`}>
          <AlertTriangle size={10} />
        </span>
      )}
      {field.shadowOf && (field.reviewReasons ?? []).includes("possible_shadow") ? (
        <span
          className="absolute top-full mt-0.5 right-0 z-10 inline-flex items-center gap-1 h-4 px-1.5 rounded-full text-white text-[9px] font-bold whitespace-nowrap shadow pointer-events-none"
          style={{ background: "#b4791f" }}
          title="This may be a shadow of another text block — review it in the inspector"
        ><Blend size={9} /> possible shadow</span>
      ) : null}
      {soloTools && !locked && HANDLES.map((h) => (
        <span
          key={h.key}
          onPointerDown={(e) => begin(e, "resize", h.dir)}
          {...handlers}
          className={cn("absolute h-2.5 w-2.5 bg-white rounded-[1px] touch-none", h.cls)}
          style={{ border: `1px solid ${color}`, cursor: h.cursor }}
        />
      ))}
    </div>
  );
}

/** Backdrop image for a page: the original preset preview, or a lazily-fetched variant. While the
 *  cleaned substrate is still being (re)built the endpoint 404s, so we keep the original backdrop and
 *  retry with backoff, flagging `building` for a hint. Aborts stale fetches on variant/page change. */
function useBackdrop(docId: string | undefined, page: number, variant: PreviewVariant, originalUrl: string | null) {
  const [url, setUrl] = useState<string | null>(originalUrl);
  const [building, setBuilding] = useState(false);
  useEffect(() => {
    if (!docId || variant === "original") { setUrl(originalUrl); setBuilding(false); return; }
    const ctrl = new AbortController();
    let cancelled = false;
    const delays = [0, 600, 1200, 2000, 3000, 4000, 5000]; // ~16s of retries while the substrate builds
    (async () => {
      for (let i = 0; i < delays.length; i++) {
        if (cancelled) return;
        if (delays[i]) await new Promise((r) => setTimeout(r, delays[i]));
        if (cancelled) return;
        try {
          const r = await fetch(`${API_BASE}/documents/${docId}/preview?page=${page}&variant=${variant}`, { signal: ctrl.signal });
          if (r.status === 404) { setBuilding(true); setUrl(originalUrl); continue; } // not ready → retry
          if (!r.ok) throw new Error(String(r.status));
          const j = (await r.json()) as { url: string };
          if (!cancelled) { setUrl(j.url); setBuilding(false); }
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return;
          if (!cancelled) { setUrl(originalUrl); setBuilding(false); } // hard error → keep original
          return;
        }
      }
      if (!cancelled) setBuilding(false); // gave up → leave original as the fallback
    })();
    return () => { cancelled = true; ctrl.abort(); };
  }, [docId, page, variant, originalUrl]);
  return { url, building };
}

/** Trim line plus a shaded bleed zone outside it; nothing when the trim is the whole page. */
function TrimGuide({ pageW, pageH, trim }: { pageW: number; pageH: number; trim: Rect }) {
  const EPS = 0.01;
  if (trim.x < EPS && trim.y < EPS && trim.w > pageW - EPS && trim.h > pageH - EPS) return null;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const shade = "rgba(227,106,106,0.16)";
  const right = trim.x + trim.w;
  const bottom = trim.y + trim.h;
  const zones: { left: number; top: number; w: number; h: number }[] = [
    { left: 0, top: 0, w: pageW, h: trim.y },
    { left: 0, top: bottom, w: pageW, h: pageH - bottom },
    { left: 0, top: trim.y, w: trim.x, h: trim.h },
    { left: right, top: trim.y, w: pageW - right, h: trim.h },
  ];
  return (
    <>
      {zones.filter((z) => z.w > EPS && z.h > EPS).map((z, i) => (
        <span
          key={i}
          className="absolute pointer-events-none"
          style={{ left: pct(z.left, pageW), top: pct(z.top, pageH), width: pct(z.w, pageW), height: pct(z.h, pageH), background: shade }}
        />
      ))}
      <span
        className="absolute pointer-events-none"
        style={{ left: pct(trim.x, pageW), top: pct(trim.y, pageH), width: pct(trim.w, pageW), height: pct(trim.h, pageH), border: "1px solid #5b8def" }}
        title="Trim"
      />
    </>
  );
}

function SafeAreaGuide({ pageW, pageH, marginIn, trim }: { pageW: number; pageH: number; marginIn: number | null; trim: Rect }) {
  if (marginIn == null) return null;
  const s = safeRect(pageW, pageH, marginIn, trim);
  return (
    <span
      className="absolute pointer-events-none rounded-[1px]"
      style={{
        left: `${(s.x / pageW) * 100}%`, top: `${(s.y / pageH) * 100}%`,
        width: `${(s.w / pageW) * 100}%`, height: `${(s.h / pageH) * 100}%`,
        border: "1px dashed #3fb27f", boxShadow: "0 0 0 1px rgba(63,178,127,0.15)",
      }}
      title={`Safe area · ${marginIn}" margin`}
    />
  );
}

function PageCard({ pageIndex }: { pageIndex: number }) {
  const { doc, allFields, selectedId, setSelectedId, selectedIds, toggleSelect, previewVariant, safeMarginIn, showOverlays, zoom } = useDoc();
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardPx, setCardPx] = useState({ w: 1, h: 1 });

  const pageBox = doc?.pages[pageIndex];
  const pageW = pageBox?.width_pt || 1;
  const pageH = pageBox?.height_pt || 1;
  const ratio = pageBox && pageBox.height_pt ? pageBox.width_pt / pageBox.height_pt : 3.63 / 2.13;
  const trim = pageBox ? trimRectPt(pageBox) : { x: 0, y: 0, w: pageW, h: pageH };

  // original backdrop for this page comes from the document's preset preview urls
  const pv = doc?.preview_urls.find((p) => p.page === pageIndex) ?? null;
  const { url: backdrop, building } = useBackdrop(doc?.id, pageIndex, previewVariant, pv?.url ?? null);
  // On a cleaned/personalized backdrop the baked text is gone, so draw every exported block's text as a
  // movable overlay; on the original backdrop only the selected one (avoid doubling the baked text).
  const textBackdrop = previewVariant === "cleaned" || previewVariant === "personalized";

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setCardPx({ w: r.width, h: r.height });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const scale = cardPx.h / pageH; // px per pt, for overlay text sizing
  // Absorbed shadow layers (roles.isShadowLayer) belong to their parent's shadow: no overlay, badge or hit target.
  const fields = allFields.filter((f) => f.page === pageIndex && !f.shadowLayer);
  const widthStyle = { width: `min(${Math.round(640 * zoom)}px, ${Math.round(78 * zoom)}%)` };

  return (
    <div
      ref={cardRef}
      data-card
      className="relative shadow-[0_6px_24px_rgba(0,0,0,0.18)] bg-white shrink-0"
      style={{ ...widthStyle, aspectRatio: `${ratio}` }}
      onPointerDown={() => setSelectedId(null)}
    >
      {backdrop ? (
        <img src={backdrop} alt="artwork preview" className="absolute inset-0 h-full w-full object-contain select-none" draggable={false} />
      ) : (
        <div className="absolute inset-0 bg-[var(--surface-2)]" />
      )}
      <TrimGuide pageW={pageW} pageH={pageH} trim={trim} />
      <SafeAreaGuide pageW={pageW} pageH={pageH} marginIn={safeMarginIn} trim={trim} />
      {showOverlays && fields.map((f) => (
        <FieldOverlay
          key={f.id}
          field={f}
          selected={selectedIds.includes(f.id)}
          primary={f.id === selectedId}
          onSelect={(additive) => (additive ? toggleSelect(f.id) : setSelectedId(f.id))}
          pageW={pageW}
          pageH={pageH}
          scale={scale}
          showText={textBackdrop ? (!!f.exported && f.kind !== "image") : selectedIds.includes(f.id)}
        />
      ))}
      {showOverlays && (() => {
        const sel = fields.filter((f) => selectedIds.includes(f.id));
        if (sel.length >= 2) return <MultiAlignBar pageW={pageW} pageH={pageH} />;
        // Single selection: show the field toolbar in the reserved band above the page (anchored to the
        // card, like the align bar) so it never overlaps the editor blocks. Locked blocks get no toolbar.
        const f = sel.find((x) => x.id === selectedId) ?? sel[0];
        return f && !f.locked ? <FloatingFieldToolbar field={f} pageW={pageW} pageH={pageH} trim={trim} /> : null;
      })()}
      {building && (
        <span className="absolute left-2 top-2 z-30 inline-flex items-center gap-1.5 h-6 px-2 rounded-full bg-black/70 text-white text-[11px] font-semibold pointer-events-none">
          <Loader2 size={12} className="animate-spin" /> Updating preview…
        </span>
      )}
    </div>
  );
}

export function CanvasStage() {
  const { doc, page, phase, error, selectedId, applyFieldEdit, pageView, upload, setNewDocOpen } = useDoc();
  const live = !!doc;
  const fileRef = useRef<HTMLInputElement>(null);
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void upload(f);
    e.target.value = "";
  };
  const showStart = !live && (phase === "idle" || phase === "failed");

  // Keyboard nudge: move the selected unlocked block (Arrow = 1pt, Shift+Arrow = 10pt).
  useEffect(() => {
    if (!selectedId || !doc) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable || t.closest?.('[role="slider"]'))) return;
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      };
      const d = map[e.key];
      if (!d) return;
      const b = doc.blocks.find((x) => x.id === selectedId);
      if (!b) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const pageBox = doc.pages[b.page];
      if (!pageBox?.width_pt || !pageBox?.height_pt) return;
      const r = clampRect({ x: b.rect.x + d[0] * step, y: b.rect.y + d[1] * step, w: b.rect.w, h: b.rect.h }, pageBox.width_pt, pageBox.height_pt);
      applyFieldEdit(selectedId, { rect: r });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, doc, applyFieldEdit]);

  const pages = pageView === "split" && doc && doc.page_count > 1 ? [page, Math.min(page + 1, doc.page_count - 1)].filter((p, i, a) => a.indexOf(p) === i) : [page];

  return (
    // "safe" centering: centred while it fits, start-aligned once a zoomed page is wider than the view —
    // plain centering would push the page's left part past the scroll origin, where it can't be reached.
    <div className="flex-1 min-h-0 flex flex-col items-center-safe justify-start overflow-auto bg-[var(--bg-app)] p-4 gap-3">
      <CanvasToolbar />
      {live ? <RoleLegend /> : null}
      {phase === "processing" || phase === "uploading" ? (
        <div className="text-[13px] text-[var(--muted)] mt-6">{phase === "uploading" ? "Uploading…" : "Detecting blocks…"}</div>
      ) : null}
      {phase === "failed" && error ? (
        <div className="text-[13px] text-[var(--danger)] mt-6 max-w-[480px] text-center">{error}</div>
      ) : null}
      {live ? (
        // mt-12 reserves a clear band above the page so a floating field/align bar anchored above a
        // top-row block lands in empty space, not over the legend/toolbar or other blocks.
        <div className="flex items-start justify-center-safe gap-4 w-full mt-12">
          {pages.map((p) => <PageCard key={p} pageIndex={p} />)}
        </div>
      ) : (
        <div className="relative shadow-[0_6px_24px_rgba(0,0,0,0.18)] bg-white" style={{ width: "min(640px,78%)", aspectRatio: `${3.63 / 2.13}` }}>
          <CardArtwork />
          {FIELDS.map((f) => (
            <MockOverlay key={f.id} field={f} />
          ))}
          {showStart ? (
            // First-run choices over the sample artwork: start a blank page or upload a file.
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-white/85 backdrop-blur-[1px] p-4">
              <input ref={fileRef} type="file" accept=".pdf,.ai,.idml" className="hidden" onChange={onPick} />
              <div className="font-bold text-[14px]">Start a document</div>
              <StartChoices large onScratch={() => setNewDocOpen(true)} onUpload={() => fileRef.current?.click()} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Non-interactive overlay used only in the static no-document demo. */
function MockOverlay({ field }: { field: Field }) {
  return (
    <div className="absolute" style={{ left: `${field.box.x}%`, top: `${field.box.y}%`, width: `${field.box.w}%`, height: `${field.box.h}%` }}>
      <span className="absolute inset-0 rounded-[1px]" style={{ border: "1px dashed var(--accent)", opacity: 0.7 }} />
      <span className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold flex items-center justify-center shadow">{field.badge}</span>
    </div>
  );
}

const PT_IN = PT_PER_IN;
/** The page's trim size (not the MediaBox), plus its bleed when it has one: "3.50 × 2.00 in · bleed 0.125 in". */
function fmtSize(pb?: PageBox): string {
  if (!pb?.width_pt || !pb?.height_pt) return CARD.trim;
  const t = trimRectPt(pb);
  const size = `${(t.w / PT_IN).toFixed(2)} × ${(t.h / PT_IN).toFixed(2)} in`;
  const bleed = bleedPt(pb);
  return bleed > 0.01 ? `${size} · bleed ${Number((bleed / PT_IN).toFixed(3))} in` : size;
}

export function CanvasFooter() {
  const { doc, page, setPage } = useDoc();
  const pages = doc?.pages ?? [];
  const count = doc ? doc.page_count : 1;

  return (
    <div className="flex items-center h-9 px-3 bg-white border-t border-[var(--border)] gap-2 text-[12px] overflow-x-auto">
      {doc ? (
        Array.from({ length: count }).map((_, i) => (
          <button
            key={i}
            onClick={() => setPage(i)}
            className={cn("flex items-center gap-1.5 h-6 px-2 rounded-[var(--radius-control)] shrink-0", i === page ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold" : "text-[var(--muted)] hover:bg-black/5")}
          >
            <Square size={12} /> Page {i + 1}
            <span className="text-[var(--faint)]">({fmtSize(pages[i])})</span>
          </button>
        ))
      ) : (
        <button className="flex items-center gap-1.5 h-6 px-2 rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
          <Square size={12} /> Page 1 <span className="text-[var(--faint)]">({CARD.trim})</span>
        </button>
      )}
      <div className="ml-auto flex items-center gap-3 text-[var(--muted)] shrink-0">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#e36a6a]" /> Bleed</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#5b8def]" /> Trim</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#3fb27f]" /> Safe</span>
      </div>
    </div>
  );
}
