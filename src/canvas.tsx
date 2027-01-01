// Center canvas: toolbar, artwork stage (live preview or mock), editable field
// overlays (drag to move, handles to resize), floating field toolbar, safe-area
// guide, page tabs + legend. The page is sized by fit-to-view × the user's zoom; pointer gestures
// (drag, resize, pan, pinch) run through the gestures.ts state machine, preview in the DOM only, and
// commit once on release (commitRects: one undo entry), validated with clampRect.
import {
  createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState,
  type ChangeEvent, type PointerEvent as RPointerEvent, type ReactNode, type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  Eye, SquareDashed, Scissors, Minus, Plus, Maximize2, Columns2, Square,
  Type as TypeIcon, AlignLeft, AlignCenter, AlignRight, Expand, Lock, Upload,
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, SquarePlus,
  AlertTriangle, Undo2, Redo2, Loader2, Blend, SquareDashedMousePointer, Image as ImageIcon,
} from "lucide-react";
import { IconButton, MenuItem, MoreMenu, Select, cn, capturePointer } from "./ui";
import { FIELDS, CARD, type Field } from "./mock";
import { ROLE_LEGEND, isLockedRole, shadowLayerIds } from "./roles";
import { useDoc, hasShadowSuggestion } from "./store";
import { API_BASE, type PreviewVariant, type Rect, type DetectedBlock, type PageBox } from "./api";
import { clampRect, safeRect, placeRect, trimRectPt, bleedPt, cssBlurRadius, PT_PER_IN, MIN_DIM_PT } from "./geometry";
import { StartChoices } from "./newdoc";
import { MEASURE_ROW_CLASS, useBreakpoint, useCoarsePointer, useToolbarOverflow, type OverflowItem } from "./layout";
import {
  IDLE, clamp, pinchFrame, reduce, tapSlop, wheelZoomFactor,
  type GestureEffect, type GestureEvent, type GestureKind, type GestureState, type HitTarget, type Pt,
} from "./gestures";

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const LONG_PRESS_MS = 500;
const PAGE_GAP_PX = 16; // gap-4 between the pages of the split view
const SAFE_OPTIONS: { value: string; label: string; margin: number | null }[] = [
  { value: "off", label: "Safe: Off", margin: null },
  { value: "0.125", label: 'Safe: 0.125"', margin: 0.125 },
  { value: "0.25", label: 'Safe: 0.25"', margin: 0.25 },
  { value: "0.375", label: 'Safe: 0.375"', margin: 0.375 },
];

const stepZoom = (zoom: number, delta: number) => clamp(Math.round((zoom + delta) * 100) / 100, ZOOM_MIN, ZOOM_MAX);

function Sep() {
  return <div className="mx-0.5 h-5 w-px bg-[var(--border-soft)] shrink-0" />;
}

interface ToolItem extends OverflowItem {
  /** Items of one group sit together; a separator goes between groups. */
  group: number;
  bar: () => ReactNode;
  /** The item's entry in the More menu; null when it has none (a hint). */
  menu: () => ReactNode;
}

