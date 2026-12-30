// Before/after comparison view. Staff open this to inspect the source repair
// before downloading the OPS ZIP: original vs cleaned artwork (overlay slider or
// side-by-side), the personalized preview, zoom, and failed-cleanup regions
// highlighted in red over the image. On a phone it is full screen and shows one
// view at a time; pinch zooms and one finger pans (the gestures.ts state machine).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { X, GitCompare, Columns3, Minus, Plus } from "lucide-react";
import { IconButton, MenuItem, MoreMenu, SegmentedControl, Select, cn, capturePointer } from "./ui";
import { previewUrl, type DetectedBlock, type PreviewVariant } from "./api";
import { cleanupFailed, RED } from "./roles";
import { useDoc } from "./store";
import { MEASURE_ROW_CLASS, useBreakpoint, useToolbarOverflow } from "./layout";
import { IDLE, clamp, pinchFrame, reduce, tapSlop, type GestureEvent, type GestureKind, type GestureState, type Pt } from "./gestures";

type Mode = "slider" | "panels";
type Tab = "original" | "cleaned";
const ZOOMS = [1, 2, 4] as const;
const ZOOM_MIN = ZOOMS[0];
const ZOOM_MAX = ZOOMS[ZOOMS.length - 1];

/** Red outlines over blocks whose cleanup failed / still need review. */
function FailedRegions({ blocks, pw, ph }: { blocks: DetectedBlock[]; pw: number; ph: number }) {
  return (
    <>
      {blocks.map((b) => (
        <span
          key={b.id}
          className="absolute rounded-[1px] pointer-events-none"
          style={{
            left: `${(b.rect.x / pw) * 100}%`,
            top: `${(b.rect.y / ph) * 100}%`,
            width: `${(b.rect.w / pw) * 100}%`,
            height: `${(b.rect.h / ph) * 100}%`,
            border: `2px solid ${RED.color}`,
            background: `${RED.color}22`,
          }}
          title={`${b.name} — ${cleanupFailed(b) ? "cleanup failed" : "needs review"}`}
        />
      ))}
    </>
  );
}

function VariantImage({ docId, page, variant, label }: { docId: string; page: number; variant: PreviewVariant; label: string }) {
  return (
    <img
      src={previewUrl(docId, page, variant)}
      alt={label}
      className="absolute inset-0 h-full w-full object-contain select-none"
      draggable={false}
    />
  );
}

/** What a body gesture started from: a cancel puts it back. */
interface Snap {
  start: Pt;
  divider: number;
  scroll: Pt;
  pinch: { ids: [number, number]; start: [Pt, Pt]; origin: Pt; zoom: number; frac: Pt } | null;
}

