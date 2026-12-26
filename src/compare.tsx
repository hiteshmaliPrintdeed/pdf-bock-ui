// Before/after comparison view. Staff open this to inspect the source repair
// before downloading the OPS ZIP: original vs cleaned artwork (overlay slider or
// side-by-side), the personalized preview, zoom, and failed-cleanup regions
// highlighted in red over the image.
import { useCallback, useMemo, useRef, useState } from "react";
import { X, GitCompare, Columns3, Minus, Plus } from "lucide-react";
import { IconButton, SegmentedControl, Select, cn } from "./ui";
import { previewUrl, type DetectedBlock, type PreviewVariant } from "./api";
import { cleanupFailed, RED } from "./roles";
import { useDoc } from "./store";

type Mode = "slider" | "panels";
const ZOOMS = [1, 2, 4] as const;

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

export function Compare() {
  const { doc, page, setPage, compareOpen, setCompareOpen } = useDoc();
  const [mode, setMode] = useState<Mode>("slider");
  const [zoom, setZoom] = useState<number>(1);
  const [divider, setDivider] = useState(50); // % for the before/after slider
  const dragRef = useRef<HTMLDivElement>(null);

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

  if (!compareOpen) return null;

  const zoomIdx = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black/55">
      <div className="m-auto w-[min(1100px,94vw)] h-[min(760px,92vh)] flex flex-col bg-white rounded-[var(--radius-card)] shadow-[var(--shadow-float)] overflow-hidden">
        {/* header */}
        <div className="flex items-center gap-3 h-11 px-3 border-b border-[var(--border)] bg-[var(--bg-app)]">
          <GitCompare size={16} className="text-[var(--accent)]" />
          <span className="font-bold text-[13.5px]">Before / after comparison</span>
          {doc && doc.page_count > 1 ? (
            <Select value={String(page)} onChange={(v) => setPage(Number(v))} className="w-28 ml-1">
              {Array.from({ length: doc.page_count }).map((_, i) => (
                <option key={i} value={i}>Page {i + 1}</option>
              ))}
            </Select>
          ) : null}
          <div className="ml-auto flex items-center gap-2">
            <SegmentedControl<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { value: "slider", label: <span className="flex items-center gap-1"><GitCompare size={13} /> Slider</span> },
                { value: "panels", label: <span className="flex items-center gap-1"><Columns3 size={13} /> Side by side</span> },
              ]}
            />
            {/* zoom */}
            <div className="flex items-center gap-0.5">
              <IconButton title="Zoom out" className="h-7 w-7" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIdx - 1)])}><Minus size={14} /></IconButton>
              <span className="text-[12px] font-semibold tabular-nums w-10 text-center">{zoom * 100}%</span>
              <IconButton title="Zoom in" className="h-7 w-7" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIdx + 1)])}><Plus size={14} /></IconButton>
            </div>
            <IconButton title="Close" onClick={() => setCompareOpen(false)}><X size={16} /></IconButton>
          </div>
        </div>

        {/* body */}
        <div className="flex-1 min-h-0 overflow-auto bg-[var(--bg-outer)] p-4">
          {!doc ? (
            <div className="h-full flex items-center justify-center text-[13px] text-[var(--muted)]">
              Load a document to compare the original and cleaned artwork.
            </div>
          ) : mode === "panels" ? (
            <div className="min-w-full flex items-start justify-center gap-4" style={{ width: `${zoom * 100}%` }}>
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
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-4 text-[12px] font-semibold text-white/90">
                <span>◀ Original</span><span>Cleaned ▶</span>
              </div>
              <div
                ref={dragRef}
                className="relative bg-white shadow-[var(--shadow-card)] select-none"
                style={{ width: `${zoom * 100}%`, aspectRatio: `${ratio}` }}
                onPointerMove={(e) => { if (e.buttons === 1) onDrag(e.clientX); }}
                onPointerDown={(e) => onDrag(e.clientX)}
              >
                {/* cleaned (bottom) */}
                <VariantImage docId={doc.id} page={page} variant="cleaned" label="Cleaned artwork" />
                <FailedRegions blocks={failed} pw={pw} ph={ph} />
                {/* original (top, clipped to the left of the divider) */}
                <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - divider}% 0 0)` }}>
                  <VariantImage docId={doc.id} page={page} variant="original" label="Original artwork" />
                </div>
                {/* divider handle */}
                <div
                  className="absolute top-0 bottom-0 -ml-px w-0.5 bg-[var(--accent)] cursor-ew-resize"
                  style={{ left: `${divider}%` }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  }}
                  onPointerMove={(e) => { if (e.buttons === 1) onDrag(e.clientX); }}
                >
                  <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shadow">
                    <GitCompare size={12} />
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* footer legend */}
        <div className="flex items-center gap-3 h-9 px-3 border-t border-[var(--border)] bg-white text-[12px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: RED.color }} /> Failed cleanup / needs review
          </span>
          <span className={cn("ml-auto text-[var(--faint)]", failed.length === 0 && "opacity-60")}>
            {failed.length} region{failed.length === 1 ? "" : "s"} flagged on this page
          </span>
        </div>
      </div>
    </div>
  );
}