function CanvasToolbar({ selectMode, onSelectMode }: { selectMode: boolean; onSelectMode: (v: boolean) => void }) {
  const {
    zoom, setZoom, showOverlays, setShowOverlays, previewVariant, setPreviewVariant,
    safeMarginIn, setSafeMarginIn, pageView, setPageView, undo, redo, canUndo, canRedo, doc, addBlock,
    phase, fontLibrary, setInspectorTab,
  } = useDoc();
  const phone = useBreakpoint() === "phone";
  const coarse = useCoarsePointer();
  const live = !!doc;
  const safeValue = safeMarginIn == null ? "off" : String(safeMarginIn);
  const scratch = doc?.origin === "scratch" && phase === "ready";
  const firstBlockHint = scratch && doc.blocks.length === 0;
  const noLibraryFont = scratch && !fontLibrary.some((f) => f.valid !== false);
  const toggleVariant = (v: PreviewVariant) => setPreviewVariant(previewVariant === v ? "original" : v);
  const safeSelect = (className: string) => (
    <Select
      value={safeValue}
      className={className}
      onChange={(v) => setSafeMarginIn(SAFE_OPTIONS.find((o) => o.value === v)?.margin ?? null)}
    >
      {SAFE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </Select>
  );

  // Bar order. Pinned items stay on a phone (undo/redo, zoom %, Fit, Add block); the rest move into
  // More, lowest priority first, when the bar runs out of room.
  const items: ToolItem[] = [
    {
      id: "history", group: 0, priority: 10, pinned: true,
      bar: () => (
        <>
          <IconButton title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></IconButton>
          <IconButton title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}><Redo2 size={16} /></IconButton>
        </>
      ),
      menu: () => null,
    },
    ...(coarse ? [{
      id: "select", group: 0, priority: 7,
      bar: () => (
        <IconButton title="Select several (taps add to the selection)" toggle active={selectMode} onClick={() => onSelectMode(!selectMode)}>
          <SquareDashedMousePointer size={16} />
        </IconButton>
      ),
      menu: () => (
        <MenuItem icon={<SquareDashedMousePointer size={15} />} checked={selectMode} onClick={() => onSelectMode(!selectMode)}>Select several</MenuItem>
      ),
    }] : []),
    {
      id: "overlays", group: 1, priority: 3,
      bar: () => (
        <IconButton title="Toggle block overlays" toggle active={showOverlays} onClick={() => setShowOverlays(!showOverlays)}><Eye size={16} /></IconButton>
      ),
      menu: () => (
        <MenuItem icon={<Eye size={15} />} checked={showOverlays} onClick={() => setShowOverlays(!showOverlays)}>Block overlays</MenuItem>
      ),
    },
    {
      id: "variants", group: 1, priority: 2,
      bar: () => (
        <>
          <IconButton title="Cleaned-artwork preview" toggle active={previewVariant === "cleaned"} disabled={!live} onClick={() => toggleVariant("cleaned")}>
            <Scissors size={16} />
          </IconButton>
          <IconButton title="Personalized preview" toggle active={previewVariant === "personalized"} disabled={!live} onClick={() => toggleVariant("personalized")}>
            <SquareDashed size={16} />
          </IconButton>
        </>
      ),
      menu: () => (
        <>
          <MenuItem icon={<Scissors size={15} />} checked={previewVariant === "cleaned"} disabled={!live} onClick={() => toggleVariant("cleaned")}>Cleaned-artwork preview</MenuItem>
          <MenuItem icon={<SquareDashed size={15} />} checked={previewVariant === "personalized"} disabled={!live} onClick={() => toggleVariant("personalized")}>Personalized preview</MenuItem>
        </>
      ),
    },
    {
      id: "safe", group: 2, priority: 1,
      bar: () => safeSelect("w-28"),
      menu: () => (
        <label className="flex items-center gap-2 px-3 py-1 text-[12.5px] font-semibold text-[var(--text)]">
          <span className="shrink-0">Safe area</span>
          {safeSelect("flex-1 min-w-0")}
        </label>
      ),
    },
    {
      id: "zoomOut", group: 3, priority: 4,
      bar: () => <IconButton title="Zoom out" onClick={() => setZoom(stepZoom(zoom, -0.25))}><Minus size={16} /></IconButton>,
      menu: () => <MenuItem icon={<Minus size={15} />} onClick={() => setZoom(stepZoom(zoom, -0.25))}>Zoom out</MenuItem>,
    },
    {
      id: "zoomPct", group: 3, priority: 9, pinned: true,
      bar: () => (
        <button
          type="button"
          onClick={() => setZoom(1)}
          title="Zoom relative to fit (click to fit)"
          aria-label={`Zoom ${Math.round(zoom * 100)}% of fit; reset to fit`}
          className="h-7 min-h-[var(--target)] px-2 rounded-[var(--radius-control)] text-[12px] font-semibold text-[var(--muted)] hover:bg-black/5 tabular-nums"
        >{Math.round(zoom * 100)}%</button>
      ),
      menu: () => null,
    },
    {
      id: "zoomIn", group: 3, priority: 4,
      bar: () => <IconButton title="Zoom in" onClick={() => setZoom(stepZoom(zoom, 0.25))}><Plus size={16} /></IconButton>,
      menu: () => <MenuItem icon={<Plus size={15} />} onClick={() => setZoom(stepZoom(zoom, 0.25))}>Zoom in</MenuItem>,
    },
    {
      id: "fit", group: 3, priority: 9, pinned: true,
      bar: () => <IconButton title="Fit page" onClick={() => setZoom(1)}><Maximize2 size={16} /></IconButton>,
      menu: () => null,
    },
    {
      id: "view", group: 4, priority: 0,
      bar: () => (
        <>
          <IconButton title="Single page view" toggle active={pageView === "single" || phone} onClick={() => setPageView("single")}><Square size={15} /></IconButton>
          <IconButton title="Side-by-side page view" toggle active={pageView === "split" && !phone} disabled={phone} onClick={() => setPageView("split")}><Columns2 size={16} /></IconButton>
        </>
      ),
      menu: () => (
        <>
          <MenuItem icon={<Square size={15} />} checked={pageView === "single" || phone} onClick={() => setPageView("single")}>Single page view</MenuItem>
          <MenuItem icon={<Columns2 size={15} />} checked={pageView === "split" && !phone} disabled={phone} onClick={() => setPageView("split")}>Side-by-side page view</MenuItem>
        </>
      ),
    },
    {
      id: "add", group: 5, priority: 8, pinned: true,
      bar: () => (
        <button
          type="button"
          onClick={addBlock}
          disabled={!live}
          title="Add a new editable block"
          aria-label="Add block"
          className={cn(
            "inline-flex items-center justify-center gap-1 h-7 min-h-[var(--target)] min-w-[var(--target)] px-2 rounded-[var(--radius-control)] text-[12px] font-semibold hover:bg-black/5 disabled:opacity-40",
            firstBlockHint ? "text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)]" : "text-[var(--muted)]",
          )}
        ><SquarePlus size={15} />{phone ? null : " Add block"}</button>
      ),
      menu: () => null,
    },
    ...(firstBlockHint ? [{
      id: "firstHint", group: 5, priority: -1,
      bar: () => <span className="text-[11.5px] font-semibold text-[var(--accent)] px-1 animate-pulse">← Add your first block</span>,
      menu: () => null,
    }] : []),
    ...(noLibraryFont ? [{
      id: "fontHint", group: 5, priority: 6,
      bar: () => (
        <button
          type="button"
          onClick={() => setInspectorTab("fonts")}
          title="New blocks need a library font the export can ship"
          className="inline-flex items-center gap-1 h-7 min-h-[var(--target)] px-2 text-[11.5px] font-semibold text-[#b4791f] hover:underline"
        ><AlertTriangle size={13} /> Upload a font for new blocks</button>
      ),
      menu: () => (
        <MenuItem icon={<AlertTriangle size={15} />} onClick={() => setInspectorTab("fonts")}>Upload a font for new blocks</MenuItem>
      ),
    }] : []),
  ];

  const { containerRef, measureRef, isHidden } = useToolbarOverflow(items, { moreWidth: coarse ? 44 : 28 });
  const visible = items.filter((it) => !isHidden(it.id));
  const menuEntries = items
    .filter((it) => isHidden(it.id))
    .map((it) => ({ id: it.id, node: it.menu() }))
    .filter((m) => m.node !== null);

  return (
    // The pill's own padding + border (9px a side) is reserved by this wrapper's padding, so the
    // inner container's width is exactly the room the items have.
    <div data-no-gesture className="relative w-full max-w-full px-[9px] shrink-0">
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
        <div ref={measureRef} className={cn(MEASURE_ROW_CLASS, "w-max")}>
          {items.map((it, i) => (
            <div key={it.id} data-overflow-id={it.id} className="flex items-center gap-1 shrink-0">
              {i > 0 && items[i - 1].group !== it.group ? <Sep /> : null}
              {it.bar()}
            </div>
          ))}
        </div>
      </div>
      <div ref={containerRef} className="flex justify-center min-w-0">
        <div className="-mx-[9px] flex items-center gap-1 min-h-9 py-1 px-2 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-card)] whitespace-nowrap">
          {visible.map((it, i) => (
            <div key={it.id} className="flex items-center gap-1 shrink-0">
              {i > 0 && visible[i - 1].group !== it.group ? <Sep /> : null}
              {it.bar()}
            </div>
          ))}
          {menuEntries.length > 0 ? (
            <MoreMenu title="More canvas tools">
              {menuEntries.map((m) => <div key={m.id} className="contents">{m.node}</div>)}
            </MoreMenu>
          ) : null}
        </div>
      </div>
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

/** The strip at the bottom of the stage where a phone docks the block toolbars. */
const DockCtx = createContext<HTMLElement | null>(null);

/**
 * Keep a floating block bar inside the visible stage: above the page by default, flipped below the
 * block (`belowPct`, % of the page height) when the page's top is scrolled out of view, and shifted
 * sideways so it never pokes past the stage's left or right edge. Writes styles directly (no state),
 * re-placed once per frame on stage scroll and on resize.
 */
function useKeepInStage(ref: RefObject<HTMLDivElement>, belowPct: number | null) {
  useLayoutEffect(() => {
    const el = ref.current;
    const stage = el?.closest<HTMLElement>("[data-stage]");
    const card = el?.closest<HTMLElement>("[data-card]");
    if (!el || !stage || !card || belowPct == null) return;
    let raf = 0;
    const place = () => {
      raf = 0;
      const s = stage.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const visTop = s.top + stage.clientTop;
      const visLeft = s.left + stage.clientLeft;
      let top = -h - 8;
      if (c.top + top < visTop + 4) top = (c.height * belowPct) / 100 + 8;
      const minL = visLeft + 4 - c.left;
      const maxL = visLeft + stage.clientWidth - 4 - w - c.left;
      const left = maxL < minL ? minL : clamp((c.width - w) / 2, minL, maxL);
      el.style.top = `${top}px`;
      el.style.left = `${left}px`;
      el.style.transform = "none";
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(place); };
    place();
    stage.addEventListener("scroll", schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(stage);
    ro.observe(card);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      stage.removeEventListener("scroll", schedule);
      ro.disconnect();
    };
  }, [ref, belowPct]);
}

/** A block's floating toolbar: anchored above the page (kept inside the stage), or on a phone docked
 *  as a compact strip at the bottom of the stage. */
function BlockBar({ belowPct, className, children }: { belowPct: number; className?: string; children: ReactNode }) {
  const dock = useContext(DockCtx);
  const docked = useBreakpoint() === "phone" && !!dock;
  const ref = useRef<HTMLDivElement>(null);
  useKeepInStage(ref, docked ? null : belowPct);
  const bar = (
    <div
      ref={ref}
      data-no-gesture
      // Stop the press from reaching the stage's gesture handler: its preventDefault + pointer capture
      // would otherwise swallow this control's click, and a press on the page deselects.
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        "flex items-center gap-0.5 min-h-9 bg-white border border-[var(--border)] rounded-[var(--radius-control)] shadow-[var(--shadow-float)] whitespace-nowrap",
        docked
          ? "pointer-events-auto max-w-full overflow-x-auto overscroll-x-contain px-1 [touch-action:pan-x]"
          : "absolute -top-11 left-1/2 -translate-x-1/2 px-1.5",
        className,
      )}
    >
      {children}
    </div>
  );
  return docked ? createPortal(bar, dock) : bar;
}

