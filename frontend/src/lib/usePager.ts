import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSwipeTabs } from "./useSwipeTabs";

interface Peek<K> {
  /** The section it was pulled from; a peek is stale once that changes. */
  from: K;
  side: -1 | 1;
  /** How far down the page was scrolled, so the neighbour appears from its top. */
  top: number;
}

export interface Pane<K> {
  key: K;
  /** 0 = the section being shown, -1 / 1 = the one beside it. */
  side: -1 | 0 | 1;
  top: number;
  /** Arrived by swiping, so its cards shouldn't also rise. */
  swiped: boolean;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const shift = (x: number) => ({ transform: `translateX(${x}px)` });
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Sections that turn like pages: while a finger drags, the neighbouring section
 * sits beside the current one and both move together. Attach `track` to the
 * element holding the panes and `swipe` to the area that takes touches.
 */
export function usePager<K extends string>(keys: K[], current: K, onChange: (next: K) => void) {
  const track = useRef<HTMLElement>(null);
  const dragged = useRef(0);
  const leaving = useRef(false);
  const motion = useRef<Animation | null>(null);
  const [peek, setPeek] = useState<Peek<K> | null>(null);
  const [slid, setSlid] = useState<K | null>(null);

  // Leaving a section by any other route forgets how it was reached.
  if (slid !== null && slid !== current) setSlid(null);

  const neighbour = (side: -1 | 1): K | undefined => keys[keys.indexOf(current) + side];

  function show(side: -1 | 1) {
    setPeek((p) => (p && p.from === current && p.side === side ? p : { from: current, side, top: window.scrollY }));
  }

  function stop() {
    motion.current?.cancel();
    motion.current = null;
  }

  // A tab tapped in the middle of a movement ends it.
  useLayoutEffect(() => {
    const el = track.current;
    return () => {
      stop();
      leaving.current = false;
      dragged.current = 0;
      if (el) el.style.transform = "";
    };
  }, [current]);

  /** Follows the finger, with resistance where there is nowhere to go. 0 = let go. */
  function drag(dx: number) {
    const el = track.current;
    if (!el || leaving.current || reducedMotion()) return;
    if (dx === 0) {
      el.style.transform = "";
      if (!dragged.current) return setPeek(null);
      const back = el.animate([shift(dragged.current), shift(0)], { duration: 240, easing: EASE });
      back.onfinish = () => setPeek(null);
      motion.current = back;
      dragged.current = 0;
      return;
    }
    stop();
    const side = dx < 0 ? 1 : -1;
    const open = neighbour(side) !== undefined;
    if (open) show(side);
    else setPeek(null);
    dragged.current = open ? dx : dx * 0.2;
    el.style.transform = shift(dragged.current).transform;
  }

  /** Finishes the turn from wherever the finger left it. */
  function step(side: -1 | 1) {
    if (leaving.current) return;
    const next = neighbour(side);
    if (next === undefined) return drag(0);
    const el = track.current;
    if (!el || reducedMotion()) return onChange(next);
    stop();
    // A quick flick may end before the neighbour has been drawn.
    flushSync(() => show(side));
    const width = el.offsetWidth;
    const from = dragged.current;
    const to = -side * width;
    const duration = Math.max(160, Math.min(300, (Math.abs(to - from) / width) * 340));
    const turn = el.animate([shift(from), shift(to)], { duration, easing: EASE, fill: "forwards" });
    motion.current = turn;
    el.style.transform = "";
    dragged.current = 0;
    leaving.current = true;
    turn.onfinish = () => {
      // The neighbour becomes the section shown, in the same frame the track resets.
      flushSync(() => {
        setSlid(next);
        setPeek(null);
        onChange(next);
      });
      turn.cancel();
    };
  }

  const swipe = useSwipeTabs(step, drag);

  const beside = peek && peek.from === current ? neighbour(peek.side) : undefined;
  // Kept in tab order so a pane is never moved in the page, which would restart its animations.
  const panes: Pane<K>[] = keys
    .filter((key) => key === current || key === beside)
    .map((key) => {
      const side = key === current ? 0 : peek!.side;
      return { key, side, top: side === 0 ? 0 : peek!.top, swiped: side !== 0 || slid === key };
    });

  return { track, swipe, panes };
}
