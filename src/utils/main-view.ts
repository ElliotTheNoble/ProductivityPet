import { createContext, useSyncExternalStore } from 'react';

// Which half of the parent's own profile ("Main") is showing, in a family (family mode only; see @/components/shell-chooser.tsx):
//   'space'  "My Space": the adult's own game, on Main's existing data (pets, tasks, rooms, shop, journal, stats, mini-games)
//   'family' "Family": the Parent Dashboard, Family Settings, child management, task assignments, approvals and rewards
// Both are the SAME profile (Main), so switching never creates a profile, never copies or moves saved data, and never asks for the Parent PIN
// again: the PIN was checked to open Main, and the parent session that check opened covers both. When that session ends, the whole profile is
// left for the picker (see @/components/idle-guard.tsx), whichever half is open.
//
// The choice lives in memory only. null = "no choice yet": the shell chooser then uses its own default for how Main was entered. It is cleared
// whenever a profile is chosen or left, so the next person (or the next entry into Main) never inherits it.
export type MainView = 'space' | 'family';

let view: MainView | null = null;
const listeners = new Set<() => void>();

export function getMainView(): MainView | null {
  return view;
}

export function setMainView(next: MainView): void {
  if (view === next) return;
  view = next;
  listeners.forEach((l) => l());
}

export function resetMainView(): void {
  if (view === null) return;
  view = null;
  listeners.forEach((l) => l());
}

export function subscribeToMainView(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMainView(): MainView | null {
  return useSyncExternalStore(subscribeToMainView, getMainView, getMainView);
}

// What the open shell is showing, for the header's switch: 'space' or 'family' for Main, null for every other profile (no switch there).
export const ShownViewContext = createContext<MainView | null>(null);
