// Block-geometry helpers shared by the canvas (drag/resize) and the inspector
// (numeric X/Y/W/H + Place). All rects are in PDF points, top-left origin —
// the same frame as DetectedBlock.rect and the backend's clamp in api.save_blocks.
import type { PageBox, Rect } from "./api";

export const PT_PER_IN = 72;
export const PT_PER_MM = 72 / 25.4;

/**
 * The page's TrimBox as a top-left rect in MediaBox points — the same frame as block rects. Falls back
 * to the full page when the page has no TrimBox (or the box is degenerate).
 */
export function trimRectPt(pb?: PageBox | null): Rect {
  const W = pb?.width_pt || 0;
  const H = pb?.height_pt || 0;
  const full: Rect = { x: 0, y: 0, w: W, h: H };
  const t = pb?.trim;
  if (!pb || !t || t.length < 4) return full;
  const m = pb.media && pb.media.length >= 4 ? pb.media : [0, 0, W, H];
  const w = t[2] - t[0];
  const h = t[3] - t[1];
  if (!(w > 0 && h > 0)) return full;
  const x = Math.min(Math.max(t[0] - m[0], 0), W);
  const y = Math.min(Math.max(m[3] - t[3], 0), H);
  return { x, y, w: Math.min(w, W - x), h: Math.min(h, H - y) };
}

/** Smallest bleed margin (pt) between the TrimBox and the BleedBox (or MediaBox); 0 with no TrimBox. */
export function bleedPt(pb?: PageBox | null): number {
  const t = pb?.trim;
  if (!pb || !t || t.length < 4) return 0;
  const b = pb.bleed && pb.bleed.length >= 4
    ? pb.bleed
    : pb.media && pb.media.length >= 4 ? pb.media : [0, 0, pb.width_pt, pb.height_pt];
  return Math.max(0, Math.min(t[0] - b[0], t[1] - b[1], b[2] - t[2], b[3] - t[3]));
}
/** Smallest allowed block side (pt). Mirrors _MIN_BLOCK_DIM_PT on the backend. */
export const MIN_DIM_PT = 2;

/** Keep a rect valid and on-page: positive min size, non-negative origin, inside the media box. */
export function clampRect(r: Rect, pageW: number, pageH: number, minDim = MIN_DIM_PT): Rect {
  const w = Math.min(Math.max(r.w, minDim), pageW);
  const h = Math.min(Math.max(r.h, minDim), pageH);
  const x = Math.min(Math.max(r.x, 0), Math.max(pageW - w, 0));
  const y = Math.min(Math.max(r.y, 0), Math.max(pageH - h, 0));
  return { x, y, w, h };
}

/**
 * The safe-area rect inset by `marginIn` inches on every side of the trim (`trim` from trimRectPt;
 * omitted ⇒ the full page). A null margin ⇒ the trim itself.
 */
export function safeRect(pageW: number, pageH: number, marginIn: number | null, trim?: Rect): Rect {
  const t = trim ?? { x: 0, y: 0, w: pageW, h: pageH };
  const m = (marginIn ?? 0) * PT_PER_IN;
  const ix = Math.min(m, t.w / 2);
  const iy = Math.min(m, t.h / 2);
  return { x: t.x + ix, y: t.y + iy, w: Math.max(t.w - 2 * ix, MIN_DIM_PT), h: Math.max(t.h - 2 * iy, MIN_DIM_PT) };
}

export type PlaceMode = "fill" | "left" | "right" | "fullWidth";

/** Compute a new rect for a "Place" action relative to the (trim-inset) safe area, preserving height where sensible. */
export function placeRect(r: Rect, pageW: number, pageH: number, marginIn: number | null, mode: PlaceMode, trim?: Rect): Rect {
  const s = safeRect(pageW, pageH, marginIn, trim);
  switch (mode) {
    case "fill":
      return { ...s };
    case "fullWidth":
      return clampRect({ x: s.x, y: r.y, w: s.w, h: r.h }, pageW, pageH);
    case "left":
      return clampRect({ x: s.x, y: r.y, w: Math.min(r.w, s.w), h: r.h }, pageW, pageH);
    case "right":
      return clampRect({ x: s.x + s.w - Math.min(r.w, s.w), y: r.y, w: Math.min(r.w, s.w), h: r.h }, pageW, pageH);
  }
}

/** inches (2-dp) ⇄ points, for the numeric size/position inputs. */
export const ptToIn = (pt: number): number => Math.round((pt / PT_PER_IN) * 100) / 100;
export const inToPt = (inches: number): number => inches * PT_PER_IN;
