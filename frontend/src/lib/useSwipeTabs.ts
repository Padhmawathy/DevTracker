import { useRef, type TouchEvent } from "react";
import { fromEdge, swipeStep, type Point } from "./swipe";

/** True where a sideways drag already means something else. */
function ownsSwipe(target: EventTarget | null): boolean {
  for (let el = target as Element | null; el; el = el.parentElement) {
    if (el.matches("input, textarea, select, [contenteditable='true']")) return true;
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Touch handlers that call `onStep` when the person swipes left or right.
 * `onDrag` follows a sideways finger meanwhile, and gets 0 when it lets go
 * without swiping.
 */
export function useSwipeTabs(onStep: (step: -1 | 1) => void, onDrag: (dx: number) => void) {
  const start = useRef<Point | null>(null);
  const axis = useRef<"x" | "y" | null>(null);

  function release() {
    start.current = null;
    if (axis.current === "x") onDrag(0);
    axis.current = null;
  }

  return {
    onTouchStart(e: TouchEvent) {
      // A second finger ends the swipe and puts the section back.
      if (e.touches.length !== 1) return release();
      const t = e.touches[0];
      // An open editor or panel (see useBackClose) must not be swiped away.
      const blocked = window.history.state?.devtrackPanel || fromEdge(t.clientX, window.innerWidth) || ownsSwipe(e.target);
      axis.current = null;
      start.current = blocked ? null : { x: t.clientX, y: t.clientY, time: e.timeStamp };
    },
    onTouchMove(e: TouchEvent) {
      const from = start.current;
      if (!from || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - from.x;
      const dy = e.touches[0].clientY - from.y;
      // Decide once whether this finger is scrolling or changing section,
      // splitting at 45 degrees as the browser does.
      if (!axis.current && Math.hypot(dx, dy) > 10) axis.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis.current === "x") onDrag(dx);
    },
    onTouchEnd(e: TouchEvent) {
      const from = start.current;
      if (!from) return;
      const t = e.changedTouches[0];
      const end = { x: t.clientX, y: t.clientY, time: e.timeStamp };
      const step = axis.current === "y" ? 0 : swipeStep(from, end, window.innerWidth, axis.current === "x");
      if (step === 0) return release();
      start.current = null;
      axis.current = null;
      onStep(step);
    },
    onTouchCancel: release,
  };
}
