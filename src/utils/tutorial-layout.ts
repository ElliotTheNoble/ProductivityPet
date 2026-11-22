// Pure geometry for the tutorial: where the dim panels go around the highlighted control, and where the message bubble and its arrow go. No React,
// no measuring: the caller passes the REAL measured rectangle of the control and the window, so nothing is ever positioned from a fixed guess.

export type Rect = { x: number; y: number; width: number; height: number };
export type Insets = { top: number; bottom: number; left: number; right: number };
export type Size = { width: number; height: number };
export type Side = 'below' | 'above' | 'right' | 'left' | 'center';

export const SPOT_PADDING = 6;
export const BUBBLE_MARGIN = 12;
export const ARROW_SIZE = 34;
const GAP = 8;

// The highlighted area: the control grown by a little padding, kept inside the window, and no taller than `maxHeightFraction` of the window.
export function spotlightRect(target: Rect, win: Size, maxHeightFraction = 1): Rect {
  const x = Math.max(0, target.x - SPOT_PADDING);
  const y = Math.max(0, target.y - SPOT_PADDING);
  const right = Math.min(win.width, target.x + target.width + SPOT_PADDING);
  const bottom = Math.min(win.height, target.y + target.height + SPOT_PADDING);
  const height = Math.min(bottom - y, Math.round(win.height * maxHeightFraction));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, height) };
}

// A rectangle counts as visible when it has a size and at least part of it is inside the window.
export function isRectVisible(rect: Rect | null, win: Size): rect is Rect {
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  return rect.x < win.width && rect.y < win.height && rect.x + rect.width > 0 && rect.y + rect.height > 0;
}

// The four dim panels around the hole (top, bottom, left, right): together they cover the whole window except the highlighted area.
export function dimPanels(hole: Rect, win: Size): Rect[] {
  const bottom = hole.y + hole.height;
  const right = hole.x + hole.width;
  return [
    { x: 0, y: 0, width: win.width, height: hole.y },
    { x: 0, y: bottom, width: win.width, height: Math.max(0, win.height - bottom) },
    { x: 0, y: hole.y, width: hole.x, height: hole.height },
    { x: right, y: hole.y, width: Math.max(0, win.width - right), height: hole.height },
  ];
}

