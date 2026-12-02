import { useRef, type TouchEvent } from "react";
import { swipeStep, type Point } from "./swipe";

/** True where a sideways drag already means something else. */
function ownsSwipe(target: EventTarget | null): boolean {
  for (let el = target as Element | null; el; el = el.parentElement) {
    if (el.matches("input, textarea, select, [contenteditable='true']")) return true;
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** Touch handlers that call `onStep` when the person swipes left or right. */
export function useSwipeTabs(onStep: (step: -1 | 1) => void) {
  const start = useRef<Point | null>(null);

  return {
    onTouchStart(e: TouchEvent) {
      // An open editor or panel (see useBackClose) must not be swiped away.
      const blocked = e.touches.length !== 1 || window.history.state?.devtrackPanel || ownsSwipe(e.target);
      const t = e.touches[0];
      start.current = blocked ? null : { x: t.clientX, y: t.clientY, time: e.timeStamp };
    },
    onTouchEnd(e: TouchEvent) {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const t = e.changedTouches[0];
      const step = swipeStep(from, { x: t.clientX, y: t.clientY, time: e.timeStamp }, window.innerWidth);
      if (step !== 0) onStep(step);
    },
    onTouchCancel() {
      start.current = null;
    },
  };
}