function FloatingFieldToolbar({ field, pageW, pageH, trim }: { field: Field; pageW: number; pageH: number; trim: Rect }) {
  const { doc, applyFieldEdit, safeMarginIn, fontLibrary, fontRequirements, uploadLibraryFont, fontBusy, applyShadow, lastShadow } = useDoc();
  const phone = useBreakpoint() === "phone";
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
    // Rendered by PageCard in the reserved band above the page (like the multi-align bar), so it
    // never overlaps the editor blocks or artwork.
    <BlockBar belowPct={field.box.y + field.box.h} className="z-20">
      <div className="flex items-center gap-1 pl-1 shrink-0" title="Font">
        <TypeIcon size={13} className="text-[var(--muted)] shrink-0" />
        <Select
          value={current}
          onChange={(v) => applyFieldEdit(field.id, { font: v })}
          className={phone ? "w-[130px]" : "w-[180px]"}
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
      <Sep />
      <IconButton title="Decrease size" className="h-6 w-6" onClick={() => bump(-0.5)}><Minus size={14} /></IconButton>
      <span className="text-[12px] font-semibold tabular-nums px-1">{size.toFixed(1)}</span>
      <IconButton title="Increase size" className="h-6 w-6" onClick={() => bump(0.5)}><Plus size={14} /></IconButton>
      <Sep />
      <IconButton title={`Align: ${align} (click to cycle)`} className="h-6 w-6" onClick={cycleAlign}><AlignCenter size={15} /></IconButton>
      {field.kind !== "image" ? (
        <IconButton
          title={shadowOn ? "Shadow on (click to turn off)" : "Add shadow (last-used settings)"}
          toggle
          active={shadowOn}
          className="h-6 w-6"
          onClick={toggleShadow}
        ><Blend size={15} /></IconButton>
      ) : null}
      <IconButton title="Expand to safe area" className="h-6 w-6" onClick={expandToSafe}><Expand size={15} /></IconButton>
    </BlockBar>
  );
}

/** Shown above the card when 2+ blocks are selected. "Text" sets the shared OPS text alignment
 *  (no rect change); "Arrange" aligns/distributes the boxes geometrically (no align change).
 *  Both skip locked/protected members. */
