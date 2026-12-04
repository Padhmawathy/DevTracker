/** Decides whether a finger movement was a sideways swipe between sections. */

const MIN_DISTANCE = 60;
const MAX_DURATION_MS = 800;
/** A slower drag counts once it has pulled the section this far across. */
const FAR = 0.35;
/** Swipes from the very edge belong to Android's Back gesture. */
const EDGE = 24;

export interface Point {
  x: number;
  y: number;
  time: number;
}

export function fromEdge(x: number, width: number): boolean {
  return x < EDGE || x > width - EDGE;
}

/**
 * 1 = go to the next section (finger moved left), -1 = previous, 0 = not a swipe.
 * `sideways` says the finger was already seen to be moving sideways, so a thumb
 * drifting up or down afterwards no longer matters.
 */
export function swipeStep(start: Point, end: Point, width: number, sideways = false): -1 | 0 | 1 {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (fromEdge(start.x, width)) return 0;
  const distance = Math.abs(dx);
  if (distance < MIN_DISTANCE) return 0;
  if (end.time - start.time > MAX_DURATION_MS && distance < width * FAR) return 0;
  // Mostly vertical movements are scrolling.
  if (!sideways && distance < Math.abs(dy) * 1.7) return 0;
  return dx < 0 ? 1 : -1;
}
