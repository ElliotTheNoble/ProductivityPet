// The small pure rules of the first-pet chooser (see @/components/first-pet-screen.tsx): which pet is next, what counts as a swipe, and which keys move the pets. No React, no storage.

// A finger has to travel at least this far sideways (in pixels) to count as a swipe, and mostly sideways: a tap, a small wobble or a vertical scroll never moves the pets.
export const SWIPE_MIN_DISTANCE = 48;
const SWIPE_HORIZONTAL_BIAS = 1.5;

// Index of the pet `direction` steps away (-1 = previous, +1 = next), wrapping round: after the last pet comes the first, before the first comes the last.
export function stepIndex(index: number, direction: -1 | 1, count: number): number {
  if (!Number.isInteger(count) || count <= 0) return 0;
  const from = Number.isFinite(index) ? Math.trunc(index) : 0;
  return (((from + direction) % count) + count) % count;
}

// Index of the pet at `index`, kept inside 0..count-1 (wrapping), for a position picked directly (a dot).
export function wrapIndex(index: number, count: number): number {
  if (!Number.isInteger(count) || count <= 0) return 0;
  const from = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((from % count) + count) % count;
}

// What a finger movement means: +1 = the next pet (the finger moved LEFT, as when paging forward), -1 = the previous pet (the finger moved RIGHT), 0 = not a swipe.
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE) return 0;
  if (Math.abs(dx) < Math.abs(dy) * SWIPE_HORIZONTAL_BIAS) return 0;
  return dx < 0 ? 1 : -1;
}

// The arrow keys: left = previous pet, right = next pet; every other key does nothing here.
export function keyDirection(key: string): -1 | 0 | 1 {
  if (key === 'ArrowLeft') return -1;
  if (key === 'ArrowRight') return 1;
  return 0;
}

type TouchLike = { pageX?: number; pageY?: number };
type TouchEventLike = { nativeEvent?: (TouchLike & { touches?: ArrayLike<TouchLike>; changedTouches?: ArrayLike<TouchLike> }) | null };

// Where a touch event happened: the first touch of the event (a finger that just ended is in `changedTouches`), or the event's own position.
export function touchPoint(event: TouchEventLike, ending: boolean): { x: number; y: number } | null {
  const native = event?.nativeEvent;
  if (!native) return null;
  const list = ending ? native.changedTouches : native.touches;
  const first = list && list.length > 0 ? list[0] : native;
  const x = first?.pageX ?? native.pageX;
  const y = first?.pageY ?? native.pageY;
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
