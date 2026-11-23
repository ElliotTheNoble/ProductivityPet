import { useSyncExternalStore } from 'react';

import { getParentAccess, subscribeToParentAccess } from '@/utils/parent-gate';
import { subscribeToActiveProfile } from '@/utils/profiles';

// Whether a tour that is IN PROGRESS is waiting for the parent to press Resume (Phase 13h-2). Memory only, never saved.
//
// It starts paused, so a tour that was left active (a refresh, a restart, the parent area locking, another profile) never dims the screen by itself after the parent has unlocked
// again: a small "Parent tour paused" pill offers Resume or Skip first. It is paused again whenever the parent area stops being open (a lock, a wrong state, the PIN session
// running out) and whenever the profile changes. Only a press on Resume, Take a Tour or Replay (a deliberate act in an open parent area) makes it live.
// It holds no PIN, no session data and no household data.

let paused = true;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function pauseParentTour(): void {
  if (paused) return;
  paused = true;
  emit();
}

export function resumeParentTour(): void {
  if (!paused) return;
  paused = false;
  emit();
}

export function isParentTourPaused(): boolean {
  return paused;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useParentTourPaused(): boolean {
  return useSyncExternalStore(subscribe, isParentTourPaused, isParentTourPaused);
}

// Whenever the parent area's state changes, a state that is not "open" pauses the tour at once (unknown counts as not open).
subscribeToParentAccess(() => {
  void getParentAccess().then(
    (access) => {
      if (access.state !== 'unlocked') pauseParentTour();
    },
    () => pauseParentTour()
  );
});
subscribeToActiveProfile(() => pauseParentTour());

// Tests only.
export function resetParentTourPauseForTests(): void {
  paused = true;
  emit();
}
