// Block-geometry helpers shared by the canvas (drag/resize) and the inspector
// (numeric X/Y/W/H + Place). All rects are in PDF points, top-left origin —
// the same frame as DetectedBlock.rect and the backend's clamp in api.save_blocks.
import type { Rect } from "./api";

export const PT_PER_IN = 72;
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

/** The safe-area rect inset by `marginIn` inches on every side (null margin ⇒ full page). */
export function safeRect(pageW: number, pageH: number, marginIn: number | null): Rect {
  const m = (marginIn ?? 0) * PT_PER_IN;
  const x = Math.min(m, pageW / 2);
  const y = Math.min(m, pageH / 2);
  return { x, y, w: Math.max(pageW - 2 * x, MIN_DIM_PT), h: Math.max(pageH - 2 * y, MIN_DIM_PT) };
}

export type PlaceMode = "fill" | "left" | "right" | "fullWidth";

/** Compute a new rect for a "Place" action relative to the safe area, preserving height where sensible. */
export function placeRect(r: Rect, pageW: number, pageH: number, marginIn: number | null, mode: PlaceMode): Rect {
  const s = safeRect(pageW, pageH, marginIn);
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
