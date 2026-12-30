// Pointer-gesture state machine shared by the canvas and the Compare view. Pure: no React, no DOM.
// The caller feeds pointer events in, keeps the pointer positions and the start snapshot (block
// rects, scroll, zoom) in a ref, and performs the effects each transition returns.
//
//   idle ──down on block──▶ block-drag ─┐
//        ──down on handle─▶ block-resize├─second pointer down─▶ pinch-zoom ──either finger up──▶ idle
//        ──down on empty──▶ canvas-pan ─┘
//
// One gesture at a time. A second pointer cancels a drag or resize (its preview is restored, no
// undo entry) before the pinch starts; lifting one pinch finger ends in idle, never in a pan, so the
// page doesn't jump to the remaining finger. Cancel (pointercancel, lost capture, blur, a hidden tab,
// Escape) restores the snapshot from any state.

export type GestureKind = "idle" | "block-drag" | "block-resize" | "canvas-pan" | "pinch-zoom";
export type HitTarget = "block" | "handle" | "canvas";

export interface GestureState {
  kind: GestureKind;
  /** Pointers the active gesture owns: one, or two while pinching. */
  pointers: number[];
  /** The owned pointer has travelled past the tap slop. */
  moved: boolean;
}

export const IDLE: GestureState = { kind: "idle", pointers: [], moved: false };

export type GestureEvent =
  | {
      type: "down";
      pointerId: number;
      target: HitTarget;
      pointerType: string;
      /** PointerEvent.button: 0 primary, 1 middle. */
      button: number;
      /** Space is held (Space+drag pans with a mouse or pen). */
      space?: boolean;
    }
  | { type: "move"; pointerId: number; pastSlop: boolean }
  | { type: "up"; pointerId: number }
  | { type: "longpress"; pointerId: number }
  | { type: "cancel" };

export type GestureEffect =
  /** A one-pointer gesture started: take the start snapshot. */
  | "begin"
  /** The owned pointer passed the tap slop (stop the long-press timer). */
  | "moved"
  /** Put back what the live preview changed (rects, scroll, transform); no history entry. */
  | "restore"
  /** The gesture completed: commit it once (one undo entry for a drag or resize). */
  | "commit"
  /** Released without moving: a tap (select, or deselect on empty page). */
  | "tap"
  /** A pinch started with the two owned pointers: take the pinch snapshot. */
  | "pinch"
  /** A long press on a block: add it to the selection. */
  | "select-add";

export interface Transition {
  state: GestureState;
  effects: GestureEffect[];
}

const stay = (state: GestureState): Transition => ({ state, effects: [] });

export function reduce(state: GestureState, ev: GestureEvent): Transition {
  switch (ev.type) {
    case "down": {
      if (state.kind === "pinch-zoom") return stay(state); // a third finger is ignored
      if (state.kind !== "idle") {
        // A second pointer turns any one-pointer gesture into a pinch.
        const pointers = [state.pointers[0], ev.pointerId];
        const undo: GestureEffect[] = state.kind === "canvas-pan" ? [] : ["restore"];
        return { state: { kind: "pinch-zoom", pointers, moved: false }, effects: [...undo, "pinch"] };
      }
      const begin = (kind: GestureKind): Transition => ({
        state: { kind, pointers: [ev.pointerId], moved: false },
        effects: ["begin"],
      });
      const mouseLike = ev.pointerType === "mouse" || ev.pointerType === "pen";
      if (mouseLike && ev.button === 1) return begin("canvas-pan");
      if (ev.button !== 0) return stay(state);
      if (mouseLike && ev.space) return begin("canvas-pan");
      if (ev.target === "handle") return begin("block-resize");
      if (ev.target === "block") return begin("block-drag");
      // A mouse press on empty page selects nothing, as a click always has; touch pans instead.
      if (ev.pointerType === "mouse") return { state, effects: ["tap"] };
      return begin("canvas-pan");
    }
    case "move": {
      if (!state.pointers.includes(ev.pointerId) || state.moved || !ev.pastSlop) return stay(state);
      return { state: { ...state, moved: true }, effects: ["moved"] };
    }
    case "up": {
      if (!state.pointers.includes(ev.pointerId)) return stay(state);
      if (state.kind === "pinch-zoom") return { state: IDLE, effects: ["commit"] };
      return { state: IDLE, effects: state.moved ? ["commit"] : ["restore", "tap"] };
    }
    case "longpress": {
      if (state.kind !== "block-drag" || state.moved || state.pointers[0] !== ev.pointerId) return stay(state);
      return { state: IDLE, effects: ["restore", "select-add"] };
    }
    case "cancel": {
      if (state.kind === "idle") return stay(state);
      return { state: IDLE, effects: ["restore"] };
    }
  }
}

/* ── Geometry helpers for pinch / anchored zoom ─────────────────────────── */

export interface Pt { x: number; y: number }

export const midpoint = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const distance = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Movement past this many px turns a press into a drag (fingers wobble more than a mouse). */
export const tapSlop = (pointerType: string): number => (pointerType === "mouse" ? 3 : 8);

/**
 * The live pinch as a `translate(tx, ty) scale(scale)` (transform-origin 0 0) on a layer whose
 * top-left was at `origin` when the pinch began: the point under the starting midpoint follows the
 * fingers' midpoint, so moving both fingers pans and spreading them zooms around them. `scale` is
 * relative to the start and clamped to [minScale, maxScale].
 */
export function pinchFrame(
  start: [Pt, Pt],
  now: [Pt, Pt],
  origin: Pt,
  minScale: number,
  maxScale: number,
): { scale: number; tx: number; ty: number } {
  const d0 = Math.max(distance(start[0], start[1]), 1);
  const scale = clamp(distance(now[0], now[1]) / d0, minScale, maxScale);
  const m0 = midpoint(start[0], start[1]);
  const m = midpoint(now[0], now[1]);
  return {
    scale,
    tx: m.x - origin.x - (m0.x - origin.x) * scale,
    ty: m.y - origin.y - (m0.y - origin.y) * scale,
  };
}

/** One Ctrl+wheel / trackpad-pinch event as a zoom factor (a mouse notch is clamped to ±28%). */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-clamp(px, -25, 25) * 0.01);
}
