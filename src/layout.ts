// Responsive layout primitives: breakpoints, pointer type, and toolbar overflow.
// Breakpoints follow the GraphX design system (640 / 768 / 1024 / 1280; phone is < 640).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export const BP_PHONE_MAX = 640;   // width < 640 → phone
export const BP_TABLET_MAX = 1024; // 640 ≤ width < 1024 → tablet
export const BP_LAPTOP_MAX = 1280; // 1024 ≤ width < 1280 → laptop; ≥ 1280 → desktop

export type Breakpoint = "phone" | "tablet" | "laptop" | "desktop";

/** True while the media query matches; follows changes (rotation, window resize). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/** The current layout size class, from the viewport width. */
export function useBreakpoint(): Breakpoint {
  const phone = useMediaQuery(`(max-width: ${BP_PHONE_MAX - 0.02}px)`);
  const tablet = useMediaQuery(`(max-width: ${BP_TABLET_MAX - 0.02}px)`);
  const laptop = useMediaQuery(`(max-width: ${BP_LAPTOP_MAX - 0.02}px)`);
  if (phone) return "phone";
  if (tablet) return "tablet";
  if (laptop) return "laptop";
  return "desktop";
}

/** True on a touch-first device (finger-sized targets, gestures). */
export function useCoarsePointer(): boolean {
  return useMediaQuery("(pointer: coarse)");
}

/* ── Toolbar overflow ────────────────────────────────────────────────────
 * Moves the lowest-priority items of a toolbar into a "More" menu when they don't fit.
 *
 * The caller renders every item twice: once in a hidden measuring row (`measureRef`, class
 * MEASURE_ROW_CLASS, each child tagged `data-overflow-id`), always complete, so each item's natural
 * width is known; and once in the visible bar, skipping ids for which `isHidden(id)` is true, then a
 * More button when `hidden.size > 0`. The visible bar's container is `containerRef`; it must hold
 * only the items and the More button, so its width is the space available to them.
 *
 * The refs are callback refs, so a bar that mounts later (an overlay that opens) is picked up.
 * A ResizeObserver on both rows re-runs the fit (container resizes, browser zoom, rotation, a label
 * that changes width, fonts loading), at most once per animation frame. Bringing an item back needs
 * `hysteresis` px of slack, so items don't flicker between the bar and the menu at the boundary.
 */
export interface OverflowItem {
  id: string;
  /** Higher stays longer; the lowest priority moves to More first. */
  priority: number;
  /** Never moves to More (e.g. the primary action). */
  pinned?: boolean;
}

export function useToolbarOverflow(
  items: OverflowItem[],
  { moreWidth = 32, gap = 4, hysteresis = 8 }: { moreWidth?: number; gap?: number; hysteresis?: number } = {},
) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [meas, setMeas] = useState<HTMLDivElement | null>(null);
  const containerRef = useCallback((el: HTMLDivElement | null) => setBox(el), []);
  const measureRef = useCallback((el: HTMLDivElement | null) => setMeas(el), []);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const itemsKey = items.map((i) => `${i.id}:${i.priority}:${i.pinned ? 1 : 0}`).join("|");
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const fit = useCallback(() => {
    if (!box || !meas) return;
    const available = box.clientWidth;
    const widths = new Map<string, number>();
    meas.querySelectorAll<HTMLElement>("[data-overflow-id]").forEach((el) => {
      widths.set(el.dataset.overflowId!, el.getBoundingClientRect().width);
    });
    const list = itemsRef.current.filter((i) => widths.has(i.id));
    const width = (ids: string[]) =>
      ids.reduce((s, id) => s + (widths.get(id) ?? 0), 0) + Math.max(0, ids.length - 1) * gap;
    const all = list.map((i) => i.id);

    const next = new Set<string>();
    if (width(all) > available) {
      const movable = list.filter((i) => !i.pinned).sort((a, b) => a.priority - b.priority);
      for (const it of movable) {
        next.add(it.id);
        if (width(all.filter((id) => !next.has(id))) + gap + moreWidth <= available) break;
      }
    }
    const prev = hiddenRef.current;
    // Showing more items than now must fit with slack to spare, or the bar would oscillate.
    if (next.size < prev.size) {
      const need = width(all.filter((id) => !next.has(id))) + (next.size ? gap + moreWidth : 0) + hysteresis;
      if (need > available) return;
    }
    const same = next.size === prev.size && [...next].every((id) => prev.has(id));
    if (!same) setHidden(next);
  }, [box, meas, gap, moreWidth, hysteresis]);

  useLayoutEffect(() => {
    fit();
  }, [fit, itemsKey]);

  useEffect(() => {
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    };
    if (!box || !meas) return;
    const ro = new ResizeObserver(schedule);
    ro.observe(box);
    ro.observe(meas);
    meas.querySelectorAll("[data-overflow-id]").forEach((el) => ro.observe(el));
    let alive = true;
    document.fonts?.ready.then(() => { if (alive) schedule(); }).catch(() => undefined);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [fit, itemsKey]);

  const isHidden = useCallback((id: string) => hidden.has(id), [hidden]);
  return { containerRef, measureRef, hidden, isHidden };
}

/** Class for the hidden measuring row a toolbar renders for `useToolbarOverflow`. */
export const MEASURE_ROW_CLASS =
  "absolute left-0 top-0 invisible pointer-events-none flex items-center gap-1 whitespace-nowrap";