function MultiAlignBar({ pageW, pageH, belowPct }: { pageW: number; pageH: number; belowPct: number }) {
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

  const Lbl = ({ children }: { children: string }) => <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--faint)] px-0.5">{children}</span>;
  return (
    <BlockBar belowPct={belowPct} className="z-30">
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
    </BlockBar>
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

type Dir = { l?: boolean; r?: boolean; t?: boolean; b?: boolean };
const HANDLES: { key: string; dir: Dir; cls: string; cursor: string }[] = [
  { key: "tl", dir: { t: true, l: true }, cls: "-left-1 -top-1", cursor: "nwse-resize" },
  { key: "tr", dir: { t: true, r: true }, cls: "-right-1 -top-1", cursor: "nesw-resize" },
  { key: "bl", dir: { b: true, l: true }, cls: "-left-1 -bottom-1", cursor: "nesw-resize" },
  { key: "br", dir: { b: true, r: true }, cls: "-right-1 -bottom-1", cursor: "nwse-resize" },
  { key: "t", dir: { t: true }, cls: "left-1/2 -top-1 -translate-x-1/2", cursor: "ns-resize" },
  { key: "b", dir: { b: true }, cls: "left-1/2 -bottom-1 -translate-x-1/2", cursor: "ns-resize" },
  { key: "l", dir: { l: true }, cls: "-left-1 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
  { key: "r", dir: { r: true }, cls: "-right-1 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
];
const HANDLE_DIR = new Map(HANDLES.map((h) => [h.key, h.dir]));

// On a touch screen the 10px handle dot keeps its look but takes presses over 24px, and the badges
// over a finger-sized area, through an invisible ::before.
const HANDLE_HIT = "before:absolute before:-inset-[7px] before:content-['']";
const BADGE_HIT = "before:absolute before:-inset-[10px] before:content-['']";

/** One block's overlay. Presentational: the stage's gesture controller finds it by `data-block-id`
 *  (and a handle by `data-handle`) and previews a drag by writing its box styles directly. */
const FieldOverlay = memo(function FieldOverlay({
  field, selected, soloTools, scale, showText, coarse, pictureUrl,
}: {
  field: Field; selected: boolean; soloTools: boolean; scale: number; showText: boolean; coarse: boolean;
  /** The original page, to show a picture that was taken out of the artwork in its field. */
  pictureUrl?: string;
}) {
  const color = field.roleColor ?? "var(--accent)";
  const soft = field.roleSoft ?? "var(--accent-soft)";
  const locked = !!field.locked;
  const isImage = field.kind === "image";
  const solid = selected || locked || (isImage && field.exported);
  const pic = pictureUrl ? field.pictureBox : undefined;
  return (
    <div
      role="button"
      tabIndex={0}
      data-block-id={field.id}
      data-locked={locked ? "" : undefined}
      onClick={(e) => e.stopPropagation()}
      title={field.roleLabel ? `${field.roleLabel}${field.roleConfidence != null ? ` · ${Math.round(field.roleConfidence * 100)}%` : ""}` : undefined}
      className={cn("absolute group touch-none", locked ? "cursor-default" : "cursor-grab", selected ? "z-10" : "z-0")}
      style={{ left: `${field.box.x}%`, top: `${field.box.y}%`, width: `${field.box.w}%`, height: `${field.box.h}%` }}
    >
      {pic ? (
        <span className="absolute inset-0 overflow-hidden pointer-events-none">
          <img
            src={pictureUrl} alt="" draggable={false} className="absolute max-w-none select-none"
            style={{
              width: `${10000 / pic.w}%`, height: `${10000 / pic.h}%`,
              left: `${(-pic.x / pic.w) * 100}%`, top: `${(-pic.y / pic.h) * 100}%`,
            }}
          />
        </span>
      ) : null}
      <span
        className="absolute inset-0 rounded-[1px]"
        style={{
          borderColor: color,
          borderWidth: selected || isImage ? 2 : 1,
          borderStyle: solid ? "solid" : "dashed",
          background: selected && !isImage ? soft : "transparent",
          opacity: solid || isImage ? 1 : 0.7,
        }}
      />
      {isImage ? (
        <span
          className="absolute bottom-0 left-0 inline-flex items-center gap-1 h-4 px-1.5 rounded-tr-[3px] text-white text-[9px] font-bold whitespace-nowrap pointer-events-none"
          style={{ background: color }}
        ><ImageIcon size={9} /> {field.exported ? "Picture" : "Picture, left out"}</span>
      ) : null}
      {showText && field.kind !== "image" && (field.value || field.name) ? <OverlayText field={field} scale={scale} /> : null}
      {locked && (
        <span className={cn("absolute -top-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow", coarse && BADGE_HIT)} style={{ background: color }} title="Locked artwork — preserved, not an editable field">
          <Lock size={10} />
        </span>
      )}
      <span className={cn("absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[9px] font-bold flex items-center justify-center shadow", coarse && BADGE_HIT)}>{field.badge}</span>
      {!locked && (field.fontStatus === "missing" || field.fontStatus === "invalid") && (
        <span className={cn("absolute -bottom-1.5 -left-1.5 h-4 w-4 rounded-full text-white flex items-center justify-center shadow", coarse && BADGE_HIT)} style={{ background: field.fontStatus === "invalid" ? "#d23b3b" : "#b4791f" }} title={`Font ${field.fontStatus}${(field.fontReasons?.length ?? 0) > 0 ? ` — ${field.fontReasons!.join("; ")}` : ""}`}>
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
          data-handle={h.key}
          className={cn("absolute h-2.5 w-2.5 bg-white rounded-[1px] touch-none", h.cls, coarse && HANDLE_HIT)}
          style={{ border: `1px solid ${color}`, cursor: h.cursor }}
        />
      ))}
    </div>
  );
});

/** Backdrop image for a page: the original preset preview, or a lazily-fetched variant. While the
 *  cleaned substrate is still being (re)built the endpoint 404s, so we keep the original backdrop and
 *  retry with backoff, flagging `building` for a hint. Aborts stale fetches on variant/page change. */
function useBackdrop(docId: string | undefined, page: number, variant: PreviewVariant, originalUrl: string | null) {
  const { cleanupRev, syncCleanup } = useDoc(); // a save that changes the cleaned artwork fetches it again
  const [url, setUrl] = useState<string | null>(originalUrl);
  const [building, setBuilding] = useState(false);
  useEffect(() => {
    if (!docId || variant === "original") { setUrl(originalUrl); setBuilding(false); return; }
    const ctrl = new AbortController();
    let cancelled = false;
    const delays = [0, 600, 1200, 2000, 3000, 4000, 5000]; // ~16s of retries while the substrate builds
    let waited = false;
    (async () => {
      for (let i = 0; i < delays.length; i++) {
        if (cancelled) return;
        if (delays[i]) await new Promise((r) => setTimeout(r, delays[i]));
        if (cancelled) return;
        try {
          const r = await fetch(`${API_BASE}/documents/${docId}/preview?page=${page}&variant=${variant}`, { signal: ctrl.signal });
          if (r.status === 404) { waited = true; setBuilding(true); setUrl(originalUrl); continue; } // not ready → retry
          if (!r.ok) throw new Error(String(r.status));
          const j = (await r.json()) as { url: string };
          if (!cancelled) {
            setUrl(j.url);
            setBuilding(false);
            if (waited) void syncCleanup();
          }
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
  }, [docId, page, variant, originalUrl, cleanupRev, syncCleanup]);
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

const PageCard = memo(function PageCard({ pageIndex, scale, coarse }: { pageIndex: number; scale: number; coarse: boolean }) {
  const { doc, allFields, selectedId, selectedIds, previewVariant, safeMarginIn, showOverlays } = useDoc();

  const pageBox = doc?.pages[pageIndex];
  const pageW = pageBox?.width_pt || 1;
  const pageH = pageBox?.height_pt || 1;
  const trim = pageBox ? trimRectPt(pageBox) : { x: 0, y: 0, w: pageW, h: pageH };

  // original backdrop for this page comes from the document's preset preview urls
  const pv = doc?.preview_urls.find((p) => p.page === pageIndex) ?? null;
  const { url: backdrop, building } = useBackdrop(doc?.id, pageIndex, previewVariant, pv?.url ?? null);
  // On a cleaned/personalized backdrop the baked text is gone, so draw every exported block's text as a
  // movable overlay; on the original backdrop only the selected one (avoid doubling the baked text).
  const textBackdrop = previewVariant === "cleaned" || previewVariant === "personalized";

  // Absorbed shadow layers (roles.isShadowLayer) belong to their parent's shadow: no overlay, badge or hit target.
  // Pictures come first, so text printed over one stays on top and clickable.
  const fields = allFields.filter((f) => f.page === pageIndex && !f.shadowLayer)
    .sort((a, b) => Number(b.kind === "image") - Number(a.kind === "image"));
  // Show the single-block tools (resize handles + floating toolbar) only for the primary block of a
  // single selection; a multi-selection shows the shared align bar instead.
  const single = selectedIds.length <= 1;

  return (
    <div
      data-card
      className="relative shadow-[0_6px_24px_rgba(0,0,0,0.18)] bg-white shrink-0"
      style={{ width: `${pageW * scale}px`, height: `${pageH * scale}px` }}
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
          soloTools={single && f.id === selectedId}
          scale={scale}
          showText={textBackdrop ? (!!f.exported && f.kind !== "image") : selectedIds.includes(f.id)}
          coarse={coarse}
          pictureUrl={textBackdrop && f.exported && !building ? pv?.url : undefined}
        />
      ))}
      {showOverlays && (() => {
        const sel = fields.filter((f) => selectedIds.includes(f.id));
        if (sel.length >= 2) {
          return <MultiAlignBar pageW={pageW} pageH={pageH} belowPct={Math.max(...sel.map((f) => f.box.y + f.box.h))} />;
        }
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
});

/**
 * The scale (px per pt) at which the page, or the split pair side by side, fits the stage below its
 * toolbar and legend. Derived from the stage's size, never stored: a window resize, a rotation or an
 * opened panel changes only this, never the user's zoom. Re-measured at most once per frame.
 */
function useFitScale(
  stageRef: RefObject<HTMLDivElement>,
  rowRef: RefObject<HTMLDivElement>,
  sizes: { w: number; h: number }[],
  active: boolean,
): number {
  const [fit, setFit] = useState(0);
  const key = sizes.map((s) => `${s.w}x${s.h}`).join(",");
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !active) return;
    const dims = key.split(",").map((k) => k.split("x").map(Number));
    let raf = 0;
    const measure = () => {
      raf = 0;
      const row = rowRef.current;
      if (!row) return;
      const cs = getComputedStyle(stage);
      // offsetWidth/Height minus borders, not clientWidth/Height: those shrink when a scrollbar
      // appears, which would shrink the fit, remove the scrollbar, grow the fit again, and so on.
      const boxW = stage.offsetWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
      const boxH = stage.offsetHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
      const availW = boxW - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - PAGE_GAP_PX * (dims.length - 1);
      // The pages start below the toolbar and legend (row.offsetTop, the stage is their offset parent).
      const availH = Math.max(boxH - row.offsetTop - parseFloat(cs.paddingBottom), 120);
      const sumW = dims.reduce((s, d) => s + d[0], 0);
      const maxH = Math.max(...dims.map((d) => d[1]));
      const next = Math.max(0.01, Math.min(availW / sumW, availH / maxH));
      setFit((prev) => (Math.abs(prev - next) < 1e-4 ? prev : next));
    };
    measure();
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    const ro = new ResizeObserver(schedule);
    ro.observe(stage);
    for (const child of Array.from(stage.children)) if (child !== rowRef.current) ro.observe(child);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [stageRef, rowRef, key, active]);
  return fit;
}

/** A page point (pt, on the first shown page) to bring to `at` (px from the stage's top-left). */
interface Anchor { pt: Pt; at: Pt }

interface DragMember { id: string; el: HTMLElement; start: Rect; pageW: number; pageH: number }

/** What a gesture started from, so a cancel can put it back and a release can commit it. */
interface Snap {
  pointerId: number;
  pointerType: string;
  start: Pt;
  blockId: string | null;
  onPage: boolean;
  inGroup: boolean;
  dir: Dir;
  aspect: number;
  members: DragMember[];
  /** The rects the live preview shows, committed on release. */
  rects: Map<string, Rect>;
  scroll: Pt;
  /** px per pt when the gesture began. */
  eff: number;
  shift: boolean;
  pinch: { ids: [number, number]; start: [Pt, Pt]; origin: Pt; zoom: number; anchor: Pt | null } | null;
}

// A press on these never starts a canvas gesture: capturing it would steal the control's click.
const NO_GESTURE = "[data-no-gesture], button, a, input, select, textarea, label";
// Space in these keeps its own meaning (typing, pressing a button) instead of arming Space+drag pan.
const SPACE_OWNERS =
  "input, textarea, select, button, a, [contenteditable=''], [contenteditable='true'], [role='slider'], [role='switch'], [role='checkbox'], [role='tab'], [role^='menuitem']";

export function CanvasStage() {
  const store = useDoc();
  const { doc, page, phase, error, selectedId, applyFieldEdit, pageView, upload, setNewDocOpen, zoom } = store;
  const live = !!doc;
  const phone = useBreakpoint() === "phone";
  const coarse = useCoarsePointer();
  const [selectModeOn, setSelectMode] = useState(false);
  const selectMode = coarse && selectModeOn;
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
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
      // Keys typed inside an open drawer, sheet or dialog belong to it, not to the block behind it.
      if (t?.closest?.('[aria-modal="true"]')) return;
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

  // Side by side needs room for two pages; a phone always shows one.
  const split = pageView === "split" && !phone;
  const pages = split && doc && doc.page_count > 1 ? [page, Math.min(page + 1, doc.page_count - 1)].filter((p, i, a) => a.indexOf(p) === i) : [page];
  const sizes = pages.map((p) => ({ w: doc?.pages[p]?.width_pt || 1, h: doc?.pages[p]?.height_pt || 1 }));
  const fit = useFitScale(stageRef, rowRef, sizes, live);
  const userZoom = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
  const eff = fit * userZoom; // px per pt: the only scale used for drawing and for pt ↔ px
  const anchorKey = `${doc?.id ?? ""}:${pages.join(",")}`;

  // Latest values for gesture handlers, rAF callbacks and window listeners, which all read refs only.
  const latest = useRef({ store, userZoom, selectMode });
  latest.current = { store, userZoom, selectMode };

  /* ── Zoom anchoring: keep a page point fixed on screen when the scale changes ── */
  const effRef = useRef(0); // the scale the DOM currently shows
  const keyRef = useRef("");
  const viewPtRef = useRef<Pt | null>(null); // the page point at the stage centre
  const pendingAnchorRef = useRef<Anchor | null>(null);
  const clearTransformRef = useRef(false);

  const firstCardRect = () => rowRef.current?.querySelector<HTMLElement>("[data-card]")?.getBoundingClientRect() ?? null;
  const pagePointAt = (client: Pt): Pt | null => {
    const r = firstCardRect();
    const e = effRef.current;
    return r && e > 0 ? { x: (client.x - r.left) / e, y: (client.y - r.top) / e } : null;
  };
  const recordView = () => {
    const s = stageRef.current;
    if (!s) return;
    const r = s.getBoundingClientRect();
    viewPtRef.current = pagePointAt({ x: r.left + s.clientWidth / 2, y: r.top + s.clientHeight / 2 });
  };
  const applyAnchor = (a: Anchor) => {
    const s = stageRef.current;
    const r = firstCardRect();
    if (!s || !r) return;
    const sr = s.getBoundingClientRect();
    s.scrollLeft += r.left + a.pt.x * effRef.current - (sr.left + a.at.x);
    s.scrollTop += r.top + a.pt.y * effRef.current - (sr.top + a.at.y);
  };

  // After the page is laid out at a new scale: a pinch or wheel zoom keeps the point under the fingers
  // or cursor; any other change (zoom buttons, fit changing with the stage size) keeps the view centre.
  useLayoutEffect(() => {
    const s = stageRef.current;
    const row = rowRef.current;
    if (clearTransformRef.current && row) {
      row.style.transform = "";
      clearTransformRef.current = false;
    }
    const prevEff = effRef.current;
    const sameView = keyRef.current === anchorKey;
    effRef.current = eff;
    keyRef.current = anchorKey;
    const pending = pendingAnchorRef.current;
    pendingAnchorRef.current = null;
    if (s && row && sameView && prevEff > 0 && eff > 0) {
      const centre = { pt: viewPtRef.current, at: { x: s.clientWidth / 2, y: s.clientHeight / 2 } };
      const a = pending ?? (prevEff !== eff && centre.pt ? { pt: centre.pt, at: centre.at } : null);
      if (a) applyAnchor(a);
    }
    recordView();
  }, [eff, anchorKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Gestures (gestures.ts): previews write the DOM once per frame, React commits on release ── */
  const stateRef = useRef<GestureState>(IDLE);
  const snapRef = useRef<Snap | null>(null);
  const pointersRef = useRef(new Map<number, Pt>());
  const frameRef = useRef(0);
  const pressTimerRef = useRef(0);
  const spaceRef = useRef(false);

  const writeBox = (m: DragMember, r: Rect) => {
    const st = m.el.style;
    st.left = `${(r.x / m.pageW) * 100}%`;
    st.top = `${(r.y / m.pageH) * 100}%`;
    st.width = `${(r.w / m.pageW) * 100}%`;
    st.height = `${(r.h / m.pageH) * 100}%`;
  };

  const frame = () => {
    frameRef.current = 0;
    const st = stateRef.current;
    const s = snapRef.current;
    const stage = stageRef.current;
    if (!s || !stage) return;
    if (st.kind === "pinch-zoom") {
      const a = pointersRef.current.get(st.pointers[0]);
      const b = pointersRef.current.get(st.pointers[1]);
      if (!a || !b || !s.pinch || !rowRef.current) return;
      const f = pinchFrame(s.pinch.start, [a, b], s.pinch.origin, ZOOM_MIN / s.pinch.zoom, ZOOM_MAX / s.pinch.zoom);
      rowRef.current.style.transform = `translate(${f.tx}px, ${f.ty}px) scale(${f.scale})`;
      return;
    }
    const cur = pointersRef.current.get(st.pointers[0]);
    if (!cur || !st.moved) return;
    const dx = cur.x - s.start.x;
    const dy = cur.y - s.start.y;
    if (st.kind === "canvas-pan") {
      stage.scrollLeft = s.scroll.x - dx;
      stage.scrollTop = s.scroll.y - dy;
      return;
    }
    const dxPt = dx / s.eff;
    const dyPt = dy / s.eff;
    if (st.kind === "block-drag") {
      for (const m of s.members) {
        const r = clampRect({ ...m.start, x: m.start.x + dxPt, y: m.start.y + dyPt }, m.pageW, m.pageH);
        writeBox(m, r);
        s.rects.set(m.id, r);
      }
      return;
    }
    const m = s.members[0];
    if (st.kind !== "block-resize" || !m) return;
    const r: Rect = { ...m.start };
    const d = s.dir;
    if (d.r) r.w = m.start.w + dxPt;
    if (d.l) { r.x = m.start.x + dxPt; r.w = m.start.w - dxPt; }
    if (d.b) r.h = m.start.h + dyPt;
    if (d.t) { r.y = m.start.y + dyPt; r.h = m.start.h - dyPt; }
    if (s.shift && (d.l || d.r) && (d.t || d.b)) {
      const w = Math.max(r.w, MIN_DIM_PT);
      const h = w / s.aspect;
      if (d.t) r.y = m.start.y + (m.start.h - h);
      r.h = h;
    }
    const c = clampRect(r, m.pageW, m.pageH);
    writeBox(m, c);
    s.rects.set(m.id, c);
  };
  const schedule = () => { if (!frameRef.current) frameRef.current = requestAnimationFrame(frame); };

  const begin = (kind: GestureKind, s: Snap) => {
    snapRef.current = s;
    const stage = stageRef.current;
    if (stage) s.scroll = { x: stage.scrollLeft, y: stage.scrollTop };
    if (kind !== "block-drag" && kind !== "block-resize") return;
    const { store: L } = latest.current;
    const d = L.doc;
    const row = rowRef.current;
    const b = d?.blocks.find((x) => x.id === s.blockId);
    if (!d || !b || !row) return;
    // Group move: every selected, movable block travels by the same delta (safeguard 1 skips
    // locked/protected members). Captured at press so one release = one undo entry.
    let list: DetectedBlock[] = [b];
    if (kind === "block-drag" && s.inGroup) {
      const layers = shadowLayerIds(d.blocks);
      list = d.blocks.filter((x) => L.selectedIds.includes(x.id) && !layers.has(x.id) && !isLockedRole(x.content_role) && !x.protected);
    }
    s.members = list.flatMap((x) => {
      const el = row.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(x.id)}"]`);
      const pb = d.pages[x.page];
      return el ? [{ id: x.id, el, start: { ...x.rect }, pageW: pb?.width_pt || 1, pageH: pb?.height_pt || 1 }] : [];
    });
    s.aspect = b.rect.w / Math.max(b.rect.h, 0.01);
    if (kind === "block-drag" && s.pointerType === "touch") {
      pressTimerRef.current = window.setTimeout(() => dispatch({ type: "longpress", pointerId: s.pointerId }), LONG_PRESS_MS);
    }
  };

  const restore = (kind: GestureKind, s: Snap | null) => {
    const stage = stageRef.current;
    if (!s || !stage) return;
    if (kind === "block-drag" || kind === "block-resize") {
      for (const m of s.members) writeBox(m, m.start);
      s.rects.clear();
    } else if (kind === "canvas-pan") {
      stage.scrollLeft = s.scroll.x;
      stage.scrollTop = s.scroll.y;
    } else if (kind === "pinch-zoom" && rowRef.current) {
      rowRef.current.style.transform = "";
    }
  };

  const startPinch = (state: GestureState) => {
    const s = snapRef.current;
    const row = rowRef.current;
    const [i0, i1] = state.pointers;
    const a = pointersRef.current.get(i0);
    const b = pointersRef.current.get(i1);
    window.clearTimeout(pressTimerRef.current);
    if (!s || !row || !a || !b) return;
    const rr = row.getBoundingClientRect();
    s.pinch = {
      ids: [i0, i1], start: [a, b], origin: { x: rr.left, y: rr.top },
      zoom: latest.current.userZoom, anchor: pagePointAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
    };
    row.style.transformOrigin = "0 0";
  };

  const commit = (kind: GestureKind, s: Snap | null) => {
    const { store: L, selectMode: selecting } = latest.current;
    if (!s) return;
    if (kind === "block-drag" || kind === "block-resize") {
      if (s.rects.size) L.commitRects(new Map(s.rects));
      // A finger selects on release (a mouse or pen already selected on press).
      if (s.pointerType === "touch" && s.blockId && !s.inGroup && !selecting) L.setSelectedId(s.blockId);
      return;
    }
    if (kind !== "pinch-zoom" || !s.pinch) return;
    const p = s.pinch;
    const a = pointersRef.current.get(p.ids[0]);
    const b = pointersRef.current.get(p.ids[1]);
    const stage = stageRef.current;
    const row = rowRef.current;
    if (!a || !b || !stage || !row) return;
    const f = pinchFrame(p.start, [a, b], p.origin, ZOOM_MIN / p.zoom, ZOOM_MAX / p.zoom);
    const z = clamp(p.zoom * f.scale, ZOOM_MIN, ZOOM_MAX);
    const sr = stage.getBoundingClientRect();
    const anchor = p.anchor ? { pt: p.anchor, at: { x: (a.x + b.x) / 2 - sr.left, y: (a.y + b.y) / 2 - sr.top } } : null;
    if (Math.abs(z - p.zoom) < 1e-4) {
      // A two-finger pan: the scale is unchanged, so turn the translate into scroll right away.
      row.style.transform = "";
      if (anchor) applyAnchor(anchor);
      recordView();
      return;
    }
    // Re-laid out at the new scale on the next render; the layout effect drops the transform and
    // scrolls the pinched point back under the fingers.
    pendingAnchorRef.current = anchor;
    clearTransformRef.current = true;
    L.setZoom(z);
  };

  const tap = (s: Snap) => {
    const { store: L, selectMode: selecting } = latest.current;
    if (s.blockId) {
      if (s.pointerType !== "touch") return; // a mouse or pen selected on press
      if (selecting) L.toggleSelect(s.blockId);
      else if (!s.inGroup) L.setSelectedId(s.blockId);
    } else if (s.onPage && !selecting) {
      L.setSelectedId(null);
    }
  };

  const dispatch = (ev: GestureEvent, fresh?: Snap) => {
    const prev = stateRef.current;
    const { state, effects } = reduce(prev, ev);
    stateRef.current = state;
    const run = (fx: GestureEffect) => {
      switch (fx) {
        case "begin": if (fresh) begin(state.kind, fresh); break;
        case "moved": window.clearTimeout(pressTimerRef.current); break;
        case "restore": restore(prev.kind, snapRef.current); break;
        case "commit": commit(prev.kind, snapRef.current); break;
        case "tap": { const s = prev.kind === "idle" ? fresh : snapRef.current; if (s) tap(s); break; }
        case "pinch": startPinch(state); break;
        case "select-add": {
          const { store: L } = latest.current;
          const id = snapRef.current?.blockId;
          if (id && !L.selectedIds.includes(id)) L.toggleSelect(id);
          break;
        }
      }
    };
    effects.forEach(run);
    if (state.kind === "idle" && prev.kind !== "idle") {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
      window.clearTimeout(pressTimerRef.current);
      snapRef.current = null;
    }
    if (stageRef.current) stageRef.current.dataset.gesture = state.kind === "idle" ? "" : state.kind;
  };

  const owned = (pointerId: number) => stateRef.current.pointers.includes(pointerId);

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const stage = stageRef.current;
    if (!stage || t.closest(NO_GESTURE)) return;
    const { store: L, selectMode: selecting } = latest.current;
    const pos = { x: e.clientX, y: e.clientY };
    const blockEl = t.closest<HTMLElement>("[data-block-id]");
    const handleEl = t.closest<HTMLElement>("[data-handle]");
    const blockId = blockEl?.dataset.blockId ?? null;
    const locked = blockEl?.dataset.locked !== undefined;
    const inGroup = !!blockId && L.selectedIds.includes(blockId) && L.selectedIds.length > 1;
    const touch = e.pointerType === "touch";
    const panning = e.button === 1 || (spaceRef.current && !touch);
    if (stateRef.current.kind === "idle" && blockId && !touch && !panning && e.button === 0) {
      // A mouse or pen selects on press: Ctrl/Cmd+Alt (or Select mode) toggles membership without a
      // drag; a plain press on a block outside the group selects just it; locked blocks never move.
      if (((e.ctrlKey || e.metaKey) && e.altKey) || selecting) {
        L.toggleSelect(blockId);
        return;
      }
      if (!inGroup) L.setSelectedId(blockId);
    }
    pointersRef.current.set(e.pointerId, pos);
    const target: HitTarget = blockId && !locked ? (handleEl ? "handle" : "block") : "canvas";
    const fresh: Snap = {
      pointerId: e.pointerId, pointerType: e.pointerType, start: pos, blockId, onPage: !!t.closest("[data-card]"),
      inGroup, dir: handleEl ? HANDLE_DIR.get(handleEl.dataset.handle ?? "") ?? {} : {}, aspect: 1,
      members: [], rects: new Map(), scroll: { x: 0, y: 0 }, eff: effRef.current, shift: e.shiftKey, pinch: null,
    };
    dispatch({ type: "down", pointerId: e.pointerId, target, pointerType: e.pointerType, button: e.button, space: spaceRef.current }, fresh);
    if (owned(e.pointerId)) {
      e.preventDefault();
      capturePointer(stage, e.pointerId);
    } else {
      pointersRef.current.delete(e.pointerId);
    }
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    const pos = { x: e.clientX, y: e.clientY };
    pointersRef.current.set(e.pointerId, pos);
    const st = stateRef.current;
    const s = snapRef.current;
    if (!owned(e.pointerId) || !s) return;
    s.shift = e.shiftKey;
    if (!st.moved && st.kind !== "pinch-zoom" && Math.hypot(pos.x - s.start.x, pos.y - s.start.y) > tapSlop(e.pointerType)) {
      dispatch({ type: "move", pointerId: e.pointerId, pastSlop: true });
    }
    schedule();
  };

  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (owned(e.pointerId)) {
      // Bring the preview up to the release position before it is committed.
      cancelAnimationFrame(frameRef.current);
      frame();
      dispatch({ type: "up", pointerId: e.pointerId });
    }
    pointersRef.current.delete(e.pointerId);
  };

  const onPointerCancel = (e: RPointerEvent<HTMLDivElement>) => {
    if (owned(e.pointerId)) dispatch({ type: "cancel" });
    pointersRef.current.delete(e.pointerId);
  };

  // Capture lost mid-gesture (the element went away, the OS took the touch) is a cancel; after a
  // release the pointer is no longer owned, so the normal lostpointercapture that follows is ignored.
  const onLostPointerCapture = (e: RPointerEvent<HTMLDivElement>) => {
    if (owned(e.pointerId)) dispatch({ type: "cancel" });
  };

  // Window-level interruptions and keys. The handlers read refs only, so registering once is enough.
  useEffect(() => {
    const stage = stageRef.current;
    const cancel = () => { if (stateRef.current.kind !== "idle") dispatch({ type: "cancel" }); };
    const setSpace = (on: boolean) => {
      spaceRef.current = on;
      if (!stage) return;
      if (on) stage.dataset.space = "";
      else delete stage.dataset.space;
    };
    const interrupt = () => {
      cancel();
      setSpace(false);
      pointersRef.current.clear();
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") interrupt(); };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel(); // aborts an in-progress drag (pointer cancellation companion)
      if (e.code !== "Space" || (e.target as HTMLElement | null)?.closest?.(SPACE_OWNERS)) return;
      e.preventDefault();
      if (!spaceRef.current) setSpace(true);
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      cancelAnimationFrame(frameRef.current);
      window.clearTimeout(pressTimerRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+wheel and trackpad pinch (which arrives as Ctrl+wheel) zoom around the cursor; plain wheel
  // scrolls natively. Coalesced to one zoom per frame; non-passive so the browser doesn't zoom the page.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let raf = 0;
    let factor = 1;
    let at: Pt = { x: 0, y: 0 };
    const apply = () => {
      raf = 0;
      const L = latest.current;
      const z = clamp(L.userZoom * factor, ZOOM_MIN, ZOOM_MAX);
      factor = 1;
      if (z === L.userZoom) return;
      const pt = pagePointAt(at);
      const sr = stage.getBoundingClientRect();
      if (pt) pendingAnchorRef.current = { pt, at: { x: at.x - sr.left, y: at.y - sr.top } };
      L.userZoom = z; // a second frame before React renders builds on this zoom
      L.store.setZoom(z);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !rowRef.current) return;
      e.preventDefault();
      if (stateRef.current.kind !== "idle") return;
      factor *= wheelZoomFactor(e.deltaY, e.deltaMode);
      at = { x: e.clientX, y: e.clientY };
      if (!raf) raf = requestAnimationFrame(apply);
    };
    let scrollRaf = 0;
    const onScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; recordView(); });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(scrollRaf);
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("scroll", onScroll);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <DockCtx.Provider value={dock}>
      <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
        <div
          ref={stageRef}
          data-stage
          data-gesture=""
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={onLostPointerCapture}
          // A long press is a selection gesture here, not the browser's context menu.
          onContextMenu={(e) => { if (coarse) e.preventDefault(); }}
          className={cn(
            // "safe" centering: centred while it fits, start-aligned once a zoomed page is wider than the
            // view — plain centering would push the page's left part past the scroll origin, where it
            // can't be reached. touch-none: one finger pans and two pinch here, not in the browser.
            "relative flex-1 min-h-0 flex flex-col items-center-safe justify-start overflow-auto overscroll-contain touch-none bg-[var(--bg-app)] gap-3",
            "data-[space]:cursor-grab data-[space]:**:cursor-grab",
            "data-[gesture=canvas-pan]:cursor-grabbing data-[gesture=canvas-pan]:**:cursor-grabbing data-[gesture=block-drag]:**:cursor-grabbing",
            // A phone docks the block toolbar at the bottom: leave room for it under the page.
            phone ? (live ? "p-2 pb-16" : "p-2") : "p-4",
          )}
        >
          <CanvasToolbar selectMode={selectMode} onSelectMode={setSelectMode} />
          {live ? <RoleLegend /> : null}
          {phase === "processing" || phase === "uploading" ? (
            <div className="text-[13px] text-[var(--muted)] mt-6">{phase === "uploading" ? "Uploading…" : "Detecting blocks…"}</div>
          ) : null}
          {phase === "failed" && error ? (
            <div className="text-[13px] text-[var(--danger)] mt-6 max-w-[480px] text-center">{error}</div>
          ) : null}
          {live ? (
            // mt-12 reserves a clear band above the page so a floating field/align bar anchored above a
            // top-row block lands in empty space, not over the legend/toolbar or other blocks. This row is
            // the layer a pinch previews with a transform.
            <div ref={rowRef} className={cn("flex items-start justify-center-safe gap-4 w-full shrink-0", phone ? "mt-3" : "mt-12")}>
              {eff > 0 ? pages.map((p) => <PageCard key={p} pageIndex={p} scale={eff} coarse={coarse} />) : null}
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
                  <input ref={fileRef} type="file" accept=".pdf,.ai,.idml,.zip" className="hidden" onChange={onPick} />
                  <div className="font-bold text-[14px]">Start a document</div>
                  <StartChoices large onScratch={() => setNewDocOpen(true)} onUpload={() => fileRef.current?.click()} />
                </div>
              ) : null}
            </div>
          )}
        </div>
        {/* phone: the block toolbar docks here as a compact strip */}
        <div ref={setDock} className="absolute inset-x-2 bottom-2 z-30 flex justify-center pointer-events-none empty:hidden" />
      </div>
    </DockCtx.Provider>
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
            className={cn("flex items-center gap-1.5 h-6 pointer-coarse:h-11 px-2 rounded-[var(--radius-control)] shrink-0", i === page ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold" : "text-[var(--muted)] hover:bg-black/5")}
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