export type BubblePlacement = {
  side: Side;
  left: number;
  top: number;
  // Where the animated arrow sits (its top-left corner) and which way it points; null when the bubble is centred (no target).
  arrow: { left: number; top: number; direction: 'up' | 'down' | 'left' | 'right' } | null;
  // True when the bubble could not be placed clear of the highlighted area (a very large area in a very small window).
  overlaps: boolean;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function overlapsRect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

// Chooses the side of the highlighted area with room for the bubble (and the arrow between them), preferring below, then above, then the sides,
// and keeps the bubble inside the safe area. With no highlighted area the bubble is centred.
export function placeBubble(hole: Rect | null, win: Size, insets: Insets, bubble: Size, forcedSide?: Side): BubblePlacement {
  const minLeft = insets.left + BUBBLE_MARGIN;
  const maxRight = win.width - insets.right - BUBBLE_MARGIN;
  const minTop = insets.top + BUBBLE_MARGIN;
  const maxBottom = win.height - insets.bottom - BUBBLE_MARGIN;
  const bubbleW = Math.min(bubble.width, maxRight - minLeft);

  if (!hole) {
    return {
      side: 'center',
      left: clamp((win.width - bubbleW) / 2, minLeft, maxRight - bubbleW),
      top: clamp((win.height - bubble.height) / 2, minTop, maxBottom - bubble.height),
      arrow: null,
      overlaps: false,
    };
  }

  const needV = bubble.height + ARROW_SIZE + GAP;
  const needH = bubbleW + ARROW_SIZE + GAP;
  const spaceBelow = maxBottom - (hole.y + hole.height);
  const spaceAbove = hole.y - minTop;
  const spaceRight = maxRight - (hole.x + hole.width);
  const spaceLeft = hole.x - minLeft;
  const centreX = hole.x + hole.width / 2;
  const centreY = hole.y + hole.height / 2;

  const candidates: { side: Side; space: number; need: number }[] = [
    { side: 'below', space: spaceBelow, need: needV },
    { side: 'above', space: spaceAbove, need: needV },
    { side: 'right', space: spaceRight, need: needH },
    { side: 'left', space: spaceLeft, need: needH },
  ];
  const forced = forcedSide ? candidates.find((c) => c.side === forcedSide) : undefined;
  const fitting = forced ?? candidates.find((c) => c.space >= c.need);
  // Nothing fits: take the side with the most room (and say so), so the message is still readable and the buttons still work.
  const chosen = fitting ?? candidates.reduce((best, c) => (c.space / c.need > best.space / best.need ? c : best));

  let left: number;
  let top: number;
  let arrow: BubblePlacement['arrow'];
  if (chosen.side === 'below' || chosen.side === 'above') {
    left = clamp(centreX - bubbleW / 2, minLeft, maxRight - bubbleW);
    const arrowLeft = clamp(centreX - ARROW_SIZE / 2, minLeft, maxRight - ARROW_SIZE);
    if (chosen.side === 'below') {
      const arrowTop = hole.y + hole.height + GAP;
      top = clamp(arrowTop + ARROW_SIZE, minTop, maxBottom - bubble.height);
      arrow = { left: arrowLeft, top: arrowTop, direction: 'up' };
    } else {
      const arrowTop = hole.y - GAP - ARROW_SIZE;
      top = clamp(arrowTop - bubble.height, minTop, maxBottom - bubble.height);
      arrow = { left: arrowLeft, top: arrowTop, direction: 'down' };
    }
  } else {
    top = clamp(centreY - bubble.height / 2, minTop, maxBottom - bubble.height);
    const arrowTop = clamp(centreY - ARROW_SIZE / 2, minTop, maxBottom - ARROW_SIZE);
    if (chosen.side === 'right') {
      const arrowLeft = hole.x + hole.width + GAP;
      left = clamp(arrowLeft + ARROW_SIZE, minLeft, maxRight - bubbleW);
      arrow = { left: arrowLeft, top: arrowTop, direction: 'left' };
    } else {
      const arrowLeft = hole.x - GAP - ARROW_SIZE;
      left = clamp(arrowLeft - bubbleW, minLeft, maxRight - bubbleW);
      arrow = { left: arrowLeft, top: arrowTop, direction: 'right' };
    }
  }
  const overlaps = overlapsRect({ x: left, y: top, width: bubbleW, height: bubble.height }, hole);
  return { side: chosen.side, left, top, arrow, overlaps };
}

const MIN_TRIMMED_SIDE = 56;

// When the message cannot sit clear of a large highlighted area (a row of cards on a phone held sideways), the highlighted area is TRIMMED on the side
// the message is on, so the message never covers it and what stays highlighted is fully visible. Every side is tried and the one that leaves the most
// highlighted area wins; an area already clear of the message is returned untouched.
export function placeBubbleAvoiding(hole: Rect | null, win: Size, insets: Insets, bubble: Size): { placement: BubblePlacement; hole: Rect | null } {
  const natural = placeBubble(hole, win, insets, bubble);
  if (!hole || !natural.overlaps) return { placement: natural, hole };
  const bubbleW = Math.min(bubble.width, win.width - insets.left - insets.right - 2 * BUBBLE_MARGIN);
  const reserve = ARROW_SIZE + GAP;
  let best: { placement: BubblePlacement; hole: Rect; area: number } | null = null;
  for (const side of ['below', 'above', 'right', 'left'] as const) {
    const first = placeBubble(hole, win, insets, bubble, side);
    let trimmed: Rect;
    if (side === 'below') trimmed = { ...hole, height: first.top - reserve - hole.y };
    else if (side === 'above') {
      const y = first.top + bubble.height + reserve;
      trimmed = { ...hole, y, height: hole.y + hole.height - y };
    } else if (side === 'right') trimmed = { ...hole, width: first.left - reserve - hole.x };
    else {
      const x = first.left + bubbleW + reserve;
      trimmed = { ...hole, x, width: hole.x + hole.width - x };
    }
    if (trimmed.height < MIN_TRIMMED_SIDE || trimmed.width < MIN_TRIMMED_SIDE) continue;
    const placement = placeBubble(trimmed, win, insets, bubble, side);
    if (placement.overlaps) continue;
    const area = trimmed.width * trimmed.height;
    if (!best || area > best.area) best = { placement, hole: trimmed, area };
  }
  return best ? { placement: best.placement, hole: best.hole } : { placement: natural, hole };
}

// Where a scroll view should scroll to so a highlighted item is fully on screen (used by a screen's "reveal", see @/utils/tutorial-targets.ts). All numbers are in window coordinates
// except `scrollTop` (the scroll view's current offset). `viewport` is the visible part of the scroll view (the window minus the header and the area the message needs).
// Returns the new scroll offset: unchanged when the item is already fully visible; otherwise the item's top edge is brought `margin` below the top of the viewport (or its bottom
// edge `margin` above the bottom when it is taller than the viewport, so its top stays in view). The result never goes below 0 or above `maxScroll` when that is given.
export function revealScrollTop(item: Rect, viewport: { top: number; height: number }, scrollTop: number, margin = 12, maxScroll?: number): number {
  const top = viewport.top + margin;
  const bottom = viewport.top + viewport.height - margin;
  let delta = 0;
  if (item.y < top) delta = item.y - top; // above the viewport: scroll up
  else if (item.y + item.height > bottom) delta = Math.min(item.y - top, item.y + item.height - bottom); // below it: scroll down, but never past the item's own top
  if (item.height > bottom - top && item.y >= top) delta = item.y - top; // taller than the viewport: show its top
  let next = scrollTop + delta;
  if (maxScroll !== undefined) next = Math.min(next, Math.max(0, maxScroll));
  return Math.max(0, Math.round(next));
}

// For a step that must never cover what it explains (the room cards): the message goes ABOVE the highlighted area, clear of it, and the area is left whole (not trimmed).
// `withArrow` keeps the pointing arrow between the message and the area; without it (the slim message) the message sits just above the area, centred. `fits` says whether the
// message really fits in the space above the area (inside the safe area); when it does not, the caller makes the message slimmer or falls back to placeBubbleAvoiding.
export function placeBubbleAbove(hole: Rect, win: Size, insets: Insets, bubble: Size, withArrow: boolean): { placement: BubblePlacement; fits: boolean } {
  const minTop = insets.top + BUBBLE_MARGIN;
  const need = bubble.height + GAP + (withArrow ? ARROW_SIZE : 0);
  const fits = hole.y - need >= minTop;
  if (withArrow) return { placement: placeBubble(hole, win, insets, bubble, 'above'), fits };
  const minLeft = insets.left + BUBBLE_MARGIN;
  const maxRight = win.width - insets.right - BUBBLE_MARGIN;
  const width = Math.min(bubble.width, maxRight - minLeft);
  const left = clamp((win.width - width) / 2, minLeft, maxRight - width);
  const top = Math.max(minTop, hole.y - GAP - bubble.height);
  return { placement: { side: 'above', left, top, arrow: null, overlaps: top + bubble.height > hole.y }, fits };
}