export function Compare() {
  const { doc, page, setPage, compareOpen, setCompareOpen } = useDoc();
  const phone = useBreakpoint() === "phone";
  const [mode, setMode] = useState<Mode>("slider");
  const [tab, setTab] = useState<Tab>("cleaned");
  const [zoom, setZoom] = useState<number>(1);
  const [divider, setDivider] = useState(50); // % for the before/after slider
  const dragRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);

  const pageBox = doc?.pages[page];
  const ratio = pageBox && pageBox.height_pt ? pageBox.width_pt / pageBox.height_pt : 3.63 / 2.13;
  const pw = pageBox?.width_pt || 1;
  const ph = pageBox?.height_pt || 1;

  const failed = useMemo(
    () => (doc ? doc.blocks.filter((b) => b.page === page && (cleanupFailed(b) || b.requires_review)) : []),
    [doc, page],
  );

  const onDrag = useCallback((clientX: number) => {
    const el = dragRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pct = ((clientX - r.left) / r.width) * 100;
    setDivider(Math.max(0, Math.min(100, pct)));
  }, []);

  /* ── Zoom keeps the pinched point under the fingers (fractions of the zoomed layer) ── */
  const pendingAnchorRef = useRef<{ frac: Pt; at: Pt } | null>(null);
  const scrollToAnchor = (a: { frac: Pt; at: Pt }) => {
    const body = bodyRef.current;
    const layer = layerRef.current;
    if (!body || !layer) return;
    const r = layer.getBoundingClientRect();
    body.scrollLeft += r.left + a.frac.x * r.width - a.at.x;
    body.scrollTop += r.top + a.frac.y * r.height - a.at.y;
  };
  useLayoutEffect(() => {
    const a = pendingAnchorRef.current;
    pendingAnchorRef.current = null;
    if (layerRef.current) layerRef.current.style.transform = "";
    if (a) scrollToAnchor(a);
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Body gestures: wipe drag (the slider surface), one-finger pan, two-finger pinch ── */
  const stateRef = useRef<GestureState>(IDLE);
  const snapRef = useRef<Snap | null>(null);
  const pointersRef = useRef(new Map<number, Pt>());
  const frameRef = useRef(0);

  const frame = () => {
    frameRef.current = 0;
    const st = stateRef.current;
    const s = snapRef.current;
    const body = bodyRef.current;
    if (!s || !body) return;
    if (st.kind === "pinch-zoom") {
      const p = s.pinch;
      const a = p && pointersRef.current.get(p.ids[0]);
      const b = p && pointersRef.current.get(p.ids[1]);
      if (!p || !a || !b || !layerRef.current) return;
      const f = pinchFrame(p.start, [a, b], p.origin, ZOOM_MIN / p.zoom, ZOOM_MAX / p.zoom);
      layerRef.current.style.transform = `translate(${f.tx}px, ${f.ty}px) scale(${f.scale})`;
      return;
    }
    const cur = pointersRef.current.get(st.pointers[0]);
    if (!cur) return;
    if (st.kind === "block-drag") onDrag(cur.x);
    else if (st.kind === "canvas-pan" && st.moved) {
      body.scrollLeft = s.scroll.x - (cur.x - s.start.x);
      body.scrollTop = s.scroll.y - (cur.y - s.start.y);
    }
  };

  const restore = (kind: GestureKind, s: Snap | null) => {
    const body = bodyRef.current;
    if (!s || !body) return;
    if (kind === "block-drag") setDivider(s.divider);
    else if (kind === "canvas-pan") { body.scrollLeft = s.scroll.x; body.scrollTop = s.scroll.y; }
    else if (kind === "pinch-zoom" && layerRef.current) layerRef.current.style.transform = "";
  };

  const commitPinch = (s: Snap | null) => {
    const layer = layerRef.current;
    const p = s?.pinch;
    if (!p || !layer) return;
    const a = pointersRef.current.get(p.ids[0]);
    const b = pointersRef.current.get(p.ids[1]);
    if (!a || !b) { layer.style.transform = ""; return; }
    const f = pinchFrame(p.start, [a, b], p.origin, ZOOM_MIN / p.zoom, ZOOM_MAX / p.zoom);
    const z = clamp(p.zoom * f.scale, ZOOM_MIN, ZOOM_MAX);
    const anchor = { frac: p.frac, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    if (Math.abs(z - p.zoom) < 1e-4) {
      // Only panned: drop the transform and scroll the same point under the fingers now.
      layer.style.transform = "";
      scrollToAnchor(anchor);
      return;
    }
    pendingAnchorRef.current = anchor;
    setZoom(z);
  };

  const startPinch = (state: GestureState) => {
    const s = snapRef.current;
    const layer = layerRef.current;
    const a = pointersRef.current.get(state.pointers[0]);
    const b = pointersRef.current.get(state.pointers[1]);
    if (!s || !layer || !a || !b) return;
    const r = layer.getBoundingClientRect();
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    layer.style.transformOrigin = "0 0";
    s.pinch = {
      ids: [state.pointers[0], state.pointers[1]], start: [a, b], origin: { x: r.left, y: r.top }, zoom,
      frac: { x: (m.x - r.left) / Math.max(r.width, 1), y: (m.y - r.top) / Math.max(r.height, 1) },
    };
  };

  const dispatch = (ev: GestureEvent, fresh?: Snap) => {
    const prev = stateRef.current;
    const { state, effects } = reduce(prev, ev);
    stateRef.current = state;
    for (const fx of effects) {
      if (fx === "begin" && fresh) {
        snapRef.current = fresh;
        if (state.kind === "block-drag") onDrag(fresh.start.x); // a press moves the wipe there, as before
      } else if (fx === "restore") {
        // A click (or a press under the slop) on the wipe leaves it where it was pressed; only a
        // cancel or a second finger puts it back.
        const tapOnWipe = ev.type === "up" && prev.kind === "block-drag" && effects.includes("tap");
        if (!tapOnWipe) restore(prev.kind, snapRef.current);
      }
      else if (fx === "commit" && prev.kind === "pinch-zoom") commitPinch(snapRef.current);
      else if (fx === "pinch") startPinch(state);
    }
    if (state.kind === "idle" && prev.kind !== "idle") {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
      snapRef.current = null;
    }
  };

  const owned = (id: number) => stateRef.current.pointers.includes(id);

  // A gesture interrupted by closing the view, leaving the tab or the window losing focus is
  // cancelled, and no pointer outlives it, so the next press after reopening starts fresh.
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  useEffect(() => {
    const reset = () => {
      dispatchRef.current({ type: "cancel" });
      pointersRef.current.clear();
    };
    if (!compareOpen) {
      reset();
      return;
    }
    const onHidden = () => { if (document.hidden) reset(); };
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [compareOpen]);

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    const body = bodyRef.current;
    if (!body) return;
    const pos = { x: e.clientX, y: e.clientY };
    pointersRef.current.set(e.pointerId, pos);
    const onWipe = !!(e.target as HTMLElement).closest("[data-wipe]");
    const fresh: Snap = { start: pos, divider, scroll: { x: body.scrollLeft, y: body.scrollTop }, pinch: null };
    dispatch({ type: "down", pointerId: e.pointerId, target: onWipe ? "block" : "canvas", pointerType: e.pointerType, button: e.button }, fresh);
    if (owned(e.pointerId)) {
      e.preventDefault();
      capturePointer(body, e.pointerId);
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
    if (!st.moved && st.kind !== "pinch-zoom" && Math.hypot(pos.x - s.start.x, pos.y - s.start.y) > tapSlop(e.pointerType)) {
      dispatch({ type: "move", pointerId: e.pointerId, pastSlop: true });
    }
    if (!frameRef.current) frameRef.current = requestAnimationFrame(frame);
  };
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (owned(e.pointerId)) {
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

  const zoomOut = () => setZoom([...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? ZOOM_MIN);
  const zoomIn = () => setZoom(ZOOMS.find((z) => z > zoom + 0.01) ?? ZOOM_MAX);

  const pageSelect = (className: string) => (
    <Select value={String(page)} onChange={(v) => setPage(Number(v))} className={className}>
      {Array.from({ length: doc?.page_count ?? 0 }).map((_, i) => (
        <option key={i} value={i}>Page {i + 1}</option>
      ))}
    </Select>
  );
  // Header controls; what doesn't fit beside the title moves into More (zoom stays longest).
  const items = [
    ...(doc && doc.page_count > 1 ? [{ id: "page", priority: 2 }] : []),
    ...(phone ? [] : [{ id: "mode", priority: 3 }]),
    { id: "zoom", priority: 4 },
  ];
  const { containerRef, measureRef, isHidden } = useToolbarOverflow(items, { gap: 8 });
  const bar = (id: string) => {
    if (id === "page") return pageSelect("w-28");
    if (id === "mode") {
      return (
        <SegmentedControl<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: "slider", label: <span className="flex items-center gap-1"><GitCompare size={13} /> Slider</span> },
            { value: "panels", label: <span className="flex items-center gap-1"><Columns3 size={13} /> Side by side</span> },
          ]}
        />
      );
    }
    return (
      <div className="flex items-center gap-0.5">
        <IconButton title="Zoom out" className="h-7 w-7" onClick={zoomOut}><Minus size={14} /></IconButton>
        <span className="text-[12px] font-semibold tabular-nums w-10 text-center">{Math.round(zoom * 100)}%</span>
        <IconButton title="Zoom in" className="h-7 w-7" onClick={zoomIn}><Plus size={14} /></IconButton>
      </div>
    );
  };
  const menu = (id: string) => {
    if (id === "page") {
      return (
        <label key={id} className="flex items-center gap-2 px-3 py-1 text-[12.5px] font-semibold text-[var(--text)]">
          <span className="shrink-0">Page</span>
          {pageSelect("flex-1 min-w-0")}
        </label>
      );
    }
    if (id === "mode") {
      return (
        <div key={id} className="contents">
          <MenuItem icon={<GitCompare size={15} />} checked={mode === "slider"} onClick={() => setMode("slider")}>Slider</MenuItem>
          <MenuItem icon={<Columns3 size={15} />} checked={mode === "panels"} onClick={() => setMode("panels")}>Side by side</MenuItem>
        </div>
      );
    }
    return (
      <div key={id} className="contents">
        <MenuItem icon={<Minus size={15} />} onClick={zoomOut}>Zoom out ({Math.round(zoom * 100)}%)</MenuItem>
        <MenuItem icon={<Plus size={15} />} onClick={zoomIn}>Zoom in</MenuItem>
      </div>
    );
  };
  const hiddenItems = items.filter((it) => isHidden(it.id));

  if (!compareOpen) return null;

  // One image (with its failed regions when cleaned): the phone's single view.
  const single = (variant: Tab) => {
    if (!doc) return null;
    const label = variant === "original" ? "Original artwork" : "Cleaned artwork";
    return (
      <div ref={layerRef} className="mx-auto" style={{ width: `${zoom * 100}%` }}>
        <div className="relative w-full bg-white shadow-[var(--shadow-card)]" style={{ aspectRatio: `${ratio}` }}>
          <VariantImage docId={doc.id} page={page} variant={variant} label={label} />
          {variant === "cleaned" ? <FailedRegions blocks={failed} pw={pw} ph={ph} /> : null}
        </div>
      </div>
    );
  };

  return (
    <div className={cn("fixed inset-0 z-40 flex flex-col", !phone && "bg-black/55")}>
      <div
        className={cn(
          "flex flex-col bg-white overflow-hidden",
          phone
            ? "w-full h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            : "m-auto w-[min(1100px,94vw)] h-[min(760px,92vh)] rounded-[var(--radius-card)] shadow-[var(--shadow-float)]",
        )}
      >
        {/* header */}
        <div className="flex items-center gap-3 h-11 min-h-11 px-3 border-b border-[var(--border)] bg-[var(--bg-app)]">
          <GitCompare size={16} className="text-[var(--accent)] shrink-0" />
          <span className="font-bold text-[13.5px] truncate min-w-0">{phone ? "Compare" : "Before / after comparison"}</span>
          <div className="relative flex-1 min-w-0">
            <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
              <div ref={measureRef} className={cn(MEASURE_ROW_CLASS, "w-max gap-2")}>
                {items.map((it) => <div key={it.id} data-overflow-id={it.id} className="flex items-center shrink-0">{bar(it.id)}</div>)}
              </div>
            </div>
            <div ref={containerRef} className="flex items-center justify-end gap-2">
              {items.filter((it) => !isHidden(it.id)).map((it) => <div key={it.id} className="flex items-center shrink-0">{bar(it.id)}</div>)}
              {hiddenItems.length > 0 ? <MoreMenu title="More compare options">{hiddenItems.map((it) => menu(it.id))}</MoreMenu> : null}
            </div>
          </div>
          <IconButton title="Close" onClick={() => setCompareOpen(false)}><X size={16} /></IconButton>
        </div>

        {/* body: touch-none so one finger pans and two pinch here, not in the browser */}
        <div
          ref={bodyRef}
          className="flex-1 min-h-0 overflow-auto overscroll-contain touch-none bg-[var(--bg-outer)] p-4"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={(e) => { if (owned(e.pointerId)) dispatch({ type: "cancel" }); }}
        >
          {!doc ? (
            <div className="h-full flex items-center justify-center text-[13px] text-[var(--muted)]">
              Load a document to compare the original and cleaned artwork.
            </div>
          ) : phone ? (
            <div className="flex flex-col items-center gap-3">
              {/* the tabs are buttons: keep their press out of the pan/pinch handler */}
              <div onPointerDown={(e) => e.stopPropagation()}>
                <SegmentedControl<Tab>
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "original", label: "Original" },
                    { value: "cleaned", label: "Cleaned" },
                  ]}
                />
              </div>
              <div className="w-full">{single(tab)}</div>
            </div>
          ) : mode === "panels" ? (
            <div ref={layerRef} className="min-w-full flex items-start justify-center gap-4" style={{ width: `${zoom * 100}%` }}>
              {([
                { variant: "original" as const, label: "Original artwork" },
                { variant: "cleaned" as const, label: "Cleaned artwork" },
                { variant: "personalized" as const, label: "Personalized preview" },
              ]).map((c) => (
                <div key={c.variant} className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                  <div className="text-[12px] font-semibold text-white/90">{c.label}</div>
                  <div className="relative w-full bg-white shadow-[var(--shadow-card)]" style={{ aspectRatio: `${ratio}` }}>
                    <VariantImage docId={doc.id} page={page} variant={c.variant} label={c.label} />
                    {/* failed-cleanup regions are meaningful against the cleaned art */}
                    {c.variant === "cleaned" ? <FailedRegions blocks={failed} pw={pw} ph={ph} /> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            // slider: cleaned underneath, original clipped on top, draggable divider
            <div className="flex flex-col items-center-safe gap-2">
              <div className="flex items-center gap-4 text-[12px] font-semibold text-white/90">
                <span>◀ Original</span><span>Cleaned ▶</span>
              </div>
              <div
                ref={(el) => { dragRef.current = el; layerRef.current = el; }}
                data-wipe
                className="relative bg-white shadow-[var(--shadow-card)] select-none"
                style={{ width: `${zoom * 100}%`, aspectRatio: `${ratio}` }}
              >
                {/* cleaned (bottom) */}
                <VariantImage docId={doc.id} page={page} variant="cleaned" label="Cleaned artwork" />
                <FailedRegions blocks={failed} pw={pw} ph={ph} />
                {/* original (top, clipped to the left of the divider) */}
                <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - divider}% 0 0)` }}>
                  <VariantImage docId={doc.id} page={page} variant="original" label="Original artwork" />
                </div>
                {/* divider handle: a 44px-wide invisible strip takes the press; the line stays 2px */}
                <div
                  className="absolute top-0 bottom-0 -ml-px w-0.5 bg-[var(--accent)] cursor-ew-resize before:absolute before:inset-y-0 before:-left-[21px] before:w-[44px] before:content-['']"
                  style={{ left: `${divider}%` }}
                >
                  <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-6 w-6 pointer-coarse:h-11 pointer-coarse:w-11 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shadow">
                    <GitCompare size={12} />
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* footer legend */}
        <div className="flex items-center gap-3 h-9 min-h-9 px-3 border-t border-[var(--border)] bg-white text-[12px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <span className="h-2.5 w-2.5 rounded-[2px] shrink-0" style={{ background: RED.color }} /> Failed cleanup / needs review
          </span>
          <span className={cn("ml-auto shrink-0 text-[var(--faint)]", failed.length === 0 && "opacity-60")}>
            {failed.length} region{failed.length === 1 ? "" : "s"} flagged on this page
          </span>
        </div>
      </div>
    </div>
  );
}
