/** Decides whether a finger movement was a sideways swipe between sections. */

const MIN_DISTANCE = 60;
const MAX_DURATION_MS = 800;
/** Swipes from the very edge belong to Android's Back gesture. */
const EDGE = 24;

export interface Point {
  x: number;
  y: number;
  time: number;
}

/** 1 = go to the next section (finger moved left), -1 = previous, 0 = not a swipe. */
export function swipeStep(start: Point, end: Point, width: number): -1 | 0 | 1 {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (start.x < EDGE || start.x > width - EDGE) return 0;
  if (end.time - start.time > MAX_DURATION_MS) return 0;
  // Mostly vertical movements are scrolling.
  if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.7) return 0;
  return dx < 0 ? 1 : -1;
}
