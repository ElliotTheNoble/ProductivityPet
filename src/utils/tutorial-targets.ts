import { useSyncExternalStore } from 'react';

import type { Rect } from '@/utils/tutorial-layout';
import type { ParentTutorialTargetId } from '@/utils/parent-tutorial-steps';
import type { TutorialTargetId as PlayerTargetId } from '@/utils/tutorial-steps';

// The registry serves the player tutorial AND the parent tutorial (13h-2): their target ids are different names, so one registry holds both without any overlap.
export type AnyTutorialTargetId = PlayerTargetId | ParentTutorialTargetId;
type TutorialTargetId = AnyTutorialTargetId;

// The tutorial's registry of real controls. A screen puts `ref={tutorialTarget('tab-tasks')}` on the actual button or area; while it is on screen
// the tutorial can ask for its REAL rectangle (nothing is positioned from a hardcoded number). The ref only remembers the node: it changes nothing
// about the control, and removing it (the screen leaves) simply forgets it.

type Measurable = {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

const nodes = new Map<TutorialTargetId, Measurable>();
const callbacks = new Map<TutorialTargetId, (node: unknown) => void>();
const listeners = new Set<() => void>();
let version = 0;

function changed(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

// A stable callback ref per id (a new function every render would detach and re-attach the node each time).
export function tutorialTarget(id: TutorialTargetId): (node: unknown) => void {
  let callback = callbacks.get(id);
  if (!callback) {
    callback = (node: unknown) => {
      if (node) {
        if (nodes.get(id) !== node) {
          nodes.set(id, node as Measurable);
          changed();
        }
      } else if (nodes.delete(id)) {
        changed();
      }
    };
    callbacks.set(id, callback);
  }
  return callback;
}

export function hasTutorialTarget(id: TutorialTargetId): boolean {
  return nodes.has(id);
}

// The control's rectangle in window coordinates, or null when it is not on screen (or cannot be measured).
export function measureTutorialTarget(id: TutorialTargetId): Promise<Rect | null> {
  const node = nodes.get(id);
  if (!node || typeof node.measureInWindow !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: Rect | null) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    try {
      node.measureInWindow!((x, y, width, height) => {
        finish(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(width) && Number.isFinite(height) ? { x, y, width, height } : null);
      });
    } catch {
      finish(null);
    }
    setTimeout(() => finish(null), 400); // a node that never answers must not hang the tutorial
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ---- reveal hooks ----
//
// A screen that scrolls (Stats) can register a "reveal" for a target: a function that scrolls that target into view. The tutorial calls it BEFORE it measures the target, so the glow
// never points at something that is off screen, and the player (who cannot scroll while the dim layer is up) is never stuck waiting for it. A reveal only moves the screen's own
// scroll position: it must not change any data. A reveal that is slow, throws or never answers is abandoned after REVEAL_TIMEOUT_MS and the tutorial carries on.
export const REVEAL_TIMEOUT_MS = 700;
const reveals = new Map<TutorialTargetId, () => void | Promise<void>>();

// Returns the function that removes it again (call it when the screen leaves).
export function registerTutorialReveal(id: TutorialTargetId, reveal: () => void | Promise<void>): () => void {
  reveals.set(id, reveal);
  return () => {
    if (reveals.get(id) === reveal) reveals.delete(id);
  };
}

export function hasTutorialReveal(id: TutorialTargetId): boolean {
  return reveals.has(id);
}

// Runs the target's reveal (if it has one) and resolves when it is done, or after REVEAL_TIMEOUT_MS at the latest. Never rejects.
export function revealTutorialTarget(id: TutorialTargetId): Promise<void> {
  const reveal = reveals.get(id);
  if (!reveal) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    try {
      Promise.resolve(reveal()).then(finish, finish);
    } catch {
      finish();
    }
    setTimeout(finish, REVEAL_TIMEOUT_MS);
  });
}

// Changes whenever a control appears or disappears, so a step re-checks for its target the moment its screen has loaded.
export function useTutorialTargetVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => version);
}

// Tests only.
export function resetTutorialTargets(): void {
  nodes.clear();
  reveals.clear();
  changed();
}
