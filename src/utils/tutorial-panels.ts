import { useSyncExternalStore } from 'react';

// How the tutorial opens and closes the two Home side tabs (Pet Progress and Home Features) while a tour step explains them. Home registers what opening and closing mean for each
// panel and reports whether it is open; the tutorial only ever calls those two functions. Nothing here reads or writes pets, tasks or tokens: opening a panel is the same screen
// toggle the real tab performs, and the tutorial closes what IT opened when the step is left (Next, Back, Skip or Finish).

export type TutorialPanelId = 'progress' | 'features';

type Controls = { open: () => void; close: () => void };

const controls = new Map<TutorialPanelId, Controls>();
const openNow = new Set<TutorialPanelId>();
const listeners = new Set<() => void>();
let version = 0;

function changed(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

// Home calls this once per panel; it returns the function that forgets the panel again (the screen leaves).
export function registerTutorialPanel(id: TutorialPanelId, panel: Controls): () => void {
  controls.set(id, panel);
  return () => {
    if (controls.get(id) === panel) controls.delete(id);
    if (openNow.delete(id)) changed();
  };
}

// Home reports the real open state of a panel (after the tab, the backdrop or the tutorial opened or closed it).
export function reportTutorialPanelOpen(id: TutorialPanelId, open: boolean): void {
  const was = openNow.has(id);
  if (open) openNow.add(id);
  else openNow.delete(id);
  if (was !== open) changed();
}

export function openTutorialPanel(id: TutorialPanelId): void {
  controls.get(id)?.open();
}

export function closeTutorialPanel(id: TutorialPanelId): void {
  controls.get(id)?.close();
}

export function isTutorialPanelOpen(id: TutorialPanelId): boolean {
  return openNow.has(id);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The open state itself is the store's snapshot (a boolean), so a change always re-renders the caller with the CURRENT value.
export function useTutorialPanelOpen(id: TutorialPanelId | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !!id && openNow.has(id),
    () => false
  );
}

// Tests only.
export function resetTutorialPanels(): void {
  controls.clear();
  openNow.clear();
  changed();
}
