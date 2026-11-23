// Keyboard rules for the tutorial on the web (pure: no React, no DOM access except through the small objects passed in).
//
// While the tutorial is dimming a screen:
//  - Left / Right arrow = Back / Next, on INFORMATION steps only (a "tap the glowing button" step is answered by tapping or pressing Enter on the glowing control);
//  - Escape asks "Skip the tutorial?" (a confirmation, so nobody skips by accident); Escape again, or "Keep going", closes the question;
//  - Tab stays inside the tutorial (see nextFocus), so the real controls behind the dim layer cannot be reached from the keyboard;
//  - nothing happens while the player is typing in a text field, or when Ctrl / Alt / Cmd is held (browser shortcuts keep working).

export type TutorialKeyAction = 'next' | 'back' | 'ask-skip' | 'close-ask' | null;

export type KeyLike = {
  key?: string;
  target?: unknown;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
};

export type KeyContext = {
  // 'info' steps answer the arrow keys; 'tap' steps do not.
  kind: 'info' | 'tap';
  hasBack: boolean;
  // The "Skip the tutorial?" question is open.
  asking: boolean;
  // The practice step before the practice is done: the Right arrow must not move on (Left still goes back).
  nextBlocked?: boolean;
};

// A text field (or anything editable): typing must never be taken over.
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const t = target as { tagName?: unknown; isContentEditable?: unknown; getAttribute?: (name: string) => string | null };
  const tag = typeof t.tagName === 'string' ? t.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (t.isContentEditable === true) return true;
  const editable = typeof t.getAttribute === 'function' ? t.getAttribute('contenteditable') : null;
  return editable === '' || editable === 'true';
}

export function tutorialKeyAction(event: KeyLike, context: KeyContext): TutorialKeyAction {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (isEditableTarget(event.target)) return null;
  const key = event.key;
  if (key === 'Escape' || key === 'Esc') return context.asking ? 'close-ask' : 'ask-skip';
  if (context.asking || context.kind !== 'info') return null;
  if (key === 'ArrowRight') return context.nextBlocked ? null : 'next';
  if (key === 'ArrowLeft') return context.hasBack ? 'back' : null;
  return null;
}

// Where Tab / Shift+Tab goes next so the focus never leaves the tutorial: `count` focusable controls inside it, `current` is the index of the one that has focus (-1 when the focus is
// somewhere else, for example behind the dim layer). Returns the index to focus, or null when there is nothing to focus.
export function nextFocusIndex(count: number, current: number, backwards: boolean): number | null {
  if (count <= 0) return null;
  if (current < 0 || current >= count) return backwards ? count - 1 : 0;
  if (backwards) return current === 0 ? count - 1 : current - 1;
  return current === count - 1 ? 0 : current + 1;
}

// The controls inside the tutorial that the keyboard can reach, in page order (DOM only: a minimal structural type keeps it testable).
type FocusRoot = { querySelectorAll?: (selector: string) => ArrayLike<unknown> };
const FOCUSABLE = 'button, [role="button"], a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function focusableWithin(root: unknown): unknown[] {
  const r = root as FocusRoot | null;
  if (!r || typeof r.querySelectorAll !== 'function') return [];
  return Array.from(r.querySelectorAll(FOCUSABLE)).filter((node) => {
    const n = node as { disabled?: boolean; getAttribute?: (name: string) => string | null };
    return !n.disabled && n.getAttribute?.('aria-hidden') !== 'true' && n.getAttribute?.('tabindex') !== '-1';
  });
}
